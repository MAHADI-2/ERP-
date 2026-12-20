import User from "../model/User.js";
import AppError from "./AppError.js";
import { normalizeRole } from "./employeeRoles.js";

const TEAM_BY_ROLE = {
  "admin": "Executive",
  "business-owner": "Executive",
  "branch-manager": "Branch Leadership",
  "operations-manager": "Operations",
  "warehouse-manager": "Warehouse",
  "warehouse-operator": "Warehouse",
  "procurement-manager": "Procurement",
  "accountant": "Finance",
  "customer-support-agent": "Customer Support",
  "marketing-manager": "Marketing",
  "sales-representative": "Sales",
  "delivery-coordinator": "Delivery",
  "product-manager": "Product",
};

const REPORTS_TO_ROLES = {
  "business-owner": ["admin"],
  "branch-manager": ["business-owner"],
  "operations-manager": ["branch-manager"],
  "warehouse-manager": ["branch-manager"],
  "procurement-manager": ["branch-manager", "operations-manager"],
  "accountant": ["branch-manager", "business-owner"],
  "customer-support-agent": ["branch-manager", "operations-manager"],
  "marketing-manager": ["branch-manager", "business-owner"],
  "sales-representative": ["branch-manager"],
  "delivery-coordinator": ["branch-manager", "operations-manager"],
  "warehouse-operator": ["warehouse-manager"],
  "product-manager": ["branch-manager", "business-owner"],
};

const idOf = (value) => String(value?._id || value || "");

export const defaultTeamForRole = (role) => TEAM_BY_ROLE[normalizeRole(role)] || "General";
export const allowedManagerRolesFor = (role) => REPORTS_TO_ROLES[normalizeRole(role)] || [];

export const assertEmployeeManager = async ({
  reportsTo,
  employeeRole,
  company,
  branch,
  employeeId,
  session,
}) => {
  if (!reportsTo) return null;
  const managerId = idOf(reportsTo);
  if (!managerId || (employeeId && managerId === idOf(employeeId))) {
    throw new AppError("An employee cannot report to themselves", 400);
  }
  let query = User.findById(managerId).select("role roles company branch reportsTo status isBlocked");
  if (session) query = query.session(session);
  const manager = await query;
  if (!manager || !manager.isEmployee() || manager.status !== "active" || manager.isBlocked) {
    throw new AppError("The selected manager must be an active employee", 400);
  }
  const managerRoles = typeof manager.allRoles === "function" ? manager.allRoles() : [normalizeRole(manager.role)];
  if (!allowedManagerRolesFor(employeeRole).some((role) => managerRoles.includes(role))) {
    throw new AppError("The selected manager role cannot manage this employee role", 400);
  }
  const isGlobalManager = managerRoles.some((role) => ["admin", "business-owner"].includes(role));
  const isBranchManager = managerRoles.includes("branch-manager");
  if (isBranchManager && (!company || !branch || !manager.company || !manager.branch)) {
    throw new AppError("Branch Manager and employee must have matching company and branch assignments", 400);
  }
  if (company && manager.company && idOf(manager.company) !== idOf(company)) {
    throw new AppError("Manager and employee must belong to the same company", 400);
  }
  if (company && !manager.company && !isGlobalManager) {
    throw new AppError("Manager and employee must belong to the same company", 400);
  }
  if (branch && manager.branch && idOf(manager.branch) !== idOf(branch)) {
    throw new AppError("Manager and employee must belong to the same branch", 400);
  }
  if (branch && !manager.branch && !isGlobalManager) {
    throw new AppError("Manager and employee must belong to the same branch", 400);
  }
  let parentId = idOf(manager.reportsTo);
  const visited = new Set([managerId]);
  while (parentId && !visited.has(parentId)) {
    if (employeeId && parentId === idOf(employeeId)) {
      throw new AppError("Reporting relationship would create a cycle", 400);
    }
    visited.add(parentId);
    let parentQuery = User.findById(parentId).select("reportsTo");
    if (session) parentQuery = parentQuery.session(session);
    const parent = await parentQuery;
    parentId = idOf(parent?.reportsTo);
  }
  return manager;
};

export const getManagedEmployeeIds = async (manager, { includeSelf = false } = {}) => {
  if (!manager?._id) return [];
  const role = normalizeRole(manager.role);
  if (["admin", "business-owner"].includes(role)) {
    const globalFilter = {
      role: { $nin: ["user"] },
      ...(manager.company ? { company: manager.company } : {}),
    };
    const ids = await User.find(globalFilter).distinct("_id");
    return includeSelf ? [...ids, manager._id] : ids;
  }
  const baseFilter = {
    role: { $nin: ["user"] },
    ...(manager.company ? { company: manager.company } : {}),
    ...(manager.branch ? { branch: manager.branch } : {}),
  };
  const candidates = await User.find(baseFilter).select("_id reportsTo").lean();
  const childrenByManager = new Map();
  for (const candidate of candidates) {
    const key = idOf(candidate.reportsTo);
    if (!key) continue;
    const children = childrenByManager.get(key) || [];
    children.push(idOf(candidate._id));
    childrenByManager.set(key, children);
  }
  const result = [];
  const visited = new Set([idOf(manager._id)]);
  const queue = [...(childrenByManager.get(idOf(manager._id)) || [])];
  while (queue.length) {
    const employeeId = queue.shift();
    if (visited.has(employeeId)) continue;
    visited.add(employeeId);
    result.push(employeeId);
    queue.push(...(childrenByManager.get(employeeId) || []));
  }
  if (includeSelf) result.push(manager._id);
  return result;
};

export const assertManagedEmployee = async (manager, employeeId) => {
  const managedIds = await getManagedEmployeeIds(manager);
  const employee = await User.findOne({
    $and: [
      { _id: employeeId },
      { _id: { $in: managedIds } },
    ],
  });
  if (!employee) throw new AppError("Employee is outside your reporting team", 403);
  return employee;
};
