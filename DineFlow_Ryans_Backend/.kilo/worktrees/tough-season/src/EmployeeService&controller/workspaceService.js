import User from "../model/User.js";
import PurchaseApprovalDelegate from "../model/PurchaseApprovalDelegate.js";
import AppError from "../utils/AppError.js";
import { normalizeRole, isStaffRole, OFFICIAL_EMPLOYEE_ROLES } from "../utils/employeeRoles.js";
import { getActiveEmployeeAssignments } from "../utils/employeeRegionAccess.js";

// Default workspace menu per primary role. Each item lists the permission(s)
// required to see it. The frontend renders navigation ONLY from
// GET /api/v1/me/workspace, so hiding a menu item here is consistent with
// backend authorization (permission + scope enforced in services).
const MENU_BY_ROLE = {
  admin: [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Work & Team Overview", route: "/staff/work-overview", icon: "Users", permissions: ["reports.view"] },
    { label: "Company", route: "/staff/companies", icon: "Building", permissions: ["company.view"] },
    { label: "Branches", route: "/staff/branches", icon: "Building2", permissions: ["employee.manage"] },
    { label: "Warehouses", route: "/staff/warehouses", icon: "Warehouse", permissions: ["employee.manage"] },
    { label: "Departments", route: "/staff/departments", icon: "List", permissions: ["employee.manage"] },
    { label: "Employees", route: "/staff/employees", icon: "Users", permissions: ["employee.manage"] },
    { label: "Roles & Permissions", route: "/staff/roles-permissions", icon: "Shield", permissions: ["employee.manage"] },
    { label: "System Settings", route: "/staff/settings", icon: "Settings", permissions: ["settings.view"] },
    { label: "Products", route: "/staff/products", icon: "Cube", permissions: ["product.view"] },
    { label: "Barcode Labels", route: "/staff/barcodes", icon: "Barcode", permissions: ["inventory.view"] },
    { label: "Categories & Brands", route: "/staff/categories-brands", icon: "Tag", permissions: ["product.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Purchase", route: "/staff/purchase", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Purchase Requests", route: "/staff/purchase-requests", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Purchase Orders", route: "/staff/purchase-orders", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "POS Register", route: "/staff/pos", icon: "Banknote", permissions: ["order.process"] },
    { label: "Commercial Documents", route: "/staff/commercial-documents", icon: "Receipt", permissions: ["order.view"] },
    { label: "Serialized Items", route: "/staff/serialized-items", icon: "Scan", permissions: ["inventory.view"] },
    { label: "Shipments", route: "/staff/shipments", icon: "Truck", permissions: ["shipment.view"] },
    { label: "Finance", route: "/staff/finance", icon: "CreditCard", permissions: ["finance.view"], group: "Finance" },
    { label: "Refunds", route: "/staff/refunds", icon: "RotateCcw", permissions: ["refund.view"] },
    { label: "COD Settlements", route: "/staff/cod-settlements", icon: "Banknote", permissions: ["cod.view"] },
    { label: "Returns", route: "/staff/returns", icon: "Mail", permissions: ["return.view"] },
    { label: "Warranty Claims", route: "/staff/warranty-claims", icon: "Scan", permissions: ["warranty.view"] },
    { label: "Suppliers", route: "/staff/suppliers", icon: "User", permissions: ["supplier.view"] },
    { label: "Expenses", route: "/staff/expenses", icon: "Receipt", permissions: ["expense.view"] },
    { label: "Payroll", route: "/staff/payroll", icon: "CreditCard", permissions: ["finance.manage"], group: "HR" },
    { label: "Coupons", route: "/staff/coupons", icon: "Ticket", permissions: ["coupon.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "Support Tickets", route: "/staff/support-tickets", icon: "Headphones", permissions: ["ticket.view"] },
    { label: "Marketing", route: "/staff/marketing", icon: "Megaphone", permissions: ["marketing.view"] },
    { label: "Directives", route: "/staff/directives", icon: "FileText", permissions: ["directive.view"] },
    { label: "Audit Log", route: "/staff/audit-log", icon: "Activity", permissions: ["audit.view"] },
    { label: "Analytics Dashboard", route: "/staff/analytics-dashboard", icon: "BarChart", permissions: ["reports.view"], group: "Analytics" },
    { label: "ERP Network Dashboard", route: "/staff/erp-network-dashboard", icon: "Share2", permissions: ["reports.view"], group: "Analytics" },
  ],
  "business-owner": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Work & Team Overview", route: "/staff/work-overview", icon: "Users", permissions: ["reports.view"] },
    { label: "My Team", route: "/staff/team", icon: "Users", permissions: ["team.view"] },
    { label: "Companies", route: "/staff/companies", icon: "Building", permissions: ["company.view"] },
    { label: "Branches", route: "/staff/branches", icon: "Building2", permissions: ["branch.view"] },
    { label: "Warehouses", route: "/staff/warehouses", icon: "Warehouse", permissions: ["warehouse.view"] },
    { label: "Products", route: "/staff/products", icon: "Cube", permissions: ["product.view"] },
    { label: "Barcode Labels", route: "/staff/barcodes", icon: "Barcode", permissions: ["inventory.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Purchase", route: "/staff/purchase", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Purchase Orders", route: "/staff/purchase-orders", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "Finance", route: "/staff/finance", icon: "CreditCard", permissions: ["finance.view"], group: "Finance" },
    { label: "Payroll", route: "/staff/payroll", icon: "CreditCard", permissions: ["finance.view"], group: "HR" },
    { label: "Refunds", route: "/staff/refunds", icon: "RotateCcw", permissions: ["refund.view"] },
    { label: "COD Settlements", route: "/staff/cod-settlements", icon: "Banknote", permissions: ["cod.view"] },
    { label: "Returns", route: "/staff/returns", icon: "Mail", permissions: ["return.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "Support Tickets", route: "/staff/support-tickets", icon: "Headphones", permissions: ["ticket.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
    { label: "Audit Log", route: "/staff/audit-log", icon: "Activity", permissions: ["audit.view"] },
    { label: "Analytics Dashboard", route: "/staff/analytics-dashboard", icon: "BarChart", permissions: ["reports.view"], group: "Analytics" },
    { label: "ERP Network Dashboard", route: "/staff/erp-network-dashboard", icon: "Share2", permissions: ["reports.view"], group: "Analytics" },
  ],
  "branch-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Purchase Requests", route: "/staff/purchase-requests", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Purchase Orders", route: "/staff/purchase-orders", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Employees", route: "/staff/employees", icon: "Users", permissions: ["employee.view"] },
    { label: "My Team", route: "/staff/team", icon: "Users", permissions: ["team.view"] },
    { label: "Expenses", route: "/staff/expenses", icon: "Receipt", permissions: ["expense.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "Customer Follow-up", route: "/staff/customer-follow-up", icon: "ClipboardList", permissions: ["customer.view"] },
    { label: "Directives", route: "/staff/directives", icon: "FileText", permissions: ["directive.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
    { label: "Analytics Dashboard", route: "/staff/analytics-dashboard", icon: "BarChart", permissions: ["reports.view"], group: "Analytics" },
    { label: "ERP Network Dashboard", route: "/staff/erp-network-dashboard", icon: "Share2", permissions: ["reports.view"], group: "Analytics" },
  ],
  "operations-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "My Team", route: "/staff/team", icon: "Users", permissions: ["team.view"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Purchase Orders", route: "/staff/purchase-orders", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Dispatch Assignment", route: "/staff/dispatch-assignments", icon: "Truck", permissions: ["work.assign"] },
    { label: "COD Settlements", route: "/staff/cod-settlements", icon: "Banknote", permissions: ["cod.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "Customer Follow-up", route: "/staff/customer-follow-up", icon: "ClipboardList", permissions: ["customer.view"] },
    { label: "Support Tickets", route: "/staff/support-tickets", icon: "Headphones", permissions: ["ticket.view"] },
    { label: "Directives", route: "/staff/directives", icon: "FileText", permissions: ["directive.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
    { label: "Analytics Dashboard", route: "/staff/analytics-dashboard", icon: "BarChart", permissions: ["reports.view"], group: "Analytics" },
    { label: "ERP Network Dashboard", route: "/staff/erp-network-dashboard", icon: "Share2", permissions: ["reports.view"], group: "Analytics" },
  ],
  "product-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Products", route: "/staff/products", icon: "Cube", permissions: ["product.view"] },
    { label: "Barcode Labels", route: "/staff/barcodes", icon: "Barcode", permissions: ["inventory.view"] },
    { label: "Categories & Brands", route: "/staff/categories-brands", icon: "Tag", permissions: ["product.view"] },
    { label: "Purchase Requests", route: "/staff/purchase-requests", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
  ],
  "procurement-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Suppliers", route: "/staff/suppliers", icon: "User", permissions: ["supplier.view"] },
    { label: "Purchase Requests", route: "/staff/purchase-requests", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Purchase Orders", route: "/staff/purchase-orders", icon: "ShoppingCart", permissions: ["purchase.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
  ],
  "warehouse-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "My Team", route: "/staff/team", icon: "Users", permissions: ["team.view"] },
    { label: "GRNs / Receiving", route: "/staff/grns", icon: "Package", permissions: ["inventory.receive"] },
    { label: "Barcode Labels", route: "/staff/barcodes", icon: "Barcode", permissions: ["inventory.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
    { label: "Shipments", route: "/staff/shipments", icon: "Truck", permissions: ["shipment.assign"] },
    { label: "Stock Transfers", route: "/staff/stock-transfers", icon: "GitBranch", permissions: ["stock.transfer.view"] },
    { label: "Stock Adjustments", route: "/staff/stock-adjustments", icon: "Sliders", permissions: ["stock.adjustment.view"] },
    { label: "Return Inspection", route: "/staff/returns", icon: "Mail", permissions: ["return.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
  ],
  "warehouse-operator": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Pick List", route: "/staff/pick-list", icon: "ClipboardList", permissions: ["order.view"] },
    { label: "Pack", route: "/staff/pack", icon: "Box", permissions: ["order.view"] },
    { label: "Barcode Labels", route: "/staff/barcodes", icon: "Barcode", permissions: ["inventory.view"] },
    { label: "GRNs / Receiving", route: "/staff/grns", icon: "Package", permissions: ["inventory.receive"] },
    { label: "Ready for Dispatch", route: "/staff/dispatch", icon: "Truck", permissions: ["order.view"] },
    { label: "Inventory", route: "/staff/inventory", icon: "Package", permissions: ["inventory.view"] },
  ],
  "sales-representative": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "My Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "POS Register", route: "/staff/pos", icon: "Banknote", permissions: ["order.process"] },
    { label: "Commercial Documents", route: "/staff/commercial-documents", icon: "Receipt", permissions: ["order.view"] },
    { label: "Create Order", route: "/staff/orders/create", icon: "ShoppingBag", permissions: ["order.process"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "Visits & Follow-ups", route: "/staff/visits", icon: "MapPin", permissions: ["customer.view"] },
    { label: "Targets", route: "/staff/targets", icon: "Target", permissions: ["reports.view"] },
    { label: "Coupons", route: "/staff/coupons", icon: "Ticket", permissions: ["coupon.view"] },
  ],
  "marketing-manager": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Campaigns", route: "/staff/marketing", icon: "Megaphone", permissions: ["marketing.manage"] },
    { label: "Coupons", route: "/staff/coupons", icon: "Ticket", permissions: ["coupon.view"] },
    { label: "Products", route: "/staff/products", icon: "Cube", permissions: ["product.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.view"] },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
  ],
  accountant: [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Finance", route: "/staff/finance", icon: "CreditCard", permissions: ["finance.view"] },
    { label: "Payroll", route: "/staff/payroll", icon: "CreditCard", permissions: ["finance.view"], group: "HR" },
    { label: "Payment Verification", route: "/staff/payments", icon: "CreditCard", permissions: ["payment.verify"] },
    { label: "COD Settlements", route: "/staff/cod-settlements", icon: "Banknote", permissions: ["cod.settle"] },
    { label: "Refunds to Pay", route: "/staff/refunds", icon: "RotateCcw", permissions: ["refund.pay"] },
    { label: "Supplier Payables", route: "/staff/suppliers", icon: "User", permissions: ["supplier.view"] },
    { label: "Expenses", route: "/staff/expenses", icon: "Receipt", permissions: ["expense.manage"] },
    { label: "Chart of Accounts", route: "/staff/chart-of-accounts", icon: "List", permissions: ["finance.view"], group: "Finance" },
    { label: "Journal Entries", route: "/staff/journal-entries", icon: "Book", permissions: ["finance.manage"], group: "Finance" },
    { label: "Period Close", route: "/staff/period-close", icon: "Lock", permissions: ["finance.manage"], group: "Finance" },
    { label: "Reports", route: "/staff/reports", icon: "BarChart", permissions: ["reports.view"] },
    { label: "Audit Log", route: "/staff/audit-log", icon: "Activity", permissions: ["audit.view"] },
    { label: "Analytics Dashboard", route: "/staff/analytics-dashboard", icon: "BarChart", permissions: ["reports.view"], group: "Analytics" },
    { label: "ERP Network Dashboard", route: "/staff/erp-network-dashboard", icon: "Share2", permissions: ["reports.view"], group: "Analytics" },
  ],
  "customer-support-agent": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Support Tickets", route: "/staff/support-tickets", icon: "Headphones", permissions: ["ticket.view"] },
    { label: "Orders", route: "/staff/orders", icon: "ShoppingBag", permissions: ["order.view"] },
    { label: "Returns", route: "/staff/returns", icon: "Mail", permissions: ["return.manage"] },
    { label: "Refunds", route: "/staff/refunds", icon: "RotateCcw", permissions: ["refund.view"] },
    { label: "Warranty Claims", route: "/staff/warranty-claims", icon: "Scan", permissions: ["warranty.view"] },
    { label: "Customers", route: "/staff/customers", icon: "UserCircle", permissions: ["customer.manage"] },
  ],
  "delivery-coordinator": [
    { label: "Dashboard", route: "/staff/dashboard", icon: "LayoutDashboard", permissions: ["reports.view"] },
    { label: "Dispatch Queue", route: "/staff/dispatch", icon: "Truck", permissions: ["shipment.manage"] },
    { label: "Courier Providers", route: "/staff/couriers", icon: "Mail", permissions: ["shipment.view"] },
    { label: "COD Collection", route: "/staff/cod-settlements", icon: "Banknote", permissions: ["cod.settle"] },
    { label: "Shipments", route: "/staff/shipments", icon: "Truck", permissions: ["shipment.view"] },
    { label: "Returns", route: "/staff/returns", icon: "Mail", permissions: ["return.view"] },
    { label: "Delivery Follow-up", route: "/staff/delivery-follow-up", icon: "Phone", permissions: ["shipment.view"] },
  ],
};

const HOME_ROUTE_BY_ROLE = {
  admin: "/staff/dashboard",
  "business-owner": "/staff/dashboard",
  "branch-manager": "/staff/dashboard",
  "operations-manager": "/staff/dashboard",
  "product-manager": "/staff/dashboard",
  "procurement-manager": "/staff/dashboard",
  "warehouse-manager": "/staff/dashboard",
  "warehouse-operator": "/staff/dashboard",
  "sales-representative": "/staff/dashboard",
  "marketing-manager": "/staff/dashboard",
  accountant: "/staff/dashboard",
  "customer-support-agent": "/staff/dashboard",
  "delivery-coordinator": "/staff/dashboard",
};

// Filter menu items the user is permitted to see (any of the listed permissions).
const filterMenu = (menu, userPermissions) => {
  return menu.filter((item) => {
    if (!item.permissions || item.permissions.length === 0) return true;
    return item.permissions.some((p) => userPermissions.has(p));
  });
};

// In-memory cache for workspace payloads keyed by user id. Role/permission
// grants are derived from the stored role (stable within a session), so caching
// makes repeat GET /api/v1/me/workspace calls O(1). Capped to avoid unbounded
// growth; a role change misses the cache until the document is re-fetched.
const workspaceCache = new Map();
const WORKSPACE_CACHE_LIMIT = 500;

const buildWorkspace = async (user) => {
  const roles = user.allRoles().map((r) => normalizeRole(r)).filter(Boolean);
  const primaryRole = normalizeRole(user.role) || user.role;

  // Build permission set from primary role + multi-roles.
  // The ROLE_PERMISSION_MAP lives in the middleware; duplicate the mapping here
  // so the workspace service is self-contained. Imported lazily to avoid a
  // circular dependency (middleware imports User model).
  const { MATRIX_ROLE_PERMISSION_MAP: ROLE_PERMISSION_MAP } = await import("../midleware/Authorization/permissionMiddleware.js");
  const userPermissions = new Set();
  for (const role of roles) {
    const perms = ROLE_PERMISSION_MAP[role] || [];
    perms.forEach((p) => userPermissions.add(p));
  }
  // Super Admin always has every permission.
  if (roles.includes("admin")) {
    ROLE_PERMISSION_MAP.admin.forEach((p) => userPermissions.add(p));
  }

  for (const permission of user.permissionOverrides?.allow || []) userPermissions.add(permission);
  for (const permission of user.permissionOverrides?.deny || []) userPermissions.delete(permission);
  if (!roles.some((role) => ["admin", "business-owner"].includes(role))) {
    userPermissions.delete("settings.view");
    userPermissions.delete("settings.manage");
  }
  if (["product-manager", "procurement-manager", "warehouse-manager", "operations-manager"].includes(primaryRole)) {
    userPermissions.delete("finance.view");
  }

  const menu = filterMenu(MENU_BY_ROLE[primaryRole] || [], userPermissions);
  const addWorkspaceItem = (item) => {
    if (!menu.some((existing) => existing.route === item.route)) menu.push(item);
  };
  addWorkspaceItem({ label: "My Work", route: "/staff/my-work", icon: "ClipboardList" });
  addWorkspaceItem({ label: "Attendance", route: "/staff/attendance", icon: "Clock3", group: "HR" });
  if (userPermissions.has("settings.view")) {
    addWorkspaceItem({ label: "System Settings", route: "/staff/settings", icon: "Settings" });
  }
  if (userPermissions.has("finance.view")) {
    addWorkspaceItem({ label: "Payroll", route: "/staff/payroll", icon: "CreditCard", group: "HR" });
    addWorkspaceItem({ label: "Chart of Accounts", route: "/staff/chart-of-accounts", icon: "List", group: "Finance" });
  }
  if (userPermissions.has("finance.manage")) {
    addWorkspaceItem({ label: "Journal Entries", route: "/staff/journal-entries", icon: "Book", group: "Finance" });
  }
  if (await PurchaseApprovalDelegate.exists({ delegates: user._id }) &&
      !menu.some((item) => item.route === "/staff/purchase-requests")) {
    menu.push({ label: "Purchase Requests", route: "/staff/purchase-requests", icon: "ShoppingCart" });
  }
  const homeRoute = HOME_ROUTE_BY_ROLE[primaryRole] || "/";
  let branch = user.branch || null;
  if (!branch && primaryRole === "branch-manager") {
    const assignments = await getActiveEmployeeAssignments(user);
    const assignedBranches = [...new Map(
      assignments.filter((assignment) => assignment.branch)
        .map((assignment) => [String(assignment.branch), assignment.branch])
    ).values()];
    if (assignedBranches.length === 1) branch = assignedBranches[0];
  }

  return {
    employee: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: primaryRole,
      roles,
      company: user.company,
      branch,
      department: user.department,
      avatar: user.avatar || "",
    },
    permissions: [...userPermissions].sort(),
    menu,
    homeRoute,
  };
};

export const getWorkspace = async (user) => {
  if (!user) throw new AppError("Authentication required", 401);
  if (user.isBlocked) throw new AppError("Account is blocked", 403);

  const userId = String(user._id);
  const cached = workspaceCache.get(userId);
  if (cached) return cached;

  const workspace = await buildWorkspace(user);
  if (workspaceCache.size >= WORKSPACE_CACHE_LIMIT) workspaceCache.clear();
  workspaceCache.set(userId, workspace);
  return workspace;
};

export const invalidateWorkspace = (userId) => {
  workspaceCache.delete(String(userId));
};

export const canAccessStaff = (user) => {
  if (!user) return false;
  if (user.isBlocked) return false;
  return isStaffRole(normalizeRole(user.role));
};
