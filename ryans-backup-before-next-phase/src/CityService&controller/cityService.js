import City from "../model/City.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listCities = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.division) filter.division = q.division;
  if (q.district) filter.district = q.district;
  if (q.upazila) filter.upazila = q.upazila;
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
    City.find(filter).populate("division", "name code").populate("district", "name code").populate("upazila", "name code").sort({ name: 1 }).skip((page - 1) * limit).limit(limit),
    City.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCity = async (body, actor, req = null) => {
  const { company, name } = body;
  if (!company || !name) throw new AppError("Company and name are required", 400);
  const city = await City.create(body);
  try { await auditLog({ user: actor, action: "city.create", entity: "City", entityId: city._id, changes: body, req }); } catch { /* ignore */ }
  return city;
};

export const updateCity = async (id, body, actor, req = null) => {
  const city = await City.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!city) throw new AppError("City not found", 404);
  try { await auditLog({ user: actor, action: "city.update", entity: "City", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return city;
};

export const deleteCity = async (id, actor, req = null) => {
  const city = await City.findByIdAndDelete(id);
  if (!city) throw new AppError("City not found", 404);
  try { await auditLog({ user: actor, action: "city.delete", entity: "City", entityId: id, changes: { name: city.name }, req }); } catch { /* ignore */ }
  return city;
};
