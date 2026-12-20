import catchAsync from "../utils/catchAsync.js";
import * as s from "./permissionService.js";
import AppError from "../utils/AppError.js";

// ============================================================
// PERMISSION CONTROLLER
// ============================================================
export const seedPermissions = catchAsync(async (req, res) => {
  await s.seedDefaultPermissions();
  res.json({ status: "success", message: "Default permissions seeded" });
});
export const listPermissions = catchAsync(async (req, res) => {
  const data = await s.listPermissions(req.query);
  res.json({ status: "success", data });
});
export const createPermission = catchAsync(async (req, res) => {
  const data = await s.createPermission(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updatePermission = catchAsync(async (req, res) => {
  const data = await s.updatePermission(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deletePermission = catchAsync(async (req, res) => {
  await s.deletePermission(req.params.id, req.user, req);
  res.json({ status: "success", message: "Permission deleted" });
});

// ============================================================
// GRANULAR ROLE CONTROLLER
// ============================================================
export const listGranularRoles = catchAsync(async (req, res) => {
  const data = await s.listGranularRoles(req.query);
  res.json({ status: "success", data });
});
export const createGranularRole = catchAsync(async (req, res) => {
  const data = await s.createGranularRole(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateGranularRole = catchAsync(async (req, res) => {
  const data = await s.updateGranularRole(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteGranularRole = catchAsync(async (req, res) => {
  await s.deleteGranularRole(req.params.id, req.user, req);
  res.json({ status: "success", message: "Role deleted" });
});

// ============================================================
// EMPLOYEE ROLE ASSIGNMENT CONTROLLER
// ============================================================
export const assignRolesToEmployee = catchAsync(async (req, res) => {
  const data = await s.assignRolesToEmployee(req.params.employeeId, req.body.roleCodes || [], req.user, req);
  res.json({ status: "success", data });
});
export const revokeRolesFromEmployee = catchAsync(async (req, res) => {
  const data = await s.revokeRolesFromEmployee(req.params.employeeId, req.body.roleCodes || [], req.user, req);
  res.json({ status: "success", data });
});
export const getEmployeeRoles = catchAsync(async (req, res) => {
  const data = await s.getEmployeeRoles(req.params.employeeId);
  res.json({ status: "success", data });
});

// Check if employee has a permission (for frontend use)
export const checkEmployeePermission = catchAsync(async (req, res) => {
  const { employeeId, permission } = req.query;
  if (!employeeId || !permission) {
    throw new AppError("employeeId and permission query params are required", 400);
  }
  const hasPermission = await s.employeeHasPermission(employeeId, permission);
  res.json({ status: "success", data: { employeeId, permission, hasPermission } });
});
