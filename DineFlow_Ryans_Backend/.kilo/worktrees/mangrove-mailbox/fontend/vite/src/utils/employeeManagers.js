const MANAGER_ROLES_BY_EMPLOYEE_ROLE = {
  "branch-manager": ["admin", "business-owner"],
  "operations-manager": ["branch-manager"],
  "product-manager": ["branch-manager", "business-owner"],
  "procurement-manager": ["branch-manager", "operations-manager"],
  accountant: ["branch-manager", "business-owner"],
  "marketing-manager": ["branch-manager", "business-owner"],
  "sales-representative": ["branch-manager", "operations-manager"],
  "warehouse-manager": ["branch-manager", "operations-manager"],
  "delivery-coordinator": ["branch-manager", "operations-manager"],
  "customer-support-agent": ["branch-manager", "operations-manager"],
  "warehouse-operator": ["warehouse-manager"],
};

const idOf = (value) => String(value?._id || value?.id || value || "");
const normalizeRole = (role) => {
  const normalized = String(role || "").trim().toLowerCase().replace(/_/g, "-");
  return normalized === "super-admin" ? "admin" : normalized;
};

export const getEmployeeManagerOptions = ({
  employees = [],
  currentEmployee = null,
  employeeId = "",
  employeeRole,
  company,
  branch,
}) => {
  const allowedRoles = MANAGER_ROLES_BY_EMPLOYEE_ROLE[normalizeRole(employeeRole)] || [];
  const candidates = [...(currentEmployee ? [currentEmployee] : []), ...employees];
  return candidates
    .filter((candidate, index, list) => list.findIndex((item) => idOf(item._id) === idOf(candidate._id)) === index)
    .filter((candidate) => idOf(candidate._id) !== idOf(employeeId))
    .filter((candidate) => candidate.status === "active" && !candidate.isBlocked)
    .filter((candidate) => [candidate.role, ...(candidate.roles || [])]
      .some((role) => allowedRoles.includes(normalizeRole(role))))
    .filter((candidate) => {
      const candidateRoles = [candidate.role, ...(candidate.roles || [])].map(normalizeRole);
      const globalManager = candidateRoles.some((role) => ["admin", "business-owner"].includes(role));
      const branchManager = candidateRoles.includes("branch-manager");
      const candidateCompany = idOf(candidate.company);
      const candidateBranch = idOf(candidate.branch);
      if (branchManager &&
        (!company || !branch || !candidateCompany || !candidateBranch ||
          candidateCompany !== idOf(company) || candidateBranch !== idOf(branch))) {
        return false;
      }
      return (!company || !candidateCompany || candidateCompany === idOf(company)) &&
        (!branch || !candidateBranch || candidateBranch === idOf(branch)) &&
        (!company || candidateCompany || globalManager) &&
        (!branch || candidateBranch || globalManager);
    });
};
