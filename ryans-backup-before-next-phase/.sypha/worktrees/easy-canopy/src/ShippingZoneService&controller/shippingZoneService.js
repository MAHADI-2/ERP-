import ShippingZone from "../model/ShippingZone.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listShippingZones = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.isServiceable !== undefined) filter.isServiceable = q.isServiceable === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { code: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    ShippingZone.find(filter).populate("company", "name code").populate("divisions", "name code").populate("districts", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    ShippingZone.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createShippingZone = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company || !code) throw new AppError("Company and code are required", 400);
  const existing = await ShippingZone.findOne({ company, code });
  if (existing) throw new AppError("Shipping zone with this code already exists", 409);
  const zone = await ShippingZone.create(body);
  try { await auditLog({ user: actor, action: "shipping-zone.create", entity: "ShippingZone", entityId: zone._id, changes: body, req }); } catch { /* ignore */ }
  return zone;
};

export const updateShippingZone = async (id, body, actor, req = null) => {
  const zone = await ShippingZone.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!zone) throw new AppError("Shipping zone not found", 404);
  try { await auditLog({ user: actor, action: "shipping-zone.update", entity: "ShippingZone", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return zone;
};

export const deleteShippingZone = async (id, actor, req = null) => {
  const zone = await ShippingZone.findByIdAndDelete(id);
  if (!zone) throw new AppError("Shipping zone not found", 404);
  try { await auditLog({ user: actor, action: "shipping-zone.delete", entity: "ShippingZone", entityId: id, changes: { name: zone.name, code: zone.code }, req }); } catch { /* ignore */ }
  return zone;
};
