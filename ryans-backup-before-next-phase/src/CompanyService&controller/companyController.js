import catchAsync from "../utils/catchAsync.js";
import * as s from "./companyService.js";

// ============================================================
// COMPANY CONTROLLER
// ============================================================
export const listCompanies = catchAsync(async (req, res) => {
  const result = await s.listCompanies(req.query);
  res.json({ status: "success", data: result });
});
export const getCompany = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getCompany(req.params.id) });
});
export const createCompany = catchAsync(async (req, res) => {
  const data = await s.createCompany(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCompany = catchAsync(async (req, res) => {
  const data = await s.updateCompany(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCompany = catchAsync(async (req, res) => {
  await s.deleteCompany(req.params.id, req.user, req);
  res.json({ status: "success", message: "Company deleted" });
});
export const toggleCompany = catchAsync(async (req, res) => {
  const data = await s.toggleCompany(req.params.id, req.user, req);
  res.json({ status: "success", data });
});

// ============================================================
// BRANCH CONTROLLER
// ============================================================
export const listBranches = catchAsync(async (req, res) => {
  const result = await s.listBranches(req.query);
  res.json({ status: "success", data: result });
});
export const getBranch = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getBranch(req.params.id) });
});
export const createBranch = catchAsync(async (req, res) => {
  const data = await s.createBranch(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateBranch = catchAsync(async (req, res) => {
  const data = await s.updateBranch(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteBranch = catchAsync(async (req, res) => {
  await s.deleteBranch(req.params.id, req.user, req);
  res.json({ status: "success", message: "Branch deleted" });
});
export const assignBranchManager = catchAsync(async (req, res) => {
  const data = await s.assignBranchManager(req.params.id, req.body.managerId, req.user, req);
  res.json({ status: "success", data });
});

// ============================================================
// DEPARTMENT CONTROLLER
// ============================================================
export const listDepartments = catchAsync(async (req, res) => {
  const result = await s.listDepartments(req.query);
  res.json({ status: "success", data: result });
});
export const getDepartment = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getDepartment(req.params.id) });
});
export const createDepartment = catchAsync(async (req, res) => {
  const data = await s.createDepartment(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateDepartment = catchAsync(async (req, res) => {
  const data = await s.updateDepartment(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteDepartment = catchAsync(async (req, res) => {
  await s.deleteDepartment(req.params.id, req.user, req);
  res.json({ status: "success", message: "Department deleted" });
});

// ============================================================
// CURRENCY CONTROLLER
// ============================================================
export const listCurrencies = catchAsync(async (req, res) => {
  const result = await s.listCurrencies(req.query);
  res.json({ status: "success", data: result });
});
export const createCurrency = catchAsync(async (req, res) => {
  const data = await s.createCurrency(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCurrency = catchAsync(async (req, res) => {
  const data = await s.updateCurrency(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCurrency = catchAsync(async (req, res) => {
  await s.deleteCurrency(req.params.id, req.user, req);
  res.json({ status: "success", message: "Currency deleted" });
});

// ============================================================
// TAX CONTROLLER
// ============================================================
export const listTaxes = catchAsync(async (req, res) => {
  const result = await s.listTaxes(req.query);
  res.json({ status: "success", data: result });
});
export const createTax = catchAsync(async (req, res) => {
  const data = await s.createTax(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateTax = catchAsync(async (req, res) => {
  const data = await s.updateTax(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteTax = catchAsync(async (req, res) => {
  await s.deleteTax(req.params.id, req.user, req);
  res.json({ status: "success", message: "Tax deleted" });
});

// ============================================================
// COUNTRY CONTROLLER
// ============================================================
export const listCountries = catchAsync(async (req, res) => {
  const result = await s.listCountries(req.query);
  res.json({ status: "success", data: result });
});
export const createCountry = catchAsync(async (req, res) => {
  const data = await s.createCountry(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCountry = catchAsync(async (req, res) => {
  const data = await s.updateCountry(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCountry = catchAsync(async (req, res) => {
  await s.deleteCountry(req.params.id, req.user, req);
  res.json({ status: "success", message: "Country deleted" });
});

// ============================================================
// SYSTEM SETTING CONTROLLER
// ============================================================
export const listSettings = catchAsync(async (req, res) => {
  const result = await s.listSettings(req.query);
  res.json({ status: "success", data: result });
});
export const getSetting = catchAsync(async (req, res) => {
  const data = await s.getSetting(req.params.companyId, req.params.key);
  res.json({ status: "success", data });
});
export const createSetting = catchAsync(async (req, res) => {
  const data = await s.createSetting(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateSetting = catchAsync(async (req, res) => {
  const data = await s.updateSetting(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSetting = catchAsync(async (req, res) => {
  await s.deleteSetting(req.params.id, req.user, req);
  res.json({ status: "success", message: "Setting deleted" });
});

// Canonical setting defaults (typed reference)
export const listSettingDefaults = catchAsync(async (_req, res) => {
  res.json({ status: "success", data: s.listSettingDefaults() });
});
// Ensure canonical defaults exist for a company (idempotent)
export const ensureCompanyDefaults = catchAsync(async (req, res) => {
  const data = await s.ensureCompanyDefaults(req.params.companyId, req.user, req);
  res.json({ status: "success", data });
});
