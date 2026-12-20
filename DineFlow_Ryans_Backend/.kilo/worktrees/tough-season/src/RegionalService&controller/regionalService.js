import Division from "../model/Division.js";
import District from "../model/District.js";
import Upazila from "../model/Upazila.js";
import Warehouse from "../model/Warehouse.js";
import User from "../model/User.js";
import Company from "../model/Company.js";
import Branch from "../model/Branch.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { getAssignedRegionIds, getAssignedWarehouseIds, assertRegionalScope } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";

const normalizeOptionalWarehouseReferences = (body) => {
  const normalized = { ...body };
  for (const field of ["company", "branch", "upazila", "manager", "countryId"]) {
    if (normalized[field] === "") normalized[field] = null;
  }
  return normalized;
};

// ---------- Divisions ----------
export const listDivisions = async (q = {}, user = null) => {
  const filter = {};
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (user && normalizeRole(user.role) !== "admin") filter._id = { $in: await getAssignedRegionIds(user, "division") };
  return Division.find(filter).sort({ name: 1 });
};
export const createDivision = async (body, user, req) => {
  const div = await Division.create(body);
  try { await auditLog({ user, action: "region.division.create", entity: "Division", entityId: div._id, changes: body, req }); } catch { /* ignore */ }
  return div;
};
export const updateDivision = async (id, body, user, req) => {
  const div = await Division.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!div) throw new AppError("Division not found", 404);
  try { await auditLog({ user, action: "region.division.update", entity: "Division", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return div;
};
export const deleteDivision = async (id, user, req) => {
  const div = await Division.findByIdAndDelete(id);
  if (!div) throw new AppError("Division not found", 404);
  try { await auditLog({ user, action: "region.division.delete", entity: "Division", entityId: id, changes: { name: div.name }, req }); } catch { /* ignore */ }
  return div;
};

// ---------- Districts ----------
export const listDistricts = async (q = {}, user = null) => {
  const filter = {};
  if (q.division) filter.division = q.division;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (user && normalizeRole(user.role) !== "admin") filter._id = { $in: await getAssignedRegionIds(user, "district") };
  return District.find(filter).populate("division", "name code").sort({ name: 1 });
};
export const createDistrict = async (body, user, req) => {
  const div = await District.create(body);
  try { await auditLog({ user, action: "region.district.create", entity: "District", entityId: div._id, changes: body, req }); } catch { /* ignore */ }
  return div;
};
export const updateDistrict = async (id, body, user, req) => {
  const dist = await District.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!dist) throw new AppError("District not found", 404);
  try { await auditLog({ user, action: "region.district.update", entity: "District", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return dist;
};
export const deleteDistrict = async (id, user, req) => {
  const dist = await District.findByIdAndDelete(id);
  if (!dist) throw new AppError("District not found", 404);
  try { await auditLog({ user, action: "region.district.delete", entity: "District", entityId: id, changes: { name: dist.name }, req }); } catch { /* ignore */ }
  return dist;
};

// ---------- Upazilas ----------
export const listUpazilas = async (q = {}, user = null) => {
  const filter = {};
  if (q.district) filter.district = q.district;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (user && normalizeRole(user.role) !== "admin") filter._id = { $in: await getAssignedRegionIds(user, "upazila") };
  return Upazila.find(filter).populate("district", "name code").sort({ name: 1 });
};
export const createUpazila = async (body, user, req) => {
  const upazila = await Upazila.create(body);
  try { await auditLog({ user, action: "region.upazila.create", entity: "Upazila", entityId: upazila._id, changes: body, req }); } catch { /* ignore */ }
  return upazila;
};
export const updateUpazila = async (id, body, user, req) => {
  const upazila = await Upazila.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!upazila) throw new AppError("Upazila not found", 404);
  try { await auditLog({ user, action: "region.upazila.update", entity: "Upazila", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return upazila;
};
export const deleteUpazila = async (id, user, req) => {
  const upazila = await Upazila.findByIdAndDelete(id);
  if (!upazila) throw new AppError("Upazila not found", 404);
  try { await auditLog({ user, action: "region.upazila.delete", entity: "Upazila", entityId: id, changes: { name: upazila.name }, req }); } catch { /* ignore */ }
  return upazila;
};

// ---------- Warehouses ----------
export const listWarehouses = async (q = {}, user = null) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.branch) filter.branch = q.branch;
  if (q.division) filter.division = q.division;
  if (q.district) filter.district = q.district;
  if (q.upazila) filter.upazila = q.upazila;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const role = normalizeRole(user?.role);
  if (user && role === "business-owner") {
    filter.company = user.company || { $in: [] };
  } else if (user && role !== "admin") {
    filter._id = { $in: await getAssignedWarehouseIds(user) };
  }
  return Warehouse.find(filter)
    .populate("company", "name code")
    .populate("branch", "name code")
    .populate("division", "name code")
    .populate("district", "name code")
    .populate("upazila", "name code")
    .populate("manager", "name email phone employeeId role")
    .sort({ name: 1 });
};

export const repairMissingWarehouseBranchLinks = async ({ apply = false, companyId = null } = {}) => {
  const filter = {
    company: { $exists: true, $ne: null },
  };
  if (companyId) filter.company = companyId;
  const warehouses = await Warehouse.find(filter).select("_id name code company branch").lean();
  const linked = [];
  const unresolved = [];

  for (const warehouse of warehouses) {
    if (warehouse.branch) {
      const branch = await Branch.findById(warehouse.branch).select("_id company name").lean();
      if (!branch || String(branch.company) !== String(warehouse.company)) {
        unresolved.push({
          warehouseId: warehouse._id,
          warehouseName: warehouse.name,
          reason: branch ? "Linked branch belongs to a different company" : "Linked branch does not exist",
        });
      }
      continue;
    }

    const branches = await Branch.find({ company: warehouse.company, isActive: true })
      .select("_id defaultWarehouse name code")
      .lean();
    const defaultMatches = branches.filter(
      (branch) => String(branch.defaultWarehouse || "") === String(warehouse._id),
    );
    const candidate = defaultMatches.length === 1
      ? defaultMatches[0]
      : defaultMatches.length === 0 && branches.length === 1
        ? branches[0]
        : null;
    if (!candidate) {
      unresolved.push({
        warehouseId: warehouse._id,
        warehouseName: warehouse.name,
        reason: "No unique active branch relation can be inferred safely",
      });
      continue;
    }

    linked.push({
      warehouseId: warehouse._id,
      warehouseName: warehouse.name,
      branchId: candidate._id,
      branchName: candidate.name,
    });
    if (apply) {
      await Warehouse.updateOne(
        { _id: warehouse._id, $or: [{ branch: null }, { branch: { $exists: false } }] },
        { $set: { branch: candidate._id } },
      );
    }
  }
  return { dryRun: !apply, linked, unresolved };
};

export const getWarehouse = async (id, user = null) => {
  const role = normalizeRole(user?.role);
  if (user && !["admin", "business-owner"].includes(role)) {
    await assertRegionalScope(user, { warehouse: id });
  }
  const wh = await Warehouse.findById(id)
    .populate("division", "name code")
    .populate("district", "name code")
    .populate("upazila", "name code")
    .populate("manager", "name email phone employeeId role");
  if (!wh) throw new AppError("Warehouse not found", 404);
  if (role === "business-owner" && String(wh.company || "") !== String(user.company || "")) {
    throw new AppError("Not authorized for this warehouse", 403);
  }
  return wh;
};
export const createWarehouse = async (body, user, req) => {
  const normalizedBody = normalizeOptionalWarehouseReferences(body);
  const { company, branch } = normalizedBody;
  if (company) {
    const companyDoc = await Company.findById(company);
    if (!companyDoc || !companyDoc.isActive) throw new AppError("Company not found or inactive", 400);
  }
  if (branch) {
    const branchDoc = await Branch.findById(branch);
    if (!branchDoc || !branchDoc.isActive) throw new AppError("Branch not found or inactive", 400);
    if (company && String(branchDoc.company) !== String(company)) {
      throw new AppError("Branch does not belong to the selected company", 400);
    }
  }
  const wh = await Warehouse.create(normalizedBody);
  try { await auditLog({ user, action: "region.warehouse.create", entity: "Warehouse", entityId: wh._id, changes: normalizedBody, req }); } catch { /* ignore */ }
  return wh;
};
export const updateWarehouse = async (id, body, user, req) => {
  const normalizedBody = normalizeOptionalWarehouseReferences(body);
  const wh = await Warehouse.findById(id);
  if (!wh) throw new AppError("Warehouse not found", 404);
  if (normalizedBody.company) {
    const companyDoc = await Company.findById(normalizedBody.company);
    if (!companyDoc || !companyDoc.isActive) throw new AppError("Company not found or inactive", 400);
  }
  if (normalizedBody.branch) {
    const branchDoc = await Branch.findById(normalizedBody.branch);
    if (!branchDoc || !branchDoc.isActive) throw new AppError("Branch not found or inactive", 400);
    const company = normalizedBody.company || (wh.company ? String(wh.company) : undefined);
    if (company && String(branchDoc.company) !== String(company)) {
      throw new AppError("Branch does not belong to the selected company", 400);
    }
  }
  const updated = await Warehouse.findByIdAndUpdate(id, normalizedBody, { returnDocument: "after", runValidators: true });
  if (!updated) throw new AppError("Warehouse not found", 404);
  try { await auditLog({ user, action: "region.warehouse.update", entity: "Warehouse", entityId: id, changes: normalizedBody, req }); } catch { /* ignore */ }
  return updated;
};
export const deleteWarehouse = async (id, user, req) => {
  const wh = await Warehouse.findByIdAndDelete(id);
  if (!wh) throw new AppError("Warehouse not found", 404);
  try { await auditLog({ user, action: "region.warehouse.delete", entity: "Warehouse", entityId: id, changes: { name: wh.name }, req }); } catch { /* ignore */ }
  return wh;
};
export const assignWarehouseManager = async (id, managerId, user, req) => {
  const wh = await Warehouse.findById(id);
  if (!wh) throw new AppError("Warehouse not found", 404);
  const manager = await User.findById(managerId);
  if (!manager || !manager.isEmployee()) throw new AppError("Manager must be an employee", 400);
  wh.manager = managerId;
  await wh.save();
  try { await auditLog({ user, action: "region.warehouse.assign-manager", entity: "Warehouse", entityId: id, changes: { manager: managerId }, req }); } catch { /* ignore */ }
  return wh;
};
