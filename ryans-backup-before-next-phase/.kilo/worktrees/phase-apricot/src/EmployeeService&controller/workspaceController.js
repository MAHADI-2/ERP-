import catchAsync from "../utils/catchAsync.js";
import * as s from "./workspaceService.js";
import AppError from "../utils/AppError.js";
import { normalizeRole, isStaffRole } from "../utils/employeeRoles.js";

export const getWorkspace = catchAsync(async (req, res) => {
  const workspace = await s.getWorkspace(req.user);
  res.json({ status: "success", data: workspace });
});

export const staffAccessGate = catchAsync(async (req, res, next) => {
  const user = req.user;
  if (!user) {
    throw new AppError("Authentication required", 401);
  }
  if (user.isBlocked) {
    throw new AppError("Account is blocked", 403);
  }
  // Canonical staff check: normalize the stored role, so "admin" (SUPER_ADMIN)
  // and legacy spellings ("SUPER_ADMIN") are always treated as staff.
  // Customers ("user") and unknown values are rejected.
  const role = normalizeRole(user.role);
  if (!isStaffRole(role)) {
    throw new AppError("Staff portal access only. Customer accounts cannot access /staff.", 403);
  }
  return next();
});