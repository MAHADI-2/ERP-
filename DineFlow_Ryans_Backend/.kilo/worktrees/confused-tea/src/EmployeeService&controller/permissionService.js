import Permission from "../model/Permission.js";
import GranularRole from "../model/GranularRole.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { EMPLOYEE_ROLES, normalizeRole } from "../utils/employeeRoles.js";
import { auditLog } from "../utils/auditLogger.js";

// ============================================================
// PERMISSION SERVICE
// ============================================================

const DEFAULT_PERMISSIONS = [
  // Products
  { name: "product.create", displayName: "Create Products", resource: "product", action: "create", category: "products" },
  { name: "product.view", displayName: "View Products", resource: "product", action: "view", category: "products" },
  { name: "product.edit", displayName: "Edit Products", resource: "product", action: "edit", category: "products" },
  { name: "product.delete", displayName: "Delete Products", resource: "product", action: "delete", category: "products" },
  { name: "product.approve", displayName: "Approve Products", resource: "product", action: "approve", category: "products" },
  { name: "product.publish", displayName: "Publish Products", resource: "product", action: "publish", category: "products" },
  // Orders
  { name: "order.view", displayName: "View Orders", resource: "order", action: "view", category: "orders" },
  { name: "order.process", displayName: "Process Orders", resource: "order", action: "process", category: "orders" },
  { name: "order.cancel", displayName: "Cancel Orders", resource: "order", action: "cancel", category: "orders" },
  // Inventory
  { name: "inventory.receive", displayName: "Receive Inventory", resource: "inventory", action: "receive", category: "inventory" },
  { name: "inventory.adjust", displayName: "Adjust Inventory", resource: "inventory", action: "adjust", category: "inventory" },
  { name: "inventory.view", displayName: "View Inventory", resource: "inventory", action: "view", category: "inventory" },
  // Payments
  { name: "payment.verify", displayName: "Verify Payments", resource: "payment", action: "verify", category: "finance" },
  { name: "payment.view", displayName: "View Payments", resource: "payment", action: "view", category: "finance" },
  // Refunds
  { name: "refund.approve", displayName: "Approve Refunds", resource: "refund", action: "approve", category: "finance" },
  { name: "refund.process", displayName: "Process Refunds", resource: "refund", action: "process", category: "finance" },
  { name: "refund.view", displayName: "View Refunds", resource: "refund", action: "view", category: "finance" },
  // Finance
  { name: "finance.view", displayName: "View Finance Reports", resource: "finance", action: "view", category: "finance" },
  { name: "finance.manage", displayName: "Manage Finance", resource: "finance", action: "manage", category: "finance" },
  // Employees
  { name: "employee.manage", displayName: "Manage Employees", resource: "employee", action: "manage", category: "employees" },
  { name: "employee.view", displayName: "View Employees", resource: "employee", action: "view", category: "employees" },
  { name: "team.view", displayName: "View Team Work Monitor", resource: "team", action: "view", category: "team" },
  { name: "team.manage", displayName: "Manage Direct Reports", resource: "team", action: "manage", category: "team" },
  { name: "team.reassign", displayName: "Manage Team Work", resource: "team", action: "reassign", category: "team" },
  { name: "team.remind", displayName: "Send Team Reminders", resource: "team", action: "remind", category: "team" },
  { name: "work.assign", displayName: "Assign Work", resource: "work", action: "assign", category: "team" },
  { name: "work.reassign", displayName: "Reassign Work", resource: "work", action: "reassign", category: "team" },
  { name: "work.escalate", displayName: "Escalate Work", resource: "work", action: "escalate", category: "team" },
  // Reports
  { name: "reports.view", displayName: "View Reports", resource: "report", action: "view", category: "reports" },
  // Customers
  { name: "customer.view", displayName: "View Customers", resource: "customer", action: "view", category: "customers" },
  { name: "customer.manage", displayName: "Manage Customers", resource: "customer", action: "manage", category: "customers" },
  // Marketing
  { name: "marketing.manage", displayName: "Manage Marketing", resource: "marketing", action: "manage", category: "marketing" },
  { name: "marketing.view", displayName: "View Marketing", resource: "marketing", action: "view", category: "marketing" },
  // Regional
  { name: "region.view", displayName: "View Regional Data", resource: "region", action: "view", category: "regional" },
  { name: "region.manage", displayName: "Manage Regional Data", resource: "region", action: "manage", category: "regional" },
  // System
  { name: "system.configure", displayName: "Configure System", resource: "system", action: "configure", category: "system" },
  { name: "system.view", displayName: "View System Settings", resource: "system", action: "view", category: "system" },
  // Company / Branch / Warehouse / Department
  { name: "company.manage", displayName: "Manage Company", resource: "company", action: "manage", category: "company" },
  { name: "company.view", displayName: "View Company", resource: "company", action: "view", category: "company" },
  { name: "branch.manage", displayName: "Manage Branches", resource: "branch", action: "manage", category: "company" },
  { name: "branch.view", displayName: "View Branches", resource: "branch", action: "view", category: "company" },
  { name: "warehouse.manage", displayName: "Manage Warehouses", resource: "warehouse", action: "manage", category: "company" },
  { name: "warehouse.view", displayName: "View Warehouses", resource: "warehouse", action: "view", category: "company" },
  { name: "department.manage", displayName: "Manage Departments", resource: "department", action: "manage", category: "company" },
  { name: "department.view", displayName: "View Departments", resource: "department", action: "view", category: "company" },
  // Settings & Audit
  { name: "settings.manage", displayName: "Manage System Settings", resource: "settings", action: "manage", category: "system" },
  { name: "settings.view", displayName: "View System Settings", resource: "settings", action: "view", category: "system" },
  { name: "audit.view", displayName: "View Audit Log", resource: "audit", action: "view", category: "audit" },
  // Purchase
  { name: "purchase.manage", displayName: "Manage Purchasing", resource: "purchase", action: "manage", category: "purchasing" },
  { name: "purchase.view", displayName: "View Purchasing", resource: "purchase", action: "view", category: "purchasing" },
  { name: "purchase.create", displayName: "Create Purchase", resource: "purchase", action: "create", category: "purchasing" },
  { name: "purchase.approve", displayName: "Approve Purchase", resource: "purchase", action: "approve", category: "purchasing" },
  { name: "purchase.cancel", displayName: "Cancel Purchase", resource: "purchase", action: "cancel", category: "purchasing" },
  // Stock transfers & adjustments
  { name: "stock.transfer.manage", displayName: "Manage Stock Transfers", resource: "stock", action: "transfer.manage", category: "inventory" },
  { name: "stock.transfer.view", displayName: "View Stock Transfers", resource: "stock", action: "transfer.view", category: "inventory" },
  { name: "stock.adjustment.manage", displayName: "Manage Stock Adjustments", resource: "stock", action: "adjustment.manage", category: "inventory" },
  { name: "stock.adjustment.view", displayName: "View Stock Adjustments", resource: "stock", action: "adjustment.view", category: "inventory" },
  { name: "stock.adjustment.approve", displayName: "Approve Stock Adjustment", resource: "stock", action: "adjustment.approve", category: "inventory" },
  { name: "stock.adjustment.request", displayName: "Request Stock Adjustment", resource: "stock", action: "adjustment.request", category: "inventory" },
  // Shipments & COD
  { name: "shipment.manage", displayName: "Manage Shipments", resource: "shipment", action: "manage", category: "shipping" },
  { name: "shipment.view", displayName: "View Shipments", resource: "shipment", action: "view", category: "shipping" },
  { name: "cod.settle", displayName: "Settle COD", resource: "cod", action: "settle", category: "finance" },
  { name: "cod.view", displayName: "View COD", resource: "cod", action: "view", category: "finance" },
  // Refunds & Returns
  { name: "refund.manage", displayName: "Manage Refunds", resource: "refund", action: "manage", category: "finance" },
  { name: "refund.view", displayName: "View Refunds", resource: "refund", action: "view", category: "finance" },
  { name: "refund.approve", displayName: "Approve Refunds", resource: "refund", action: "approve", category: "finance" },
  { name: "refund.pay", displayName: "Pay Out Refunds", resource: "refund", action: "pay", category: "finance" },
  { name: "refund.request", displayName: "Request Refund", resource: "refund", action: "request", category: "finance" },
  { name: "return.manage", displayName: "Manage Returns", resource: "return", action: "manage", category: "returns" },
  { name: "return.view", displayName: "View Returns", resource: "return", action: "view", category: "returns" },
  { name: "return.approve", displayName: "Approve Returns", resource: "return", action: "approve", category: "returns" },
  { name: "return.inspect", displayName: "Inspect Returns", resource: "return", action: "inspect", category: "returns" },
  // Warranty
  { name: "warranty.manage", displayName: "Manage Warranty Claims", resource: "warranty", action: "manage", category: "warranty" },
  { name: "warranty.view", displayName: "View Warranty Claims", resource: "warranty", action: "view", category: "warranty" },
  { name: "warranty.review", displayName: "Review Warranty Claims", resource: "warranty", action: "review", category: "warranty" },
  // Customers, tickets, marketing, coupons, expenses, suppliers, directives
  { name: "customer.manage", displayName: "Manage Customers", resource: "customer", action: "manage", category: "customers" },
  { name: "customer.view", displayName: "View Customers", resource: "customer", action: "view", category: "customers" },
  { name: "ticket.manage", displayName: "Manage Support Tickets", resource: "ticket", action: "manage", category: "support" },
  { name: "ticket.view", displayName: "View Support Tickets", resource: "ticket", action: "view", category: "support" },
  { name: "marketing.manage", displayName: "Manage Marketing", resource: "marketing", action: "manage", category: "marketing" },
  { name: "marketing.view", displayName: "View Marketing", resource: "marketing", action: "view", category: "marketing" },
  { name: "coupon.manage", displayName: "Manage Coupons", resource: "coupon", action: "manage", category: "marketing" },
  { name: "coupon.view", displayName: "View Coupons", resource: "coupon", action: "view", category: "marketing" },
  { name: "expense.manage", displayName: "Manage Expenses", resource: "expense", action: "manage", category: "finance" },
  { name: "expense.view", displayName: "View Expenses", resource: "expense", action: "view", category: "finance" },
  { name: "supplier.manage", displayName: "Manage Suppliers", resource: "supplier", action: "manage", category: "purchasing" },
  { name: "supplier.view", displayName: "View Suppliers", resource: "supplier", action: "view", category: "purchasing" },
  { name: "directive.manage", displayName: "Manage Directives", resource: "directive", action: "manage", category: "directive" },
  { name: "directive.view", displayName: "View Directives", resource: "directive", action: "view", category: "directive" },
];

export const seedDefaultPermissions = async () => {
  for (const perm of DEFAULT_PERMISSIONS) {
    await Permission.findOneAndUpdate(
      { name: perm.name },
      { ...perm, isSystem: true, isActive: true },
      { upsert: true, returnDocument: "after" }
    );
  }
};

export const seedDefaultGranularRoles = async () => {
  const { MATRIX_ROLE_PERMISSION_MAP } = await import("../midleware/Authorization/permissionMiddleware.js");
  for (const [code, permissionNames] of Object.entries(MATRIX_ROLE_PERMISSION_MAP)) {
    const permissions = await Permission.find({ name: { $in: permissionNames }, isActive: true }).select("_id");
    await GranularRole.findOneAndUpdate(
      { code: code.toUpperCase(), company: { $exists: false } },
      {
        $set: {
          name: code.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
          code: code.toUpperCase(),
          description: `System role: ${code}`,
          isSystem: true,
          isActive: true,
          permissions: permissions.map((permission) => permission._id),
        },
        $unset: { company: 1 },
      },
      { upsert: true, returnDocument: "after" }
    );
  }
};

export const listPermissions = async (q = {}) => {
  const filter = {};
  if (q.category) filter.category = q.category;
  if (q.resource) filter.resource = q.resource;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { displayName: { $regex: q.search, $options: "i" } },
    ];
  }
  return Permission.find(filter).sort({ category: 1, name: 1 });
};

export const createPermission = async (body, actor, req = null) => {
  const existing = await Permission.findOne({ name: body.name });
  if (existing) throw new AppError("Permission with this name already exists", 409);
  const perm = await Permission.create(body);
  try { await auditLog({ user: actor, action: "permission.create", entity: "Permission", entityId: perm._id, changes: body, req }); } catch { /* ignore */ }
  return perm;
};

export const updatePermission = async (id, body, actor, req = null) => {
  const perm = await Permission.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!perm) throw new AppError("Permission not found", 404);
  if (perm.isSystem && body.name && body.name !== perm.name) {
    throw new AppError("Cannot rename system permission", 400);
  }
  try { await auditLog({ user: actor, action: "permission.update", entity: "Permission", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return perm;
};

export const deletePermission = async (id, actor, req = null) => {
  const perm = await Permission.findByIdAndDelete(id);
  if (!perm) throw new AppError("Permission not found", 404);
  if (perm.isSystem) throw new AppError("Cannot delete system permission", 400);
  try { await auditLog({ user: actor, action: "permission.delete", entity: "Permission", entityId: id, changes: { name: perm.name }, req }); } catch { /* ignore */ }
  return perm;
};

// ============================================================
// GRANULAR ROLE SERVICE
// ============================================================

export const listGranularRoles = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  else filter.company = { $exists: false }; // system roles
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { code: { $regex: q.search, $options: "i" } },
    ];
  }
  return GranularRole.find(filter).populate("permissions", "name displayName resource action category").sort({ name: 1 });
};

export const createGranularRole = async (body, actor, req = null) => {
  const { company, code, permissions } = body;
  const existing = await GranularRole.findOne({ company, code });
  if (existing) throw new AppError("Role with this code already exists", 409);
  // Validate permissions exist
  if (permissions && permissions.length) {
    const validPerms = await Permission.countDocuments({ _id: { $in: permissions } });
    if (validPerms !== permissions.length) throw new AppError("One or more permissions do not exist", 400);
  }
  const role = await GranularRole.create(body);
  try { await auditLog({ user: actor, action: "role.create", entity: "GranularRole", entityId: role._id, changes: body, req }); } catch { /* ignore */ }
  return role;
};

export const updateGranularRole = async (id, body, actor, req = null) => {
  const role = await GranularRole.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!role) throw new AppError("Role not found", 404);
  if (role.isSystem && body.code && body.code !== role.code) {
    throw new AppError("Cannot modify system role code", 400);
  }
  try { await auditLog({ user: actor, action: "role.update", entity: "GranularRole", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return role;
};

export const deleteGranularRole = async (id, actor, req = null) => {
  const role = await GranularRole.findByIdAndDelete(id);
  if (!role) throw new AppError("Role not found", 404);
  if (role.isSystem) throw new AppError("Cannot delete system role", 400);
  try { await auditLog({ user: actor, action: "role.delete", entity: "GranularRole", entityId: id, changes: { name: role.name }, req }); } catch { /* ignore */ }
  return role;
};

// ============================================================
// EMPLOYEE ROLE ASSIGNMENT SERVICE
// ============================================================

export const assignRolesToEmployee = async (employeeId, roleCodes, actor, req = null) => {
  const employee = await User.findById(employeeId);
  if (!employee) throw new AppError("Employee not found", 404);
  if (!employee.isEmployee()) throw new AppError("User is not an employee", 400);

  if (!Array.isArray(roleCodes)) throw new AppError("Role codes must be an array", 400);
  const resolvedRoles = roleCodes.map((code) => normalizeRole(code));
  if (resolvedRoles.some((role) => !role || !EMPLOYEE_ROLES.includes(role))) {
    throw new AppError("Only official employee roles can be assigned", 400);
  }
  if (resolvedRoles.includes("admin") && !actor?.hasRole?.("admin")) {
    throw new AppError("Only Super Admin can assign the Super Admin role", 403);
  }
  if (resolvedRoles.includes("business-owner") && !actor?.hasRole?.("business-owner")) {
    throw new AppError("Only a Business Owner can assign the Business Owner role", 403);
  }

  employee.roles = [...new Set([...(employee.roles || []), ...resolvedRoles])];
  await employee.save();
  try { await auditLog({ user: actor, action: "employee.assign-roles", entity: "User", entityId: employeeId, changes: { roles: employee.roles }, req }); } catch { /* ignore */ }
  return employee;
};

export const revokeRolesFromEmployee = async (employeeId, roleCodes, actor, req = null) => {
  const employee = await User.findById(employeeId);
  if (!employee) throw new AppError("Employee not found", 404);

  employee.roles = (employee.roles || []).filter((r) => !roleCodes.includes(r));
  await employee.save();
  try { await auditLog({ user: actor, action: "employee.revoke-roles", entity: "User", entityId: employeeId, changes: { roles: employee.roles }, req }); } catch { /* ignore */ }
  return employee;
};

export const getEmployeeRoles = async (employeeId) => {
  const employee = await User.findById(employeeId);
  if (!employee) throw new AppError("Employee not found", 404);
  return {
    employeeId: employee._id,
    primaryRole: employee.role,
    roles: employee.allRoles(),
  };
};

// Check if employee has a specific permission
export const employeeHasPermission = async (employeeId, permissionName) => {
  const employee = await User.findById(employeeId);
  if (!employee) return false;
  // Admin has all permissions
  if (employee.hasRole("admin")) return true;
  // Get all granular roles assigned to employee via roles array
  const employeeRoles = employee.allRoles();
  // Find granular roles that include this permission
  const rolesWithPerm = await GranularRole.find({
    code: { $in: employeeRoles.filter((r) => !EMPLOYEE_ROLES.includes(r) && r !== "user") },
    permissions: { $exists: true, $ne: [] },
    isActive: true,
  }).populate("permissions", "name");
  const permNames = new Set();
  rolesWithPerm.forEach((r) => {
    r.permissions.forEach((p) => permNames.add(p.name));
  });
  return permNames.has(permissionName);
};
