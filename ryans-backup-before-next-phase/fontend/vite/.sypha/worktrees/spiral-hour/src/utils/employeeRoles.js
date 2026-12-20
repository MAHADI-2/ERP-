// Canonical role normalization for the enterprise ERP.
//
// Single-company, multi-branch, multi-warehouse ERP. One company, NOT a
// multi-vendor marketplace.
//
// Stored role values are kebab-case strings (e.g. "business-owner",
// "warehouse-manager"). The codebase name "SUPER_ADMIN" is stored as "admin".
// Legacy role values ("manager", "sr", "marketing") may already exist in the
// database and MUST remain valid (backward compatibility); they are NOT renamed
// or deleted here.
//
// CUSTOMER is the existing customer role "user" and is never a staff role.

export const CUSTOMER_ROLE = "user";

// The 13 official employee roles (exact, per the approved role structure).
export const OFFICIAL_EMPLOYEE_ROLES = [
  "admin",
  "business-owner",
  "branch-manager",
  "operations-manager",
  "product-manager",
  "procurement-manager",
  "warehouse-manager",
  "warehouse-operator",
  "marketing-manager",
  "sales-representative",
  "customer-support-agent",
  "delivery-coordinator",
  "accountant",
];

// Legacy employee role values preserved for backward compatibility with
// existing database records. Do not remove without a data migration.
export const LEGACY_EMPLOYEE_ROLES = ["manager", "sr", "marketing"];

export const EMPLOYEE_ROLES = [...OFFICIAL_EMPLOYEE_ROLES, ...LEGACY_EMPLOYEE_ROLES];

export const ALL_ROLES = [...EMPLOYEE_ROLES, CUSTOMER_ROLE];

export const EMPLOYEE_ROLE_SET = new Set(EMPLOYEE_ROLES);
export const OFFICIAL_EMPLOYEE_ROLE_SET = new Set(OFFICIAL_EMPLOYEE_ROLES);
export const LEGACY_EMPLOYEE_ROLE_SET = new Set(LEGACY_EMPLOYEE_ROLES);
export const ALL_ROLE_SET = new Set(ALL_ROLES);

export const isEmployeeRole = (role) => EMPLOYEE_ROLE_SET.has(role);
export const isOfficialEmployeeRole = (role) => OFFICIAL_EMPLOYEE_ROLE_SET.has(role);
export const isLegacyEmployeeRole = (role) => LEGACY_EMPLOYEE_ROLE_SET.has(role);
export const isCustomerRole = (role) => role === CUSTOMER_ROLE;
export const isSuperAdminRole = (role) => role === "admin";
export const isBusinessOwnerRole = (role) => role === "business-owner";

// Returns true when the role is a staff/employee role (NOT a customer).
export const isStaffRole = (role) => isEmployeeRole(role);

// Normalize an arbitrary role value to a recognized value when possible;
// returns null when the value is not a known role.
export const normalizeRole = (role) => {
  if (typeof role !== "string") return null;
  const r = role.trim();
  if (ALL_ROLE_SET.has(r)) return r;
  // Accept case-insensitive / upper-case spellings of official roles for
  // tolerant input handling; stored values remain kebab-case.
  const lowered = r.toLowerCase();
  const officialByLower = new Map(OFFICIAL_EMPLOYEE_ROLES.map((x) => [x.toLowerCase(), x]));
  const legacyByLower = new Map(LEGACY_EMPLOYEE_ROLES.map((x) => [x.toLowerCase(), x]));
  if (officialByLower.has(lowered)) return officialByLower.get(lowered);
  if (legacyByLower.has(lowered)) return legacyByLower.get(lowered);
  // Tolerate "SUPER_ADMIN" (any case) stored in legacy DB records as the
  // canonical "admin" role (SUPER_ADMIN = system administrator).
  if (lowered === "super_admin") return "admin";
  return null;
};

export default {
  CUSTOMER_ROLE,
  OFFICIAL_EMPLOYEE_ROLES,
  LEGACY_EMPLOYEE_ROLES,
  EMPLOYEE_ROLES,
  ALL_ROLES,
  isEmployeeRole,
  isOfficialEmployeeRole,
  isLegacyEmployeeRole,
  isCustomerRole,
  isSuperAdminRole,
  isBusinessOwnerRole,
  isStaffRole,
  normalizeRole,
};
