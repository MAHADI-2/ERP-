import Country from "../model/Country.js";
import AdministrativeLevel from "../model/AdministrativeLevel.js";
import AdministrativeUnit from "../model/AdministrativeUnit.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import catchAsync from "../utils/catchAsync.js";

const DEFAULT_LEVELS_BD = [
  { name: "Division", code: "DIV", level: 1, isRequired: true },
  { name: "District", code: "DIST", level: 2, isRequired: true },
  { name: "Upazila", code: "UPAZ", level: 3, isRequired: false },
  { name: "Union", code: "UNION", level: 4, isRequired: false },
  { name: "Locality", code: "LOC", level: 5, isRequired: false },
];

const DEFAULT_LEVELS_US = [
  { name: "State", code: "STATE", level: 1, isRequired: true },
  { name: "County", code: "CNTY", level: 2, isRequired: false },
  { name: "City", code: "CITY", level: 3, isRequired: true },
  { name: "Locality", code: "LOC", level: 4, isRequired: false },
];

const DEFAULT_LEVELS_GB = [
  { name: "Region", code: "REG", level: 1, isRequired: false },
  { name: "County", code: "CNTY", level: 2, isRequired: false },
  { name: "District", code: "DIST", level: 3, isRequired: false },
  { name: "Town", code: "TOWN", level: 4, isRequired: false },
];

const DEFAULT_LEVELS_SA = [
  { name: "Region", code: "REG", level: 1, isRequired: false },
  { name: "Governorate", code: "GOV", level: 2, isRequired: false },
  { name: "City", code: "CITY", level: 3, isRequired: true },
  { name: "Locality", code: "LOC", level: 4, isRequired: false },
];

const DEFAULT_LEVELS_BY_CODE = {
  BD: DEFAULT_LEVELS_BD,
  US: DEFAULT_LEVELS_US,
  GB: DEFAULT_LEVELS_GB,
  SA: DEFAULT_LEVELS_SA,
};

export const defaultLevelsForCountry = (code) => DEFAULT_LEVELS_BY_CODE[String(code).toUpperCase()] || [];

/** Seed default administrative levels for a country (idempotent). */
export const ensureDefaultLevels = async (country) => {
  const code = String(country.code || "").toUpperCase();
  const defaults = defaultLevelsForCountry(code);
  if (!defaults.length) return [];
  const created = [];
  for (const d of defaults) {
    const existing = await AdministrativeLevel.findOne({ country: country._id, code: d.code });
    if (!existing) {
      const doc = await AdministrativeLevel.create({ country: country._id, ...d });
      created.push(doc);
    }
  }
  return created;
};

/** List countries. */
export const listCountries = async (q = {}, user = null) => {
  const filter = { ...q };
  if (filter.isActive !== undefined) filter.isActive = filter.isActive === "true";
  else filter.isActive = true;
  return Country.find(filter).sort({ name: 1 });
};

/** Get a single country with its levels and top-level units. */
export const getCountry = async (id) => {
  const country = await Country.findById(id);
  if (!country) throw new AppError("Country not found", 404);
  const levels = await AdministrativeLevel.find({ country: id, isActive: true }).sort({ level: 1 });
  const units = await AdministrativeUnit.find({ country: id, parentUnit: null, isActive: true })
    .populate("level", "name code level")
    .sort({ name: 1 });
  return { country, levels, units };
};

/** Create a country (admin). Optionally seed default levels. */
export const createCountry = async (body, user, req, seedLevels = true) => {
  const existing = await Country.findOne({ code: String(body.code || "").toUpperCase() });
  if (existing) throw new AppError("Country code already exists", 409);
  const country = await Country.create(body);
  if (seedLevels) await ensureDefaultLevels(country);
  try {
    await auditLog({ user, action: "geography.country.create", entity: "Country", entityId: country._id, changes: body, req });
  } catch { /* ignore */ }
  return country;
};

export const updateCountry = async (id, body, user, req) => {
  if (body.code) {
    const existing = await Country.findOne({ code: String(body.code).toUpperCase(), _id: { $ne: id } });
    if (existing) throw new AppError("Country code already exists", 409);
  }
  const country = await Country.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!country) throw new AppError("Country not found", 404);
  try {
    await auditLog({ user, action: "geography.country.update", entity: "Country", entityId: id, changes: body, req });
  } catch { /* ignore */ }
  return country;
};

export const deleteCountry = async (id, user, req) => {
  const country = await Country.findByIdAndDelete(id);
  if (!country) throw new AppError("Country not found", 404);
  try {
    await auditLog({ user, action: "geography.country.delete", entity: "Country", entityId: id, changes: { code: country.code }, req });
  } catch { /* ignore */ }
  return country;
};

/** List administrative levels for a country. */
export const listLevels = async (q = {}, user = null) => {
  const filter = { ...q };
  if (filter.country) filter.country = filter.country;
  if (filter.isActive !== undefined) filter.isActive = filter.isActive === "true";
  else filter.isActive = true;
  return AdministrativeLevel.find(filter).sort({ level: 1, name: 1 });
};

export const createLevel = async (body, user, req) => {
  const level = await AdministrativeLevel.create(body);
  try {
    await auditLog({ user, action: "geography.level.create", entity: "AdministrativeLevel", entityId: level._id, changes: body, req });
  } catch { /* ignore */ }
  return level;
};

export const updateLevel = async (id, body, user, req) => {
  const level = await AdministrativeLevel.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!level) throw new AppError("Level not found", 404);
  try {
    await auditLog({ user, action: "geography.level.update", entity: "AdministrativeLevel", entityId: id, changes: body, req });
  } catch { /* ignore */ }
  return level;
};

export const deleteLevel = async (id, user, req) => {
  const level = await AdministrativeLevel.findByIdAndDelete(id);
  if (!level) throw new AppError("Level not found", 404);
  try {
    await auditLog({ user, action: "geography.level.delete", entity: "AdministrativeLevel", entityId: id, changes: { code: level.code }, req });
  } catch { /* ignore */ }
  return level;
};

/** List administrative units with optional filters. */
export const listUnits = async (q = {}, user = null) => {
  const filter = { ...q };
  if (filter.country) filter.country = filter.country;
  if (filter.level) filter.level = filter.level;
  if (filter.parentUnit === "null") filter.parentUnit = null;
  else if (filter.parentUnit) filter.parentUnit = filter.parentUnit;
  if (filter.isActive !== undefined) filter.isActive = filter.isActive === "true";
  else filter.isActive = true;
  return AdministrativeUnit.find(filter)
    .populate("country", "name code")
    .populate("level", "name code level")
    .populate("parentUnit", "name code")
    .sort({ name: 1 });
};

export const getUnit = async (id) => {
  const unit = await AdministrativeUnit.findById(id)
    .populate("country", "name code")
    .populate("level", "name code level")
    .populate("parentUnit", "name code");
  if (!unit) throw new AppError("Unit not found", 404);
  return unit;
};

export const createUnit = async (body, user, req) => {
  const { country, level, parentUnit } = body;
  const levelDoc = await AdministrativeLevel.findById(level);
  if (!levelDoc) throw new AppError("Administrative level not found", 400);
  if (String(levelDoc.country) !== String(country)) {
    throw new AppError("Level does not belong to the selected country", 400);
  }
  if (parentUnit) {
    const parent = await AdministrativeUnit.findById(parentUnit);
    if (!parent) throw new AppError("Parent unit not found", 400);
    if (String(parent.country) !== String(country)) {
      throw new AppError("Parent unit does not belong to the selected country", 400);
    }
    const parentLevel = await AdministrativeLevel.findById(parent.level);
    if (parentLevel.level >= levelDoc.level) {
      throw new AppError("Parent unit must be at a higher level than the child", 400);
    }
  }
  const unit = await AdministrativeUnit.create(body);
  try {
    await auditLog({ user, action: "geography.unit.create", entity: "AdministrativeUnit", entityId: unit._id, changes: body, req });
  } catch { /* ignore */ }
  return unit;
};

export const updateUnit = async (id, body, user, req) => {
  const unit = await AdministrativeUnit.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!unit) throw new AppError("Unit not found", 404);
  try {
    await auditLog({ user, action: "geography.unit.update", entity: "AdministrativeUnit", entityId: id, changes: body, req });
  } catch { /* ignore */ }
  return unit;
};

export const deleteUnit = async (id, user, req) => {
  const unit = await AdministrativeUnit.findByIdAndDelete(id);
  if (!unit) throw new AppError("Unit not found", 404);
  try {
    await auditLog({ user, action: "geography.unit.delete", entity: "AdministrativeUnit", entityId: id, changes: { name: unit.name }, req });
  } catch { /* ignore */ }
  return unit;
};

/** Build the full hierarchy tree for a country. */
export const getTree = async (countryId) => {
  const country = await Country.findById(countryId);
  if (!country) throw new AppError("Country not found", 404);
  const levels = await AdministrativeLevel.find({ country: countryId, isActive: true }).sort({ level: 1 });
  const units = await AdministrativeUnit.find({ country: countryId, isActive: true })
    .populate("level", "name code level")
    .lean();
  const byId = new Map();
  const children = new Map();
  for (const u of units) {
    byId.set(String(u._id), { ...u, children: [] });
    children.set(String(u._id), []);
  }
  const roots = [];
  for (const u of units) {
    const node = byId.get(String(u._id));
    if (u.parentUnit && byId.has(String(u.parentUnit))) {
      byId.get(String(u.parentUnit)).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return { country, levels, roots };
};

/** Address format and postal pattern for a country. */
export const getAddressFormat = async (countryId) => {
  const country = await Country.findById(countryId);
  if (!country) throw new AppError("Country not found", 404);
  const levels = await AdministrativeLevel.find({ country: countryId, isActive: true }).sort({ level: 1 });
  return {
    country: { code: country.code, name: country.name },
    addressFormat: country.addressFormat || "",
    phoneFormat: country.phoneFormat || "",
    postalCodePattern: country.postalCodePattern || "",
    currency: country.currency || "",
    currencyPrecision: country.currencyPrecision,
    timezone: country.defaultTimezone || "",
    language: country.language || "en",
    levels: levels.map((l) => ({ name: l.name, code: l.code, level: l.level, isRequired: l.isRequired })),
  };
};

export const listCountriesController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await listCountries(req.query, req.user) })
);
export const getCountryController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await getCountry(req.params.id) })
);
export const createCountryController = catchAsync(async (req, res) =>
  res.status(201).json({ status: "success", data: await createCountry(req.body, req.user, req) })
);
export const updateCountryController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await updateCountry(req.params.id, req.body, req.user, req) })
);
export const deleteCountryController = catchAsync(async (req, res) => {
  await deleteCountry(req.params.id, req.user, req);
  res.json({ status: "success", message: "Country deleted" });
});

export const listLevelsController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await listLevels(req.query, req.user) })
);
export const createLevelController = catchAsync(async (req, res) =>
  res.status(201).json({ status: "success", data: await createLevel(req.body, req.user, req) })
);
export const updateLevelController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await updateLevel(req.params.id, req.body, req.user, req) })
);
export const deleteLevelController = catchAsync(async (req, res) => {
  await deleteLevel(req.params.id, req.user, req);
  res.json({ status: "success", message: "Level deleted" });
});

export const listUnitsController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await listUnits(req.query, req.user) })
);
export const getUnitController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await getUnit(req.params.id) })
);
export const createUnitController = catchAsync(async (req, res) =>
  res.status(201).json({ status: "success", data: await createUnit(req.body, req.user, req) })
);
export const updateUnitController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await updateUnit(req.params.id, req.body, req.user, req) })
);
export const deleteUnitController = catchAsync(async (req, res) => {
  await deleteUnit(req.params.id, req.user, req);
  res.json({ status: "success", message: "Unit deleted" });
});

export const getTreeController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await getTree(req.params.countryId) })
);
export const getAddressFormatController = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await getAddressFormat(req.params.countryId) })
);

export default {
  listCountries,
  getCountry,
  createCountry,
  updateCountry,
  deleteCountry,
  listLevels,
  createLevel,
  updateLevel,
  deleteLevel,
  listUnits,
  getUnit,
  createUnit,
  updateUnit,
  deleteUnit,
  getTree,
  getAddressFormat,
  ensureDefaultLevels,
};
