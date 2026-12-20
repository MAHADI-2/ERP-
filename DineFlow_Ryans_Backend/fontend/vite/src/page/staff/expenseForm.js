const normalizeRole = (role) => String(role || "").toLowerCase().replace(/_/g, "-");
const OWNER_ROLES = new Set(["business-owner", "admin", "super-admin"]);

export const isExpenseOwnerOrSuperAdmin = (role) => OWNER_ROLES.has(normalizeRole(role));

export const buildExpenseListParams = (role) => {
  const params = new URLSearchParams();
  if (isExpenseOwnerOrSuperAdmin(role)) params.set("limit", "200");
  return params;
};

export const canCreateExpense = (role, permissions) =>
  Array.isArray(permissions)
  && permissions.includes("expense.manage")
  && !isExpenseOwnerOrSuperAdmin(role);

export const getEmployeeBranchId = (employee) => {
  const branch = employee?.branch;
  return typeof branch === "object" ? branch?._id || branch?.id || "" : branch || "";
};

export const buildExpensePayload = (form, branchId) => ({
  category: (form.category || "").trim(),
  ...(form.categoryId ? { categoryId: form.categoryId } : {}),
  amount: Number(form.amount),
  date: form.date,
  description: form.description.trim(),
  reference: form.reference.trim(),
  ...(branchId ? { branch: branchId } : {}),
});
