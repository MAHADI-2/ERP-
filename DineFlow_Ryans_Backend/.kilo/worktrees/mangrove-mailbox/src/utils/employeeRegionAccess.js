import EmployeeAssignment from "../model/EmployeeAssignment.js";
import Warehouse from "../model/Warehouse.js";
import Branch from "../model/Branch.js";
import District from "../model/District.js";
import Upazila from "../model/Upazila.js";
import Division from "../model/Division.js";
import AppError from "./AppError.js";
import { normalizeRole } from "./employeeRoles.js";

const isAdmin = (user) => user?.hasRole?.("admin") || normalizeRole(user?.role) === "admin";

const activeAssignmentQuery = (employeeId, now = new Date()) => ({
  employee: employeeId,
  isActive: true,
  activeFrom: { $lte: now },
  $or: [{ activeTo: null }, { activeTo: { $gt: now } }],
});

export const getActiveEmployeeAssignments = async (user, session) => {
  if (!user?._id) return [];
  const query = EmployeeAssignment.find(activeAssignmentQuery(user._id));
  if (session) query.session(session);
  const assignments = await query;
  if (assignments.length) return assignments;

  const role = normalizeRole(user.role);
  if (role === "branch-manager" && user.branch) {
    return [{ branch: user.branch }];
  }

  let historyQuery = EmployeeAssignment.exists({ employee: user._id });
  if (session) historyQuery = historyQuery.session(session);
  if (await historyQuery) return [];

  if (["branch-manager", "operations-manager"].includes(role) && user.branch) {
    return [{ branch: user.branch }];
  }
  if (role === "warehouse-manager" && user.assignedWarehouse) {
    return [{ warehouse: user.assignedWarehouse }];
  }

  const legacyScope = {
    division: user.assignedDivision,
    district: user.assignedDistrict,
    upazila: user.assignedUpazila,
    warehouse: user.assignedWarehouse,
    branch: user.branch,
  };
  return Object.values(legacyScope).some(Boolean) ? [legacyScope] : [];
};

export const getAssignedWarehouseIds = async (user, session) => {
  if (isAdmin(user)) return null;
  const role = normalizeRole(user?.role);
  if (user?.hasRole?.("business-owner") || normalizeRole(user?.role) === "business-owner") {
    if (user.company) {
      let query = Warehouse.find({ company: user.company }).select("_id");
      if (session) query = query.session(session);
      const warehouses = await query.lean();
      return warehouses.map((warehouse) => warehouse._id);
    }
  }
  const assignments = await getActiveEmployeeAssignments(user, session);
  if (!assignments.length) {
    // If there are any historical (inactive/expired) assignment records, preserve
    // the legacy behavior of returning [] — the user had scope but lost it.
    const hasAnyAssignment = await EmployeeAssignment.exists({ employee: user._id });
    if (hasAnyAssignment) return [];
    // No assignment records at all (e.g. immediately after login/refresh before
    // assignments are created). Fall back to direct user fields so inventory
    // still loads on hard refresh / direct URL.
    const directScopes = [];
    if (user.assignedWarehouse) directScopes.push({ _id: user.assignedWarehouse });
    if (user.branch) directScopes.push({ branch: user.branch });
    if (directScopes.length) {
      let query = Warehouse.find({ $or: directScopes, isActive: true }).select("_id");
      if (session) query = query.session(session);
      const warehouses = await query.lean();
      if (warehouses.length) return warehouses.map((warehouse) => warehouse._id);
    }
    return [];
  }

  const scopes = [];
  for (const assignment of assignments) {
    if (assignment.warehouse) {
      scopes.push({ _id: assignment.warehouse });
      continue;
    }
    if (assignment.branch) {
      scopes.push({ branch: assignment.branch });
      let branchQuery = Branch.findById(assignment.branch).select("defaultWarehouse");
      if (session) branchQuery = branchQuery.session(session);
      const branch = await branchQuery.lean();
      if (branch?.defaultWarehouse) scopes.push({ _id: branch.defaultWarehouse });
      continue;
    }
    const scope = {};
    for (const field of ["division", "district", "upazila"]) {
      if (assignment[field]) scope[field] = assignment[field];
    }
    scopes.push(scope);
  }
  if (!scopes.length) return [];
  let query = Warehouse.find({ $or: scopes }).select("_id");
  if (session) query = query.session(session);
  const warehouses = await query.lean();
  return warehouses.map((warehouse) => warehouse._id);
};

export const getAssignedRegionIds = async (user, field) => {
  if (isAdmin(user)) return null;
  const assignments = await getActiveEmployeeAssignments(user);
  const ids = new Set();
  for (const assignment of assignments) {
    // Resolve a branch assignment to its geographic address (division/district/upazila)
    // so branch scope flows through regional lookups.
    if (assignment.branch && !(assignment.division || assignment.district || assignment.upazila)) {
      const branchDoc = await Branch.findById(assignment.branch).select("address.division address.district address.upazila").lean();
      if (branchDoc?.address) {
        if (branchDoc.address.division) assignment.division = branchDoc.address.division;
        if (branchDoc.address.district) assignment.district = branchDoc.address.district;
        if (branchDoc.address.upazila) assignment.upazila = branchDoc.address.upazila;
      }
    }

    if (field === "warehouse") {
      const scope = ["division", "district", "upazila"].reduce((values, key) => {
        if (assignment[key]) values[key] = assignment[key];
        return values;
      }, {});
      if (assignment.warehouse) scope._id = assignment.warehouse;
      const warehouses = await Warehouse.find(scope).select("_id").lean();
      for (const warehouse of warehouses) ids.add(String(warehouse._id));
      continue;
    }

    if (field === "division") {
      if (assignment.division) ids.add(String(assignment.division));
      else if (assignment.district) {
        const district = await District.findById(assignment.district).select("division").lean();
        if (district) ids.add(String(district.division));
      } else if (assignment.upazila) {
        const upazila = await Upazila.findById(assignment.upazila).select("district").lean();
        const district = upazila && await District.findById(upazila.district).select("division").lean();
        if (district) ids.add(String(district.division));
      } else if (assignment.warehouse) {
        const warehouse = await Warehouse.findById(assignment.warehouse).select("division").lean();
        if (warehouse) ids.add(String(warehouse.division));
      }
      continue;
    }

    if (field === "district") {
      if (assignment.division) {
        const districts = await District.find({ division: assignment.division }).select("_id").lean();
        for (const district of districts) ids.add(String(district._id));
      } else if (assignment.district) ids.add(String(assignment.district));
      else if (assignment.upazila) {
        const upazila = await Upazila.findById(assignment.upazila).select("district").lean();
        if (upazila) ids.add(String(upazila.district));
      } else if (assignment.warehouse) {
        const warehouse = await Warehouse.findById(assignment.warehouse).select("district").lean();
        if (warehouse) ids.add(String(warehouse.district));
      }
      continue;
    }

    if (field === "upazila") {
      if (assignment.division) {
        const districts = await District.find({ division: assignment.division }).select("_id").lean();
        const upazilas = await Upazila.find({ district: { $in: districts.map((district) => district._id) } }).select("_id").lean();
        for (const upazila of upazilas) ids.add(String(upazila._id));
      } else if (assignment.district) {
        const upazilas = await Upazila.find({ district: assignment.district }).select("_id").lean();
        for (const upazila of upazilas) ids.add(String(upazila._id));
      } else if (assignment.upazila) ids.add(String(assignment.upazila));
      else if (assignment.warehouse) {
        const warehouse = await Warehouse.findById(assignment.warehouse).select("upazila").lean();
        if (warehouse?.upazila) ids.add(String(warehouse.upazila));
      }
    }
  }
  return [...ids];
};

export const assertWarehouseAccess = async (user, warehouseId, session) => {
  if (isAdmin(user)) return;
  const warehouseIds = await getAssignedWarehouseIds(user, session);
  if (!warehouseIds.some((id) => String(id) === String(warehouseId))) {
    throw new AppError("Not authorized for this warehouse", 403);
  }
};

const isCoveredRegion = async (assignment, field, id, session) => {
  if (String(assignment[field] || "") === String(id)) return true;
  if (field === "division") {
    if (assignment.district) {
      let query = District.findOne({ _id: assignment.district, division: id });
      if (session) query = query.session(session);
      if (await query) return true;
    }
    if (assignment.upazila) {
      let upazilaQuery = Upazila.findById(assignment.upazila);
      if (session) upazilaQuery = upazilaQuery.session(session);
      const upazila = await upazilaQuery;
      if (upazila) {
        let districtQuery = District.findOne({ _id: upazila.district, division: id });
        if (session) districtQuery = districtQuery.session(session);
        if (await districtQuery) return true;
      }
    }
    if (assignment.warehouse) {
      let query = Warehouse.findOne({ _id: assignment.warehouse, division: id });
      if (session) query = query.session(session);
      if (await query) return true;
    }
  }
  if (field === "district") {
    if (assignment.division) {
      let query = District.findOne({ _id: id, division: assignment.division });
      if (session) query = query.session(session);
      if (await query) return true;
    }
    if (assignment.upazila) {
      let query = Upazila.findOne({ _id: assignment.upazila, district: id });
      if (session) query = query.session(session);
      if (await query) return true;
    }
    if (assignment.warehouse) {
      let query = Warehouse.findOne({ _id: assignment.warehouse, district: id });
      if (session) query = query.session(session);
      if (await query) return true;
    }
  }
  if (field === "upazila") {
    if (assignment.district) {
      let query = Upazila.findOne({ _id: id, district: assignment.district });
      if (session) query = query.session(session);
      if (await query) return true;
    }
    if (assignment.division) {
      let upazilaQuery = Upazila.findById(id);
      if (session) upazilaQuery = upazilaQuery.session(session);
      const upazila = await upazilaQuery;
      if (upazila) {
        let districtQuery = District.findOne({ _id: upazila.district, division: assignment.division });
        if (session) districtQuery = districtQuery.session(session);
        if (await districtQuery) return true;
      }
    }
    if (assignment.warehouse) {
      let query = Warehouse.findOne({ _id: assignment.warehouse, upazila: id });
      if (session) query = query.session(session);
      if (await query) return true;
    }
  }
  if (field === "warehouse") {
    const scope = {};
    for (const key of ["division", "district", "upazila", "warehouse"]) {
      if (assignment[key]) scope[key] = assignment[key];
    }
    let query = Warehouse.exists({ _id: id, ...scope });
    if (session) query = query.session(session);
    if (await query) return true;
  }
  if (field === "branch") {
    if (assignment.warehouse) {
      let warehouseQuery = Warehouse.findById(assignment.warehouse).select("branch");
      if (session) warehouseQuery = warehouseQuery.session(session);
      const warehouse = await warehouseQuery.lean();
      if (String(warehouse?.branch || "") === String(id)) return true;
    }
    const branchScope = { _id: id };
    if (assignment.division) branchScope["address.division"] = assignment.division;
    if (assignment.district) branchScope["address.district"] = assignment.district;
    if (assignment.upazila) branchScope["address.upazila"] = assignment.upazila;
    let query = Branch.exists(branchScope);
    if (session) query = query.session(session);
    if (await query) return true;
  }
  return false;
};

export const assertRegionalScope = async (user, requested, session) => {
  if (isAdmin(user)) return;
  const fields = ["division", "district", "upazila", "warehouse", "branch"];
  const requestedScopes = fields
    .map((field) => [field, requested[field]])
    .filter(([, id]) => id);
  if (!requestedScopes.length) return;

  const assignments = await getActiveEmployeeAssignments(user, session);
  if (!assignments.length) throw new AppError("No active regional assignment", 403);
  for (const assignment of assignments) {
    let coversAll = true;
    for (const [field, id] of requestedScopes) {
      if (field === "warehouse") {
        if (!(await isCoveredRegion(assignment, field, id, session))) coversAll = false;
      } else if (!(await isCoveredRegion(assignment, field, id, session))) {
        coversAll = false;
      }
      if (!coversAll) break;
    }
    if (coversAll) return;
  }
  throw new AppError("Not authorized for the requested region", 403);
};

export const employeeWarehouseFilter = async (user, field = "warehouse", session) => {
  if (!user || isAdmin(user)) return {};
  const ids = await getAssignedWarehouseIds(user, session);
  return { [field]: { $in: ids } };
};

export const employeeRegionFilter = async (user, session) => {
  if (!user || isAdmin(user)) return {};
  const assignments = await getActiveEmployeeAssignments(user, session);
  if (!assignments.length) return { _id: { $in: [] } };

  const scopes = assignments.map((assignment) => {
    const scope = {};
    for (const field of ["division", "district", "upazila", "warehouse"]) {
      if (assignment[field]) scope[field] = assignment[field];
    }
    return scope;
  });
  return { $or: scopes };
};

export const assertEmployeeHasAssignments = async (user) => {
  if (isAdmin(user)) return;
  const role = normalizeRole(user?.role);
  if (["branch-manager", "operations-manager"].includes(role) && user.branch) return;
  if (role === "warehouse-manager" && user.assignedWarehouse) return;
  if (!(await getActiveEmployeeAssignments(user)).length) {
    throw new AppError("No active regional assignment", 403);
  }
};

export const validateAssignmentRegion = async (scope, session) => {
  const { division, district, upazila, warehouse, branch } = scope;
  const queryWithSession = (query) => (session ? query.session(session) : query);

  if (division && !(await queryWithSession(Division.exists({ _id: division })))) {
    throw new AppError("Division not found", 400);
  }
  if (district) {
    const districtDoc = await queryWithSession(District.findById(district));
    if (!districtDoc) throw new AppError("District not found", 400);
    if (division && String(districtDoc.division) !== String(division)) {
      throw new AppError("District does not belong to the selected division", 400);
    }
  }
  if (upazila) {
    const upazilaDoc = await queryWithSession(Upazila.findById(upazila));
    if (!upazilaDoc) throw new AppError("Upazila not found", 400);
    if (district && String(upazilaDoc.district) !== String(district)) {
      throw new AppError("Upazila does not belong to the selected district", 400);
    }
    if (division && !district) {
      const parent = await queryWithSession(District.findById(upazilaDoc.district));
      if (String(parent?.division) !== String(division)) {
        throw new AppError("Upazila does not belong to the selected division", 400);
      }
    }
  }
  if (warehouse) {
    const warehouseDoc = await queryWithSession(Warehouse.findById(warehouse));
    if (!warehouseDoc) throw new AppError("Warehouse not found", 400);
    if (division && String(warehouseDoc.division) !== String(division)) {
      throw new AppError("Warehouse does not belong to the selected division", 400);
    }
    if (district && String(warehouseDoc.district) !== String(district)) {
      throw new AppError("Warehouse does not belong to the selected district", 400);
    }
    if (upazila && String(warehouseDoc.upazila) !== String(upazila)) {
      throw new AppError("Warehouse does not belong to the selected upazila", 400);
    }
  }
  if (branch) {
    const branchDoc = await queryWithSession(Branch.findById(branch));
    if (!branchDoc) throw new AppError("Branch not found", 400);
    if (division && String(branchDoc.address?.division) !== String(division)) {
      throw new AppError("Branch does not belong to the selected division", 400);
    }
    if (district && String(branchDoc.address?.district) !== String(district)) {
      throw new AppError("Branch does not belong to the selected district", 400);
    }
    if (upazila && String(branchDoc.address?.upazila) !== String(upazila)) {
      throw new AppError("Branch does not belong to the selected upazila", 400);
    }
    if (warehouse && String(branchDoc.defaultWarehouse) !== String(warehouse)) {
      throw new AppError("Branch default warehouse does not match the selected warehouse", 400);
    }
  }
};
