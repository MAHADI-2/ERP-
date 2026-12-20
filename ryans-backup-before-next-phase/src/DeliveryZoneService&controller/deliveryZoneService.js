import DeliveryZone from "../model/DeliveryZone.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listDeliveryZones = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.city) filter.city = q.city;
  if (q.division) filter.division = q.division;
  if (q.district) filter.district = q.district;
  if (q.upazila) filter.upazila = q.upazila;
  if (q.isServiceable !== undefined) filter.isServiceable = q.isServiceable === "true";
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { code: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    DeliveryZone.find(filter).populate("company", "name code").populate("city", "name").populate("division", "name code").populate("district", "name code").populate("upazila", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    DeliveryZone.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createDeliveryZone = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company || !code) throw new AppError("Company and code are required", 400);
  const zone = await DeliveryZone.create(body);
  try { await auditLog({ user: actor, action: "delivery-zone.create", entity: "DeliveryZone", entityId: zone._id, changes: body, req }); } catch { /* ignore */ }
  return zone;
};

export const updateDeliveryZone = async (id, body, actor, req = null) => {
  const zone = await DeliveryZone.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!zone) throw new AppError("Delivery zone not found", 404);
  try { await auditLog({ user: actor, action: "delivery-zone.update", entity: "DeliveryZone", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return zone;
};

export const deleteDeliveryZone = async (id, actor, req = null) => {
  const zone = await DeliveryZone.findByIdAndDelete(id);
  if (!zone) throw new AppError("Delivery zone not found", 404);
  try { await auditLog({ user: actor, action: "delivery-zone.delete", entity: "DeliveryZone", entityId: id, changes: { name: zone.name, code: zone.code }, req }); } catch { /* ignore */ }
  return zone;
};
