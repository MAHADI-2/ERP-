import User from "../../model/User.js";
import GranularRole from "../../model/GranularRole.js";
import Permission from "../../model/Permission.js";
import Warehouse from "../../model/Warehouse.js";
import AppError from "../../utils/AppError.js";
import {
  assertWarehouseAccess,
  assertRegionalScope,
  employeeWarehouseFilter,
  getAssignedWarehouseIds,
} from "../../utils/employeeRegionAccess.js";
import { normalizeRole } from "../../utils/employeeRoles.js";

// Phase 2: Single authoritative permission registry (Layer A).
// Every code here is the only valid permission string used by the backend,
// the workspace menu, and the frontend. Frontend must not reference any
// permission absent from this list. Legend: the role map below grants codes
// per role; conditionals (approval thresholds) are enforced in service logic
// via SystemSetting config keys (never hardcoded numbers).
export const MATRIX_PERMISSION_CODES = [
  "audit.view", "branch.view",
  "campaign.approve", "campaign.create",
  "cod.settle", "cod.view",
  "company.view",
  "coupon.manage", "coupon.view",
  "customer.manage", "customer.view",
  "department.view",
  "directive.manage", "directive.view",
  "employee.invite", "employee.manage", "employee.view",
  "expense.manage", "expense.view",
  "finance.manage", "finance.view",
  "geography.manage", "geography.view",
  "inventory.adjust", "inventory.receive", "inventory.transfer", "inventory.view",
  "marketing.manage", "marketing.view",
  "order.cancel", "order.process", "order.view",
  "payment.refund", "payment.view", "payment.verify",
  "product.approve", "product.archive", "product.create", "product.publish", "product.view",
  "purchase.approve", "purchase.create", "purchase.send", "purchase.view",
  "production.execute", "production.manage", "production.view",
  "refund.approve", "refund.complete", "refund.pay", "refund.request", "refund.view",
  "reports.view",
  "return.manage", "return.view",
  "settings.manage", "settings.view",
  "shipment.assign", "shipment.manage", "shipment.track", "shipment.view",
  "stock.adjustment.view", "stock.transfer.view",
  "supplier.manage", "supplier.view",
  "team.manage", "team.remind", "team.reassign", "team.view",
  "work.assign", "work.escalate", "work.reassign",
  "ticket.assign", "ticket.close", "ticket.manage", "ticket.view",
  "qa.answer", "qa.moderate",
  "warehouse.view",
  "warranty.manage", "warranty.view",
];

export const MATRIX_ROLE_PERMISSION_MAP = {
  // SUPER_ADMIN (codebase role "admin") - full access to every registry code.
  admin: [
    "campaign.approve", "campaign.create",
    "cod.settle", "cod.view",
    "company.view",
    "coupon.manage", "coupon.view",
    "customer.manage", "customer.view",
    "department.view",
    "directive.manage", "directive.view",
    "employee.invite", "employee.manage", "employee.view",
    "expense.manage", "expense.view",
    "finance.manage", "finance.view",
    "inventory.adjust", "inventory.receive", "inventory.transfer", "inventory.view",
    "marketing.manage", "marketing.view",
    "order.cancel", "order.process", "order.view",
  "payment.refund", "payment.view", "payment.verify",
    "product.approve", "product.archive", "product.create", "product.publish", "product.view",
    "purchase.approve", "purchase.create", "purchase.send", "purchase.view",
    "refund.approve", "refund.complete", "refund.pay", "refund.request", "refund.view",
    "reports.view",
    "settings.manage", "settings.view",
    "shipment.assign", "shipment.manage", "shipment.track", "shipment.view",
    "stock.adjustment.view", "stock.transfer.view",
    "supplier.manage", "supplier.view",
    "team.manage", "team.remind", "team.reassign", "team.view",
    "work.assign", "work.escalate", "work.reassign",
    "ticket.assign", "ticket.close", "ticket.manage", "ticket.view",
    "audit.view",
    "qa.answer", "qa.moderate",
    "warehouse.view",
    "warranty.manage", "warranty.view",
  ],
  // BUSINESS_OWNER - read-all, approvals above limits (frozen Q1, Q4, Q5, Q6)
  "business-owner": [
    "product.view", "product.approve", "product.archive",
    "purchase.view", "purchase.approve",
    "inventory.view", "inventory.adjust",
    "order.view",
    "shipment.view",
    "payment.view",
    "refund.view", "refund.approve",
    "finance.view", "expense.manage", "settings.manage",
    "company.view",
    "reports.view", "marketing.view",
    "customer.view", "ticket.view", "settings.view", "audit.view",
    "warehouse.view", "branch.view", "department.view", "employee.view", "employee.invite",
    "return.view", "warranty.view", "cod.view", "expense.view",
    "supplier.view", "directive.view", "coupon.view",
    "campaign.approve",
    "geography.view",
    "employee.invite",
    "team.manage", "team.remind", "team.reassign", "team.view",
    "work.assign", "work.escalate", "work.reassign",
    "qa.answer", "qa.moderate",
  ],
  // BRANCH_MANAGER - scoped to own branch (frozen Q2, Q3, Q7)
  "branch-manager": [
    "product.view",
    "purchase.view", "purchase.create", "purchase.approve",
    "inventory.view", "inventory.adjust",
    "order.view", "order.process", "order.cancel",
    "shipment.view",
    "payment.view",
    "refund.view",
    "finance.view", "reports.view",
    "customer.view", "customer.manage",
    "ticket.view",
    "directive.manage", "directive.view",
    "coupon.view",
    "expense.view", "expense.manage",
    "supplier.view",
    "employee.view",
    "return.view", "warranty.view", "cod.view",
    "refund.approve",
    "return.manage",
    "employee.invite",
    "team.manage", "team.remind", "team.reassign", "team.view",
    "work.assign", "work.escalate", "work.reassign",
  ],
  // OPERATIONS_MANAGER - regional
  "operations-manager": [
    "product.view",
    "branch.view",
    "purchase.view", "purchase.create",
    "inventory.view",
    "order.view", "order.process", "order.cancel",
    "shipment.view", "shipment.assign", "shipment.track",
    "payment.view",
    "refund.view",
    "reports.view",
    "customer.view", "customer.manage",
    "ticket.view", "ticket.assign", "ticket.close",
    "directive.manage", "directive.view",
    "coupon.view",
    "expense.view",
    "supplier.view",
    "employee.view",
    "return.view", "warranty.view", "cod.view", "cod.settle",
    "team.remind", "team.reassign", "team.view",
    "work.assign", "work.escalate", "work.reassign",
  ],
  // PRODUCT_MANAGER - catalog, company-wide
  "product-manager": [
    "product.view", "product.create", "product.publish",
    "inventory.view",
    "purchase.view", "purchase.create",
    "order.view",
    "shipment.view",
    "payment.view",
    "refund.view",
    "return.view", "warranty.view",
    "reports.view",
    "customer.view",
    "ticket.view",
    "coupon.view", "expense.view", "supplier.view",
    "work.escalate",
    "production.view", "production.manage",
    "qa.answer", "qa.moderate",
  ],
  // PROCUREMENT_MANAGER - PR/PO/GRN/supplier
  "procurement-manager": [
    "product.view",
    "purchase.view", "purchase.create", "purchase.approve", "purchase.send",
    "inventory.view", "inventory.transfer",
    "supplier.manage",
    "order.view",
    "shipment.view",
    "payment.view",
    "refund.view",
    "return.view", "warranty.view",
    "reports.view",
    "customer.view",
    "ticket.view",
    "coupon.view", "expense.view", "supplier.view", "directive.view",
    "warehouse.view", "branch.view", "department.view", "employee.view",
    "work.escalate",
    "production.view",
  ],
  // WAREHOUSE_MANAGER - own warehouse(s) only (not branch)
  "warehouse-manager": [
    "product.view",
    "purchase.view", "purchase.create",
    "inventory.view", "inventory.receive", "inventory.adjust", "inventory.transfer",
    "order.view", "order.process",
    "shipment.view", "shipment.assign",
    "payment.view",
    "refund.view",
    "return.view",
    "return.manage",
    "warranty.view",
    "reports.view",
    "customer.view",
    "ticket.view",
    "expense.view",
    "supplier.view",
    "employee.view",
    "warehouse.view", "branch.view", "department.view",
    "team.view", "team.remind", "team.reassign",
    "work.assign", "work.escalate", "work.reassign",
    "production.view", "production.manage", "production.execute",
  ],
  // WAREHOUSE_OPERATOR - floor tasks only
  "warehouse-operator": [
    "warehouse.view",
    "inventory.view", "inventory.receive", "inventory.transfer",
    "order.view", "order.process",
    "shipment.view",
    "return.view", "return.manage",
    "warranty.view",
    "reports.view",
    "work.escalate",
  ],
  // SALES_REPRESENTATIVE - regional customers/orders
  "sales-representative": [
    "product.view",
    "order.view", "order.process",
    "customer.view", "customer.manage",
    "ticket.view",
    "return.view", "warranty.view",
    "coupon.view",
    "reports.view",
    "work.escalate",
    "qa.answer", "qa.moderate",
  ],
  // MARKETING_MANAGER - campaigns/coupons
  "marketing-manager": [
    "product.view",
    "campaign.create", "marketing.manage",
    "order.view",
    "shipment.view",
    "refund.view",
    "return.view",
    "reports.view",
    "customer.view",
    "ticket.view",
    "coupon.view",
    "work.escalate",

  ],
  // ACCOUNTANT - finance, refund payout (treasury, Q10)
  "accountant": [
    "product.view",
    "purchase.view",
    "inventory.view",
    "order.view",
    "shipment.view",
    "payment.verify",
    "refund.view", "refund.approve", "refund.complete", "refund.pay",
    "finance.view", "finance.manage",
    "reports.view",
    "customer.view",
    "ticket.view",
    "audit.view",
    "coupon.view", "expense.view", "expense.manage",
    "supplier.view", "supplier.manage",
    "directive.view",
    "warehouse.view", "branch.view", "department.view", "employee.view",
    "cod.view", "cod.settle",
    "work.escalate",
  ],
  // CUSTOMER_SUPPORT_AGENT - support tickets + refund requests
  "customer-support-agent": [
    "product.view",
    "order.view", "order.process",
    "inventory.view",
    "shipment.view",
    "payment.view",
    "refund.request",
    "return.view", "return.manage",
    "warranty.view",
    "customer.view", "customer.manage",
    "ticket.view", "ticket.assign", "ticket.close",
    "reports.view",
    "work.escalate",
    "qa.answer", "qa.moderate",
  ],
  // DELIVERY_COORDINATOR - deliveries + COD collection handoff
  "delivery-coordinator": [
    "warehouse.view",
    "inventory.view",
    "order.view", "order.process",
    "shipment.assign", "shipment.manage", "shipment.track", "shipment.view",
    "payment.view",
    "cod.view", "cod.settle",
    "return.view", "warranty.view",
    "customer.view",
    "ticket.view",
    "expense.view",
    "reports.view",
    "work.escalate",
  ],
};

// Cache for role -> permissions mapping (matrix only)
const rolePermissionCache = new Map();

export const getPermissionsForGranularRole = async (granularRole) => {
  const roleDoc = await GranularRole.findOne({ code: granularRole, isActive: true }).populate("permissions", "name");
  if (!roleDoc) return new Set();
  return new Set(roleDoc.permissions.map((p) => p.name));
};

/**
 * Middleware: requires the employee to have the specified permission(s).
 * Checks against the authoritative registry in MATRIX_ROLE_PERMISSION_MAP.
 * No blanket permission bypass — every role (including SUPER_ADMIN/"admin"
 * and BUSINESS_OWNER/"business-owner") must hold the permission explicitly
 * in the map. SUPER_ADMIN already holds every code in the registry.
 * Granular roles (GranularRole/Permission) are NOT merged here; they are a
 * separate, opt-in extension checked by services that opt in.
 */
export const requirePermission = (permissions, mode = "any") => {
  const required = Array.isArray(permissions) ? permissions : [permissions];

  return (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.isBlocked) return next(new AppError("Account is blocked", 403));

    const userPermissions = new Set();
    // SUPER_ADMIN (stored role "admin" or "SUPER_ADMIN") is explicitly authorized for all permissions.
    const allRoles = user.allRoles().map((r) => normalizeRole(r)).filter(Boolean);
    const hasCompanySettingsRole = allRoles.some((role) => ["admin", "business-owner"].includes(role));
    const primaryRole = normalizeRole(user.role);
    if (
      required.some((permission) => permission === "settings.view" || permission === "settings.manage") &&
      !hasCompanySettingsRole
    ) {
      return next(new AppError("Only Super Admin or Business Owner may access company settings", 403));
    }
    if (allRoles.includes("admin") || allRoles.includes("super-admin")) {
      MATRIX_PERMISSION_CODES.forEach((p) => userPermissions.add(p));
    } else {
      for (const roleName of allRoles) {
        const matrix = MATRIX_ROLE_PERMISSION_MAP[roleName] || [];
        matrix.forEach((p) => userPermissions.add(p));
      }
    }

    const overrides = user.permissionOverrides || {};
    for (const permission of overrides.allow || []) userPermissions.add(permission);
    for (const permission of overrides.deny || []) userPermissions.delete(permission);
    if (!hasCompanySettingsRole) {
      userPermissions.delete("settings.view");
      userPermissions.delete("settings.manage");
    }
    if (["product-manager", "procurement-manager", "warehouse-manager", "operations-manager"].includes(primaryRole)) {
      userPermissions.delete("finance.view");
    }

    const hasAny = required.some((p) => userPermissions.has(p));
    const hasAll = required.every((p) => userPermissions.has(p));

    const authorized = mode === "all" ? hasAll : hasAny;
    if (!authorized) {
      return next(new AppError(`Insufficient permissions. Required: ${required.join(", ")}`, 403));
    }
    req.userPermissions = userPermissions;
    return next();
  };
};

/**
 * Middleware: requires the employee to have at least one of the specified roles.
 * Supports both system roles and granular role codes.
 */
export const requireAnyRole = (...roleCodes) => {
  return (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.isBlocked) return next(new AppError("Account is blocked", 403));

    const userRoles = user.allRoles().map((role) => normalizeRole(role)).filter(Boolean);
    const hasRole = roleCodes.some((rc) => userRoles.includes(normalizeRole(rc)));
    if (!hasRole) {
      return next(new AppError(`Requires one of roles: ${roleCodes.join(", ")}`, 403));
    }
    return next();
  };
};

/**
 * Middleware: company-scoped access. Ensures the employee can only access
 * resources within their assigned company/branch/department.
 */
export const requireCompanyScope = () => {
  return (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.hasRole("admin")) return next();
    const companyId = req.params.companyId || req.body.company || req.query.company;
    if (!companyId) return next();
    if (user.company && String(user.company) === String(companyId)) return next();
    return next(new AppError("Not authorized for this company", 403));
  };
};

/**
 * Phase 2: Branch scope middleware.
 * Ensures the employee can only access resources within their assigned branch.
 * Admin bypasses. Warehouse-scoped staff are allowed if the
 * warehouse belongs to their assigned branch.
 */
export const requireBranchScope = () => {
  return async (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.hasRole("admin")) return next();
    const branchId = req.params.branchId || req.body.branch || req.query.branch || req.params.branch;
    if (!branchId) return next();
    if (user.branch && String(user.branch) === String(branchId)) return next();
    // Allow if user has an active assignment to a warehouse in this branch
    try {
      const warehouse = await Warehouse.findById(branchId).lean();
      if (warehouse && warehouse.branch && String(warehouse.branch) === String(user.branch)) return next();
    } catch { /* ignore */ }
    return next(new AppError("Not authorized for this branch", 403));
  };
};

/**
 * Phase 2: Warehouse scope middleware.
 * Ensures the employee can only access their assigned warehouse(s).
 * Admin bypasses. Uses assertWarehouseAccess (EmployeeAssignment source of truth).
 */
export const requireWarehouseScope = () => {
  return async (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.hasRole("admin")) return next();
    const warehouseId = req.params.warehouseId || req.body.warehouse || req.query.warehouse || req.params.warehouse;
    if (!warehouseId) return next();
    try {
      await assertWarehouseAccess(user, warehouseId);
      return next();
    } catch (err) {
      return next(err);
    }
  };
};

/**
 * Phase 2: Region scope middleware.
 * Ensures the employee can only access their assigned region (division/district/upazila/warehouse).
 * Admin bypasses. Uses assertRegionalScope (EmployeeAssignment source of truth).
 */
export const requireRegionScope = () => {
  return async (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (user.hasRole("admin")) return next();
    const getId = (...keys) => {
      for (const key of keys) {
        const value = req.params[key] || req.body[key] || req.query[key];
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
    try {
      await assertRegionalScope(user, requested);
      return next();
    } catch (err) {
      return next(err);
    }
  };
};

/**
 * Phase 2: Employee status middleware.
 * Rejects suspended/deactivated/blocked employees from protected staff routes.
 */
export const requireEmployeeStatus = () => {
  return (req, res, next) => {
    const user = req.user;
    if (!user) return next(new AppError("Authentication required", 401));
    if (!user.isEmployee()) return next(); // customers handled by isCustomer
    if (!user.canLogin()) {
      return next(new AppError(`Account is ${user.status || "blocked"}. Contact your administrator.`, 403));
    }
    return next();
  };
};

export default {
  MATRIX_PERMISSION_CODES,
  MATRIX_ROLE_PERMISSION_MAP,
  requirePermission,
  requireAnyRole,
  requireCompanyScope,
  requireBranchScope,
  requireWarehouseScope,
  requireRegionScope,
  requireEmployeeStatus,
};
