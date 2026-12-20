import User from "../model/User.js";
import Order from "../model/Order.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";

export const listCustomers = async (q = {}, actor = null) => {
  const filter = { role: "user" };
  let orderScope = {};
  if (actor && normalizeRole(actor.role) !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(actor);
    orderScope = { warehouse: { $in: warehouseIds } };
    const customerIds = await Order.distinct("user", orderScope);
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

  // Attach order count and total spending per customer
  const customerIds = items.map((u) => u._id);
  const orderCountAgg = await Order.aggregate([
    { $match: { ...orderScope, user: { $in: customerIds } } },
    { $group: { _id: "$user", count: { $sum: 1 } } },
  ]);
  const orderCountByCustomer = new Map(orderCountAgg.map((s) => [String(s._id), s.count]));
  const spendingAgg = await Order.aggregate([
    { $match: { ...orderScope, user: { $in: customerIds }, orderStatus: "delivered", paymentStatus: { $in: ["paid", "collected"] } } },
    { $group: { _id: "$user", count: { $sum: 1 }, total: { $sum: "$total" } } },
  ]);
  const spendingByCustomer = new Map(spendingAgg.map((s) => [String(s._id), { orderCount: s.count, totalSpending: s.total }]));

  const latestOrders = await Order.aggregate([
    {
      $match: {
        ...orderScope,
        user: { $in: customerIds },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$user",
        orderId: { $first: "$_id" },
        followUpStatus: { $first: { $ifNull: ["$followUpStatus", "pending"] } },
      },
    },
  ]);
  const latestOrderByCustomer = new Map(latestOrders.map((order) => [String(order._id), order]));

  const itemsWithSpending = items.map((u) => {
    const s = spendingByCustomer.get(String(u._id)) || { orderCount: 0, totalSpending: 0 };
    return {
      ...u.toObject ? u.toObject() : u,
      orderCount: orderCountByCustomer.get(String(u._id)) || 0,
      totalSpending: s.totalSpending,
    };
  });

  const enrichedItems = itemsWithSpending.map((item) => {
    const latestOrder = latestOrderByCustomer.get(String(item._id));
    return {
      ...item,
      latestOrderId: latestOrder?.orderId || null,
      latestOrderFollowUpStatus: latestOrder?.followUpStatus || null,
    };
  });

  return { items: enrichedItems, total, page, pages: Math.ceil(total / limit) };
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

export const updateCustomerAddress = async (id, addressData, actor, req = null) => {
  const u = await User.findById(id);
  if (!u || u.role !== "user") throw new AppError("Customer not found", 404);

  const fields = ["label", "name", "phone", "address", "division", "district", "city", "area", "isDefault"];
  const patch = {};
  for (const f of fields) {
    if (addressData[f] !== undefined) patch[f] = addressData[f];
  }

  const target = u.addresses?.find((a) => a.isDefault) || u.addresses?.[0];
  if (target) {
    Object.assign(target, patch);
  } else {
    u.addresses = u.addresses || [];
    u.addresses.push({ ...patch, isDefault: true });
  }

  await u.save();
  try { await auditLog({ user: actor, action: "customer.update-address", entity: "User", entityId: u._id, changes: { address: u.address }, req }); } catch { /* ignore */ }
  return u;
};
