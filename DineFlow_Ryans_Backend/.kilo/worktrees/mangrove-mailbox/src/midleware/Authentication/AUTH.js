import jwt from "jsonwebtoken";
import User from "../../model/User.js";
import AppError from "../../utils/AppError.js";
import config from "../../config.js";
import { assertEmployeeHasAssignments, assertRegionalScope } from "../../utils/employeeRegionAccess.js";

const getToken = (req) => {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.split(" ")[1] : null;
};

export const AUTH = async (req, res, next) => {
  try {
    const token = getToken(req);
    if (!token) throw new AppError("Login required", 401);

    let decoded;
    try {
      decoded = jwt.verify(token, config.SECRET_PASS);
    } catch {
      throw new AppError("Invalid or expired token", 401);
    }

    const user = await User.findById(decoded.id);
    if (!user) throw new AppError("User no longer exists", 401);
    if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) {
      throw new AppError("Invalid or expired token", 401);
    }
    if (user.isBlocked) throw new AppError("Account is blocked. Contact support.", 403);
    if (user.isEmployee() && !user.canLogin()) {
      throw new AppError(`Account is ${user.status || "blocked"}. Contact your administrator.`, 403);
    }
    req.user = user;
    return next();
  } catch (err) {
    next(err);
  }
};

// attaches req.user if a valid token exists, never fails
export const optionalAUTH = async (req, res, next) => {
  try {
    const token = getToken(req);
    if (token) {
      const decoded = jwt.verify(token, config.SECRET_PASS);
      req.user = await User.findById(decoded.id);
    }
  } catch {
    /* ignore */
  }
  return next();
};

export const isAdmin = (req, res, next) => {
  if (!req.user) {
    return next(new AppError("Authentication required", 401));
  }
  // isAdmin is restricted to genuinely administrator roles only:
  // - "admin" (SUPER_ADMIN): platform technical administration
  // - "business-owner" (BUSINESS_OWNER): company-wide business administration
  // Ordinary staff roles (branch-manager, warehouse-operator, sales-representative,
  // accountant, etc.) must NOT be treated as administrators.
  if (!req.user.hasAnyRole(["admin", "business-owner"])) {
    return next(new AppError("Administrator access only", 403));
  }
  return next();
};

// Allows users with any official employee role.
export const isEmployee = (req, res, next) => {
  if (!req.user || !req.user.isEmployee()) {
    return next(new AppError("Employee access only", 403));
  }
  return next();
};

// Restricts access to one or more roles
export const roleIn = (...roles) => (req, res, next) => {
  if (!req.user || !req.user.hasAnyRole(roles)) {
    return next(new AppError(`Access restricted to: ${roles.join(", ")}`, 403));
  }
  return next();
};

// Admin or manager
export const isAdminOrManager = roleIn("admin", "branch-manager");

// Admin, branch manager or sales representative
export const isAdminManagerOrSr = roleIn("admin", "branch-manager", "sales-representative");

// Ensures the employee can access the given region.
// Admin: all regions.
// Other employees: only their assigned region (division/district/upazila/warehouse).
// Param names read from req.params: divisionId, districtId, upazilaId, warehouseId,
// or body: division, district, upazila, warehouse.
export const regionalAccess = async (req, res, next) => {
  const user = req.user;
  if (!user || !user.isEmployee()) {
    return next(new AppError("Employee access only", 403));
  }

  if (user.isSuperAdmin() || user.isBusinessOwner()) return next();

  const getId = (...keys) => {
    for (const key of keys) {
      const value = req.params?.[key] || req.body?.[key] || req.query?.[key];
      if (value) return value;
    }
    return undefined;
  };
  const requested = {
    division: getId("divisionId", "division"),
    district: getId("districtId", "district"),
    upazila: getId("upazilaId", "upazila"),
    warehouse: getId("warehouseId", "warehouse"),
  };

  await assertEmployeeHasAssignments(user);
  await assertRegionalScope(user, requested);
  for (const warehouseKey of ["fromWarehouse", "toWarehouse"]) {
    const warehouseId = getId(warehouseKey);
    if (warehouseId) await assertRegionalScope(user, { warehouse: warehouseId });
  }
  return next();
};

// Customer-only access
export const isCustomer = (req, res, next) => {
  if (!req.user || !req.user.isCustomer()) {
    return next(new AppError("Customer access only", 403));
  }
  return next();
};
