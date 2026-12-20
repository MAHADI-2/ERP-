import User from "../model/User.js";
import Order from "../model/Order.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";

export const listCustomers = async (q = {}, actor = null) => {
  const filter = { role: "user" };
  if (actor && normalizeRole(actor.role) !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(actor);
    const customerIds = await Order.distinct("user", { warehouse: { $in: warehouseIds } });
    filter._id = { $in: customerIds };
  }
  if (q.isActive !== undefined) filter.isBlocked = q.isActive === "true" ? false : true;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { email: { $regex: q.search, $options: "i" } },
      { phone: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    User.find(filter).select("-password -otpHash -otpExpires").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getCustomer = async (id, actor = null) => {
  const u = await User.findById(id).select("-password -otpHash -otpExpires");
  if (!u || u.role !== "user") throw new AppError("Customer not found", 404);
  if (actor && normalizeRole(actor.role) !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(actor);
    if (!(await Order.exists({ user: id, warehouse: { $in: warehouseIds } }))) {
      throw new AppError("Customer not found", 404);
    }
  }
  return u;
};

export const getCustomerOrders = async (id, q = {}, actor = null) => {
  const filter = { user: id };
  if (actor && normalizeRole(actor.role) !== "admin") {
    filter.warehouse = { $in: await getAssignedWarehouseIds(actor) };
  }
  if (q.status) filter.orderStatus = q.status;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Order.countDocuments(filter),
  ]);
  const spending = await Order.aggregate([
    { $match: { ...filter, orderStatus: "delivered", paymentStatus: { $in: ["paid", "collected"] } } },
    { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } },
  ]);
  return { orders, total, page, pages: Math.ceil(total / limit), spending: spending[0] || { total: 0, count: 0 } };
};

export const toggleCustomerBlock = async (id, actor, req = null) => {
  const u = await User.findById(id);
  if (!u || u.role !== "user") throw new AppError("Customer not found", 404);
  u.isBlocked = !u.isBlocked;
  await u.save();
  try { await auditLog({ user: actor, action: "customer.toggle-block", entity: "User", entityId: u._id, changes: { isBlocked: u.isBlocked }, req }); } catch { /* ignore */ }
  return u;
};
