import Company from "../model/Company.js";
import Branch from "../model/Branch.js";
import Department from "../model/Department.js";
import CurrencyConfiguration from "../model/CurrencyConfiguration.js";
import TaxConfiguration from "../model/TaxConfiguration.js";
import CountryConfiguration from "../model/CountryConfiguration.js";
import SystemSetting from "../model/SystemSetting.js";
import User from "../model/User.js";
import Warehouse from "../model/Warehouse.js";
import Division from "../model/Division.js";
import District from "../model/District.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import {
  ensureDefaultSettings,
  getSettingKeyDefaults,
} from "../utils/systemSettings.js";

// ============================================================
// COMPANY SERVICE
// ============================================================

export const listCompanies = async (q = {}) => {
  const filter = {};
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { tradingName: { $regex: q.search, $options: "i" } },
      { registrationNumber: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Company.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Company.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getCompany = async (id) => {
  const company = await Company.findById(id);
  if (!company) throw new AppError("Company not found", 404);
  return company;
};

export const createCompany = async (body, actor, req = null) => {
  const existing = await Company.findOne({
    $or: [
      { registrationNumber: body.registrationNumber },
      { taxId: body.taxId },
      { name: body.name },
    ].filter(Boolean),
  });
  if (existing) throw new AppError("Company with this name, registration number, or tax ID already exists", 409);
  const company = await Company.create(body);
  try {
    await ensureDefaultSettings(company._id);
    await auditLog({ user: actor, action: "company.create", entity: "Company", entityId: company._id, changes: body, req });
  } catch { /* ignore */ }
  return company;
};

export const updateCompany = async (id, body, actor, req = null) => {
  const company = await Company.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!company) throw new AppError("Company not found", 404);
  try { await auditLog({ user: actor, action: "company.update", entity: "Company", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return company;
};

export const deleteCompany = async (id, actor, req = null) => {
  const branchCount = await Branch.countDocuments({ company: id });
  if (branchCount > 0) throw new AppError("Cannot delete company with existing branches", 409);
  const company = await Company.findByIdAndDelete(id);
  if (!company) throw new AppError("Company not found", 404);
  try { await auditLog({ user: actor, action: "company.delete", entity: "Company", entityId: id, changes: { name: company.name }, req }); } catch { /* ignore */ }
  return company;
};

export const toggleCompany = async (id, actor, req = null) => {
  const company = await Company.findById(id);
  if (!company) throw new AppError("Company not found", 404);
  company.isActive = !company.isActive;
  await company.save();
  try { await auditLog({ user: actor, action: "company.toggle", entity: "Company", entityId: id, changes: { isActive: company.isActive }, req }); } catch { /* ignore */ }
  return company;
};

// ============================================================
// BRANCH SERVICE
// ============================================================

export const listBranches = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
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
    Branch.find(filter).populate("company", "name code").populate("manager", "name email employeeId role").populate("defaultWarehouse", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Branch.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getBranch = async (id) => {
  const branch = await Branch.findById(id).populate("company", "name code").populate("manager", "name email employeeId role").populate("defaultWarehouse", "name code");
  if (!branch) throw new AppError("Branch not found", 404);
  return branch;
};

export const createBranch = async (body, actor, req = null) => {
  const { company, code, manager, defaultWarehouse } = body;
  if (!company) throw new AppError("Company is required", 400);
  if (!body.address && (body.division || body.district || body.city)) {
    body.address = {
      division: body.division,
      district: body.district,
      upazila: body.upazila,
      city: body.city,
    };
  }
  if (body.address && !body.address.city && body.city) body.address.city = body.city;
  if (body.address?.division) {
    const division = await Division.findById(body.address.division);
    if (!division) throw new AppError("Division not found", 400);
  }
  if (body.address?.district) {
    const district = await District.findById(body.address.district);
    if (!district) throw new AppError("District not found", 400);
  }
  if (!body.address?.division || !body.address?.district || !body.address?.city) {
    throw new AppError("Branch division, district, and city are required", 400);
  }
  const companyDoc = await Company.findById(company);
  if (!companyDoc || !companyDoc.isActive) throw new AppError("Company not found or inactive", 404);
  const existing = await Branch.findOne({ company, code });
  if (existing) throw new AppError("Branch with this code already exists for this company", 409);
  if (manager) {
    const managerDoc = await User.findById(manager);
    if (!managerDoc || !managerDoc.isEmployee()) throw new AppError("Manager must be an active employee", 400);
  }
  if (defaultWarehouse) {
    const whDoc = await Warehouse.findById(defaultWarehouse);
    if (!whDoc || !whDoc.isActive) throw new AppError("Default warehouse not found or inactive", 400);
  }
  const branch = await Branch.create(body);
  try { await auditLog({ user: actor, action: "branch.create", entity: "Branch", entityId: branch._id, changes: body, req }); } catch { /* ignore */ }
  return branch;
};

export const updateBranch = async (id, body, actor, req = null) => {
  const branch = await Branch.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!branch) throw new AppError("Branch not found", 404);
  try { await auditLog({ user: actor, action: "branch.update", entity: "Branch", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return branch;
};

export const deleteBranch = async (id, actor, req = null) => {
  const branch = await Branch.findByIdAndDelete(id);
  if (!branch) throw new AppError("Branch not found", 404);
  try { await auditLog({ user: actor, action: "branch.delete", entity: "Branch", entityId: id, changes: { name: branch.name, code: branch.code }, req }); } catch { /* ignore */ }
  return branch;
};

export const assignBranchManager = async (id, managerId, actor, req = null) => {
  const branch = await Branch.findById(id);
  if (!branch) throw new AppError("Branch not found", 404);
  const managerDoc = await User.findById(managerId);
  if (!managerDoc || !managerDoc.isEmployee()) throw new AppError("Manager must be an active employee", 400);
  branch.manager = managerId;
  await branch.save();
  try { await auditLog({ user: actor, action: "branch.assign-manager", entity: "Branch", entityId: id, changes: { manager: managerId }, req }); } catch { /* ignore */ }
  return branch;
};

// ============================================================
// DEPARTMENT SERVICE
// ============================================================

export const listDepartments = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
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
    Department.find(filter).populate("company", "name code").populate("head", "name email employeeId role").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Department.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getDepartment = async (id) => {
  const dept = await Department.findById(id).populate("company", "name code").populate("head", "name email employeeId role");
  if (!dept) throw new AppError("Department not found", 404);
  return dept;
};

export const createDepartment = async (body, actor, req = null) => {
  const { company, code, head } = body;
  if (!company) throw new AppError("Company is required", 400);
  const companyDoc = await Company.findById(company);
  if (!companyDoc || !companyDoc.isActive) throw new AppError("Company not found or inactive", 404);
  const existing = await Department.findOne({ company, code });
  if (existing) throw new AppError("Department with this code already exists for this company", 409);
  if (head) {
    const headDoc = await User.findById(head);
    if (!headDoc || !headDoc.isEmployee()) throw new AppError("Department head must be an active employee", 400);
  }
  const dept = await Department.create(body);
  try { await auditLog({ user: actor, action: "department.create", entity: "Department", entityId: dept._id, changes: body, req }); } catch { /* ignore */ }
  return dept;
};

export const updateDepartment = async (id, body, actor, req = null) => {
  const dept = await Department.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!dept) throw new AppError("Department not found", 404);
  try { await auditLog({ user: actor, action: "department.update", entity: "Department", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return dept;
};

export const deleteDepartment = async (id, actor, req = null) => {
  const dept = await Department.findByIdAndDelete(id);
  if (!dept) throw new AppError("Department not found", 404);
  try { await auditLog({ user: actor, action: "department.delete", entity: "Department", entityId: id, changes: { name: dept.name, code: dept.code }, req }); } catch { /* ignore */ }
  return dept;
};

// ============================================================
// CURRENCY CONFIGURATION SERVICE
// ============================================================

export const listCurrencies = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CurrencyConfiguration.find(filter).populate("company", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    CurrencyConfiguration.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCurrency = async (body, actor, req = null) => {
  const { company, code, isBase } = body;
  if (!company) throw new AppError("Company is required", 400);
  const existing = await CurrencyConfiguration.findOne({ company, code });
  if (existing) throw new AppError("Currency with this code already exists for this company", 409);
  if (isBase) {
    // Unset other base currencies for this company
    await CurrencyConfiguration.updateMany({ company, isBase: true }, { $set: { isBase: false } });
  }
  const currency = await CurrencyConfiguration.create(body);
  try { await auditLog({ user: actor, action: "currency.create", entity: "CurrencyConfiguration", entityId: currency._id, changes: body, req }); } catch { /* ignore */ }
  return currency;
};

export const updateCurrency = async (id, body, actor, req = null) => {
  const currency = await CurrencyConfiguration.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!currency) throw new AppError("Currency not found", 404);
  if (body.isBase) {
    await CurrencyConfiguration.updateMany({ company: currency.company, _id: { $ne: id }, isBase: true }, { $set: { isBase: false } });
  }
  try { await auditLog({ user: actor, action: "currency.update", entity: "CurrencyConfiguration", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return currency;
};

export const deleteCurrency = async (id, actor, req = null) => {
  const currency = await CurrencyConfiguration.findByIdAndDelete(id);
  if (!currency) throw new AppError("Currency not found", 404);
  try { await auditLog({ user: actor, action: "currency.delete", entity: "CurrencyConfiguration", entityId: id, changes: { code: currency.code }, req }); } catch { /* ignore */ }
  return currency;
};

// ============================================================
// TAX CONFIGURATION SERVICE
// ============================================================

export const listTaxes = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.country) filter.country = q.country;
  if (q.division) filter.division = q.division;
  if (q.district) filter.district = q.district;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    TaxConfiguration.find(filter).populate("company", "name code").populate("division", "name code").populate("district", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    TaxConfiguration.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createTax = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company) throw new AppError("Company is required", 400);
  const existing = await TaxConfiguration.findOne({ company, code });
  if (existing) throw new AppError("Tax with this code already exists for this company", 409);
  const tax = await TaxConfiguration.create(body);
  try { await auditLog({ user: actor, action: "tax.create", entity: "TaxConfiguration", entityId: tax._id, changes: body, req }); } catch { /* ignore */ }
  return tax;
};

export const updateTax = async (id, body, actor, req = null) => {
  const tax = await TaxConfiguration.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!tax) throw new AppError("Tax not found", 404);
  try { await auditLog({ user: actor, action: "tax.update", entity: "TaxConfiguration", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return tax;
};

export const deleteTax = async (id, actor, req = null) => {
  const tax = await TaxConfiguration.findByIdAndDelete(id);
  if (!tax) throw new AppError("Tax not found", 404);
  try { await auditLog({ user: actor, action: "tax.delete", entity: "TaxConfiguration", entityId: id, changes: { code: tax.code }, req }); } catch { /* ignore */ }
  return tax;
};

// ============================================================
// COUNTRY CONFIGURATION SERVICE
// ============================================================

export const listCountries = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CountryConfiguration.find(filter).populate("company", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    CountryConfiguration.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCountry = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company) throw new AppError("Company is required", 400);
  const existing = await CountryConfiguration.findOne({ company, code });
  if (existing) throw new AppError("Country with this code already exists for this company", 409);
  const country = await CountryConfiguration.create(body);
  try { await auditLog({ user: actor, action: "country.create", entity: "CountryConfiguration", entityId: country._id, changes: body, req }); } catch { /* ignore */ }
  return country;
};

export const updateCountry = async (id, body, actor, req = null) => {
  const country = await CountryConfiguration.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!country) throw new AppError("Country not found", 404);
  try { await auditLog({ user: actor, action: "country.update", entity: "CountryConfiguration", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return country;
};

export const deleteCountry = async (id, actor, req = null) => {
  const country = await CountryConfiguration.findByIdAndDelete(id);
  if (!country) throw new AppError("Country not found", 404);
  try { await auditLog({ user: actor, action: "country.delete", entity: "CountryConfiguration", entityId: id, changes: { code: country.code }, req }); } catch { /* ignore */ }
  return country;
};

// ============================================================
// SYSTEM SETTING SERVICE
// ============================================================

const validateTeamSlaSetting = (key, value) => {
  if (String(key || "").startsWith("team.sla.") && (!Number.isFinite(Number(value)) || Number(value) <= 0)) {
    throw new AppError("Team SLA thresholds must be positive finite hours", 400);
  }
};

export const listSettings = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.category) filter.category = q.category;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SystemSetting.find(filter).populate("company", "name code").sort({ category: 1, key: 1 }).skip((page - 1) * limit).limit(limit),
    SystemSetting.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getSetting = async (companyId, key) => {
  const setting = await SystemSetting.findOne({ company: companyId, key, isActive: true });
  if (!setting) throw new AppError("Setting not found", 404);
  return setting;
};

export const createSetting = async (body, actor, req = null) => {
  const { company, key } = body;
  if (!company || !key) throw new AppError("Company and key are required", 400);
  validateTeamSlaSetting(key, body.value);
  const existing = await SystemSetting.findOne({ company, key });
  if (existing) throw new AppError("Setting with this key already exists for this company", 409);
  const setting = await SystemSetting.create(body);
  try { await auditLog({ user: actor, action: "setting.create", entity: "SystemSetting", entityId: setting._id, changes: body, req }); } catch { /* ignore */ }
  return setting;
};

export const updateSetting = async (id, body, actor, req = null) => {
  const existing = await SystemSetting.findById(id).select("key");
  if (!existing) throw new AppError("Setting not found", 404);
  validateTeamSlaSetting(body.key || existing.key, body.value === undefined ? existing.value : body.value);
  const setting = await SystemSetting.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  try { await auditLog({ user: actor, action: "setting.update", entity: "SystemSetting", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return setting;
};

export const deleteSetting = async (id, actor, req = null) => {
  const setting = await SystemSetting.findByIdAndDelete(id);
  if (!setting) throw new AppError("Setting not found", 404);
  try { await auditLog({ user: actor, action: "setting.delete", entity: "SystemSetting", entityId: id, changes: { key: setting.key }, req }); } catch { /* ignore */ }
  return setting;
};

// Canonical defaults (typed) for the system-settings reference UI.
export const listSettingDefaults = () => getSettingKeyDefaults().map(([key, def]) => ({
  key,
  ...def,
}));

// Ensure canonical defaults exist for a company (idempotent, never overwrites).
export const ensureCompanyDefaults = async (companyId, actor, req = null) => {
  const company = await Company.findById(companyId);
  if (!company) throw new AppError("Company not found", 404);
  const created = await ensureDefaultSettings(companyId);
  try { await auditLog({ user: actor, action: "setting.ensure-defaults", entity: "Company", entityId: companyId, changes: { defaultsCreated: created }, req }); } catch { /* ignore */ }
  return { companyId, defaultsCreated: created };
};
