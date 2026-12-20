// Builds a MongoDB match object that scopes results to the user's assigned region.
// Admin sees everything. Other employees see only their assigned division/district/upazila/warehouse.
export const regionalFilter = (user, fieldOverrides = {}) => {
  if (!user || !user.isEmployee()) return {};
  if (user.role === "admin") return {};

  const division = fieldOverrides.divisionId || fieldOverrides.division || user.assignedDivision;
  const district = fieldOverrides.districtId || fieldOverrides.district || user.assignedDistrict;
  const upazila = fieldOverrides.upazilaId || fieldOverrides.upazila || user.assignedUpazila;
  const warehouse = fieldOverrides.warehouseId || fieldOverrides.warehouse || user.assignedWarehouse;

  const filter = {};
  if (division) filter[fieldOverrides.divisionField || "division"] = division;
  if (district) filter[fieldOverrides.districtField || "district"] = district;
  if (upazila) filter[fieldOverrides.upazilaField || "upazila"] = upazila;
  if (warehouse) filter[fieldOverrides.warehouseField || "warehouse"] = warehouse;
  return filter;
};

// Returns the set of region ids an employee is allowed to see.
export const employeeRegionIds = (user) => {
  if (!user || !user.isEmployee()) return {};
  if (user.role === "admin") return { all: true };
  return {
    division: user.assignedDivision,
    district: user.assignedDistrict,
    upazila: user.assignedUpazila,
    warehouse: user.assignedWarehouse,
  };
};
