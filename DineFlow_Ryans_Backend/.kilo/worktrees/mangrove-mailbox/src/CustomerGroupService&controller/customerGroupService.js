import CustomerGroup from "../model/CustomerGroup.js";
import User from "../model/User.js";
import WholesalePricing from "../model/WholesalePricing.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

const assertCompanyAccess = (company, actor) => {
  if (!actor || actor.role === "admin") return;
  if (!actor.company || String(actor.company) !== String(company)) throw new AppError("Not authorized for this company", 403);
};

export const listCustomerGroups = async (q = {}, actor = null) => {
  const filter = {};
  if (actor && actor.role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    if (q.company && String(q.company) !== String(actor.company)) throw new AppError("Not authorized for this company", 403);
    filter.company = actor.company;
  } else if (q.company) filter.company = q.company;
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
  assertCompanyAccess(company, actor);
  const existing = await CustomerGroup.findOne({ company, code });
  if (existing) throw new AppError("Customer group with this code already exists", 409);
  const group = await CustomerGroup.create({
    company,
    code,
    name: body.name,
    description: body.description,
    tier: body.tier || (body.isWholesale ? "wholesale" : "retail"),
    isWholesale: body.tier === "wholesale" || body.isWholesale === true,
    discountPercent: body.discountPercent,
    minimumOrderQuantity: body.minimumOrderQuantity,
    isActive: body.isActive,
  });
  try { await auditLog({ user: actor, action: "customer-group.create", entity: "CustomerGroup", entityId: group._id, changes: body, req }); } catch { /* ignore */ }
  return group;
};

export const updateCustomerGroup = async (id, body, actor, req = null) => {
  const current = await CustomerGroup.findById(id);
  if (!current) throw new AppError("Customer group not found", 404);
  assertCompanyAccess(current.company, actor);
  const changes = {};
  for (const key of ["name", "code", "description", "tier", "discountPercent", "minimumOrderQuantity", "isActive"]) {
    if (body[key] !== undefined) changes[key] = body[key];
  }
  if (body.isWholesale !== undefined && body.tier === undefined) {
    changes.tier = body.isWholesale ? "wholesale" : "retail";
  }
  if ((changes.tier && changes.tier !== "wholesale") || changes.isActive === false) {
    const activeCreditCustomers = await User.countDocuments({ customerGroup: current._id, creditEnabled: true });
    if (activeCreditCustomers) throw new AppError("Reassign or disable customer credit profiles before changing this group", 409);
  }
  Object.assign(current, changes);
  const group = await current.save();
  try { await auditLog({ user: actor, action: "customer-group.update", entity: "CustomerGroup", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return group;
};

export const deleteCustomerGroup = async (id, actor, req = null) => {
  const current = await CustomerGroup.findById(id);
  if (!current) throw new AppError("Customer group not found", 404);
  assertCompanyAccess(current.company, actor);
  const [customers, priceRules] = await Promise.all([
    User.exists({ customerGroup: current._id }),
    WholesalePricing.exists({ customerGroup: current._id }),
  ]);
  if (customers || priceRules) throw new AppError("A customer group assigned to customers or price rules cannot be deleted", 409);
  const group = await CustomerGroup.findByIdAndDelete(current._id);
  try { await auditLog({ user: actor, action: "customer-group.delete", entity: "CustomerGroup", entityId: id, changes: { name: group.name, code: group.code }, req }); } catch { /* ignore */ }
  return group;
};
