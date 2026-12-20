import CustomerGroup from "../model/CustomerGroup.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listCustomerGroups = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.isWholesale !== undefined) filter.isWholesale = q.isWholesale === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { code: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CustomerGroup.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    CustomerGroup.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCustomerGroup = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company || !code) throw new AppError("Company and code are required", 400);
  const existing = await CustomerGroup.findOne({ company, code });
  if (existing) throw new AppError("Customer group with this code already exists", 409);
  const group = await CustomerGroup.create(body);
  try { await auditLog({ user: actor, action: "customer-group.create", entity: "CustomerGroup", entityId: group._id, changes: body, req }); } catch { /* ignore */ }
  return group;
};

export const updateCustomerGroup = async (id, body, actor, req = null) => {
  const group = await CustomerGroup.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!group) throw new AppError("Customer group not found", 404);
  try { await auditLog({ user: actor, action: "customer-group.update", entity: "CustomerGroup", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return group;
};

export const deleteCustomerGroup = async (id, actor, req = null) => {
  const group = await CustomerGroup.findByIdAndDelete(id);
  if (!group) throw new AppError("Customer group not found", 404);
  try { await auditLog({ user: actor, action: "customer-group.delete", entity: "CustomerGroup", entityId: id, changes: { name: group.name, code: group.code }, req }); } catch { /* ignore */ }
  return group;
};
