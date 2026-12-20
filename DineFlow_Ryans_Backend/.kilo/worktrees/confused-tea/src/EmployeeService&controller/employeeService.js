import bcrypt from "bcryptjs";
import User, { EMPLOYEE_ROLE_LIST } from "../model/User.js";
import Branch from "../model/Branch.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import EmployeeAssignment from "../model/EmployeeAssignment.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import { withTransaction } from "../utils/transaction.js";
import { validateAssignmentRegion } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import {
  assertEmployeeManager,
  assertManagedEmployee,
  defaultTeamForRole,
  getManagedEmployeeIds,
} from "../utils/employeeHierarchy.js";

const EMPLOYEE_ROLES = EMPLOYEE_ROLE_LIST;

const actorHasRole = (actor, role) =>
  [actor?.role, ...(Array.isArray(actor?.roles) ? actor.roles : [])]
    .some((assignedRole) => normalizeRole(assignedRole) === role);

const assertEmployeeCreationAccess = (actor) => {
  if (!actorHasRole(actor, "admin") && !actorHasRole(actor, "business-owner")) {
    throw new AppError("Only Super Admin or Business Owner can create employees", 403);
  }
};

const validateEmployeeBranch = async (branchId, companyId, session) => {
  if (!branchId) return;
  let query = Branch.findById(branchId);
  if (session) query = query.session(session);
  const branch = await query;
  if (!branch) throw new AppError("Branch not found", 400);
  if (companyId && String(branch.company) !== String(companyId)) {
    throw new AppError("Branch does not belong to the selected company", 400);
  }
};

export const listEmployees = async (q = {}, actor = null) => {
  const filter = { role: { $in: EMPLOYEE_ROLES } };
  if (actor && actorHasRole(actor, "branch-manager")) {
    filter._id = { $in: await getManagedEmployeeIds(actor) };
  } else if (actor && !actorHasRole(actor, "admin")) {
    if (actorHasRole(actor, "business-owner") && actor.company) {
      filter.company = actor.company;
    } else if (actor.branch) {
      filter.branch = actor.branch;
    } else if (actor.company) {
      filter.company = actor.company;
    } else {
      filter._id = actor._id;
    }
  }
  if (q.role) filter.role = q.role;
  if (q.isActive !== undefined) filter.isBlocked = q.isActive === "true" ? false : true;
  if (q.status) filter.status = q.status;
  if (q.assignedDivision) filter.assignedDivision = q.assignedDivision;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { email: { $regex: q.search, $options: "i" } },
      { employeeId: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    User.find(filter).select("-password -otpHash -otpExpires").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getEmployee = async (id) => {
  const u = await User.findById(id).select("-password -otpHash -otpExpires");
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
  const assignments = await EmployeeAssignment.find({ employee: u._id, isActive: true }).sort({ activeFrom: -1 });
  return { ...u.toObject(), assignments };
};

export const createEmployee = async (body, actor, req = null) => {
  assertEmployeeCreationAccess(actor);
  const { name, email, phone, password, role, employeeId, department, assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse, roles, status, company, branch, payrollProfile, reportsTo, team } = body;
  if (!name || !email || !password || !role) throw new AppError("Name, email, password and role are required", 400);
  if (!EMPLOYEE_ROLES.includes(role)) throw new AppError("Invalid employee role", 400);
  if (roles !== undefined && !Array.isArray(roles)) {
    throw new AppError("Roles must contain only official employee roles", 400);
  }
  if ((normalizeRole(role) === "business-owner" || roles?.some((item) => normalizeRole(item) === "business-owner")) && !actorHasRole(actor, "business-owner")) {
    throw new AppError("Only a Business Owner can assign the Business Owner role", 403);
  }
  if ((normalizeRole(role) === "admin" || roles?.some((item) => normalizeRole(item) === "admin")) && !actorHasRole(actor, "admin")) {
    throw new AppError("Only Super Admin can assign the Super Admin role", 403);
  }
  if (roles !== undefined && roles.some((item) => !EMPLOYEE_ROLES.includes(item))) {
    throw new AppError("Roles must contain only official employee roles", 400);
  }
  const scope = { division: assignedDivision, district: assignedDistrict, upazila: assignedUpazila, warehouse: assignedWarehouse, branch };
  await validateAssignmentRegion(scope);
  await validateEmployeeBranch(branch, company);
  await assertEmployeeManager({ reportsTo, employeeRole: role, company, branch });
  const statusValue = status && ["active", "suspended", "deactivated"].includes(status) ? status : "active";
  const user = await withTransaction(async (session) => {
    if (await User.findOne({ email: email.toLowerCase() }).session(session)) {
      throw new AppError("Email already registered", 409);
    }
    if (employeeId && await User.findOne({ employeeId }).session(session)) {
      throw new AppError("Employee ID already exists", 409);
    }
    const created = await User.create([{
      name, email: email.toLowerCase(), phone: phone || "", password,
      role, employeeId: employeeId || null, department: department || "",
      reportsTo: reportsTo || null,
      team: String(team || defaultTeamForRole(role)).trim(),
      assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse,
      company: company || null,
      branch: branch || null,
      payrollProfile: payrollProfile || undefined,
      roles: Array.isArray(roles) ? [...new Set(roles.filter((item) => item !== role))] : [],
      status: statusValue,
      isBlocked: statusValue !== "active",
      isVerified: true,
    }], { session });
    const employee = created[0];
    if (role !== "admin" && Object.values(scope).some(Boolean)) {
      await EmployeeAssignment.create([{
        employee: employee._id,
        role,
        source: "legacy-sync",
        ...scope,
        createdBy: actor._id,
      }], { session });
    }
    return employee;
  });
  try { await auditLog({ user: actor, action: "employee.create", entity: "User", entityId: user._id, changes: { name, email, role, employeeId, status: statusValue }, req }); } catch { /* ignore */ }
  return user;
};

export const updateEmployee = async (id, body, actor, req = null) => {
  const u = await withTransaction(async (session) => {
    const employee = await User.findById(id).session(session);
    if (!employee || !EMPLOYEE_ROLES.includes(employee.role)) throw new AppError("Employee not found", 404);
    if (normalizeRole(employee.role) === "business-owner") {
      throw new AppError("The Business Owner cannot be edited", 403);
    }
    const { name, phone, role, employeeId, department, assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse, company, branch, isBlocked, roles, status, permissionOverrides, payrollProfile, reportsTo, team } = body;
    const isBranchManager = actorHasRole(actor, "branch-manager") && !actorHasRole(actor, "admin") && !actorHasRole(actor, "business-owner");
    if (isBranchManager) {
      if (!actor.company || !actor.branch ||
        String(employee.company || "") !== String(actor.company) ||
        String(employee.branch || "") !== String(actor.branch)) {
        throw new AppError("Branch Managers may only manage employees in their assigned company and branch", 403);
      }
      await assertManagedEmployee(actor, employee._id);
      if (String(employee.reportsTo || "") !== String(actor._id)) {
        throw new AppError("Branch Managers may only edit their direct reports", 403);
      }
      if (reportsTo !== undefined && String(reportsTo || "") !== String(actor._id)) {
        throw new AppError("Branch Managers may only assign direct reports to themselves", 403);
      }
      const forbiddenFields = ["company", "branch", "assignedDivision", "assignedDistrict", "assignedUpazila", "assignedWarehouse", "roles", "permissionOverrides", "payrollProfile"];
      if (forbiddenFields.some((field) => body[field] !== undefined)) {
        throw new AppError("Branch Managers may only edit employee profile and reporting details", 403);
      }
    }
    if (name !== undefined) employee.name = name;
    if (phone !== undefined) employee.phone = phone;
    if (role !== undefined) {
      if (!EMPLOYEE_ROLES.includes(role)) throw new AppError("Invalid employee role", 400);
      if (isBranchManager && normalizeRole(role) !== normalizeRole(employee.role)) {
        throw new AppError("Branch Managers cannot change employee roles", 403);
      }
      if (normalizeRole(role) === "business-owner" && !actorHasRole(actor, "business-owner")) {
        throw new AppError("Only a Business Owner can assign the Business Owner role", 403);
      }
      if (normalizeRole(role) === "admin" && !actorHasRole(actor, "admin")) {
        throw new AppError("Only Super Admin can assign the Super Admin role", 403);
      }
      employee.role = role;
    }
    if (roles !== undefined) {
      if (!Array.isArray(roles)) throw new AppError("Roles must be an array", 400);
      const invalidRole = roles.find((item) => !EMPLOYEE_ROLES.includes(item));
      if (invalidRole) throw new AppError(`Invalid employee role: ${invalidRole}`, 400);
      if (roles.some((item) => normalizeRole(item) === "business-owner") && !actorHasRole(actor, "business-owner")) {
        throw new AppError("Only a Business Owner can assign the Business Owner role", 403);
      }
      if (roles.some((item) => normalizeRole(item) === "admin") && !actorHasRole(actor, "admin")) {
        throw new AppError("Only Super Admin can assign the Super Admin role", 403);
      }
      employee.roles = [...new Set(roles.filter((item) => item !== employee.role))];
    }
    if (status !== undefined) {
      if (!["active", "suspended", "deactivated"].includes(status)) throw new AppError("Invalid employee status", 400);
      employee.status = status;
      employee.isBlocked = status !== "active";
    }
    if (permissionOverrides !== undefined) {
      const allow = Array.isArray(permissionOverrides.allow) ? permissionOverrides.allow : [];
      const deny = Array.isArray(permissionOverrides.deny) ? permissionOverrides.deny : [];
      if (allow.some((permission) => typeof permission !== "string") || deny.some((permission) => typeof permission !== "string")) {
        throw new AppError("Permission overrides must contain permission codes", 400);
      }
      employee.permissionOverrides = {
        allow: [...new Set(allow)],
        deny: [...new Set(deny)],
        updatedBy: actor._id,
        updatedAt: new Date(),
      };
    }
    if (payrollProfile !== undefined) {
      if (!payrollProfile || typeof payrollProfile !== "object" || Array.isArray(payrollProfile)) {
        throw new AppError("Payroll profile must be an object", 400);
      }
      const basicSalary = Number(payrollProfile.basicSalary);
      if (!Number.isFinite(basicSalary) || basicSalary < 0) {
        throw new AppError("Basic salary must be a non-negative number", 400);
      }
      for (const field of ["allowances", "deductions"]) {
        if (payrollProfile[field] !== undefined && (!Array.isArray(payrollProfile[field]) ||
          payrollProfile[field].some((item) => !item.name || !Number.isFinite(Number(item.amount)) || Number(item.amount) < 0))) {
          throw new AppError(`${field} must contain named, non-negative amounts`, 400);
        }
      }
      employee.payrollProfile = {
        basicSalary,
        currency: String(payrollProfile.currency || "BDT").toUpperCase(),
        allowances: payrollProfile.allowances || [],
        deductions: payrollProfile.deductions || [],
      };
    }
    if (employeeId !== undefined) employee.employeeId = employeeId || null;
    if (department !== undefined) employee.department = department;
    if (team !== undefined) {
      if (team !== null && (typeof team !== "string" || !team.trim() || team.trim().length > 80)) {
        throw new AppError("Team must be a non-empty value of at most 80 characters or null", 400);
      }
      employee.team = team === null ? "" : team.trim();
    }
    if (reportsTo !== undefined) employee.reportsTo = reportsTo || null;
    if (company !== undefined) employee.company = company || null;
    if (branch !== undefined) employee.branch = branch || null;
    if (assignedDivision !== undefined) employee.assignedDivision = assignedDivision || null;
    if (assignedDistrict !== undefined) employee.assignedDistrict = assignedDistrict || null;
    if (assignedUpazila !== undefined) employee.assignedUpazila = assignedUpazila || null;
    if (assignedWarehouse !== undefined) employee.assignedWarehouse = assignedWarehouse || null;
    if (isBlocked !== undefined) employee.isBlocked = isBlocked;

    await validateEmployeeBranch(employee.branch, employee.company, session);
    await assertEmployeeManager({
      reportsTo: employee.reportsTo,
      employeeRole: employee.role,
      company: employee.company,
      branch: employee.branch,
      employeeId: employee._id,
      session,
    });

    const assignmentFields = ["assignedDivision", "assignedDistrict", "assignedUpazila", "assignedWarehouse", "branch"];
    if (assignmentFields.some((field) => body[field] !== undefined)) {
      const scope = {
        division: employee.assignedDivision,
        district: employee.assignedDistrict,
        upazila: employee.assignedUpazila,
        warehouse: employee.assignedWarehouse,
        branch: employee.branch,
      };
      await validateAssignmentRegion(scope, session);
      await EmployeeAssignment.updateMany(
        { employee: employee._id, source: "legacy-sync", isActive: true },
        { $set: { isActive: false, activeTo: new Date() } },
        { session }
      );
      if (employee.role !== "admin" && Object.values(scope).some(Boolean)) {
        await EmployeeAssignment.create([{
          employee: employee._id,
          role: employee.role,
          source: "legacy-sync",
          ...scope,
          createdBy: actor._id,
        }], { session });
      }
    }
    await employee.save({ session });
    return employee;
  });
  const { invalidateWorkspace } = await import("./workspaceService.js");
  invalidateWorkspace(u._id);
  try { await auditLog({ user: actor, action: "employee.update", entity: "User", entityId: u._id, changes: body, req }); } catch { /* ignore */ }
  return u;
};

export const listAssignments = async (employeeId) => {
  const employee = await User.findById(employeeId).select("role");
  if (!employee || !EMPLOYEE_ROLES.includes(employee.role)) throw new AppError("Employee not found", 404);
  return EmployeeAssignment.find({ employee: employeeId }).sort({ activeFrom: -1 });
};

export const createAssignment = async (employeeId, body, actor, req = null) => {
  const assignment = await withTransaction(async (session) => {
    const employee = await User.findById(employeeId).session(session);
    if (!employee || !EMPLOYEE_ROLES.includes(employee.role) || employee.role === "admin") {
      throw new AppError("A non-admin employee is required for regional assignments", 400);
    }
    const scope = {
      division: body.division,
      district: body.district,
      upazila: body.upazila,
      warehouse: body.warehouse,
      branch: body.branch,
    };
    await validateAssignmentRegion(scope, session);
    const created = await EmployeeAssignment.create([{
      employee: employee._id,
      role: employee.role,
      ...scope,
      activeFrom: body.activeFrom || new Date(),
      activeTo: body.activeTo,
      createdBy: actor._id,
    }], { session });
    return created[0];
  });
  const { invalidateWorkspace } = await import("./workspaceService.js");
  invalidateWorkspace(assignment.employee);
  await auditLog({ user: actor, action: "employee.assignment.create", entity: "EmployeeAssignment", entityId: assignment._id, changes: body, req });
  return assignment;
};

export const endAssignment = async (employeeId, assignmentId, actor, req = null) => {
  const assignment = await EmployeeAssignment.findOneAndUpdate(
    { _id: assignmentId, employee: employeeId, isActive: true },
    { $set: { isActive: false, activeTo: new Date() } },
    { returnDocument: "after", runValidators: true }
  );
  if (!assignment) throw new AppError("Active employee assignment not found", 404);
  const { invalidateWorkspace } = await import("./workspaceService.js");
  invalidateWorkspace(assignment.employee);
  await auditLog({ user: actor, action: "employee.assignment.end", entity: "EmployeeAssignment", entityId: assignment._id });
  return assignment;
};

export const toggleEmployee = async (id, actor, req = null) => {
  const u = await User.findById(id);
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
  u.isBlocked = !u.isBlocked;
  await u.save();
  try { await auditLog({ user: actor, action: "employee.toggle", entity: "User", entityId: u._id, changes: { isBlocked: u.isBlocked }, req }); } catch { /* ignore */ }
  return u;
};

export const deleteEmployee = async (id, actor, req = null) => {
  const u = await User.findById(id);
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
  if (normalizeRole(u.role) === "business-owner") {
    throw new AppError("The Business Owner cannot be deleted", 403);
  }
  await User.findByIdAndDelete(id);
  try { await auditLog({ user: actor, action: "employee.delete", entity: "User", entityId: id, changes: { name: u.name, email: u.email }, req }); } catch { /* ignore */ }
  return u;
};

export const setEmployeeStatus = async (id, status, actor, req = null) => {
  if (!["active", "suspended", "deactivated"].includes(status)) throw new AppError("Invalid status", 400);
  const u = await User.findById(id);
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
  u.status = status;
  u.isBlocked = status !== "active";
  await u.save();
  try { await auditLog({ user: actor, action: "employee.status", entity: "User", entityId: u._id, changes: { status, isBlocked: u.isBlocked }, req }); } catch { /* ignore */ }
  return u;
};

export const employeePerformance = async (id) => {
  const u = await User.findById(id).select("-password -otpHash -otpExpires");
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
  const Order = (await import("../model/Order.js")).default;
  const totalOrders = await Order.countDocuments({ user: id });
  const delivered = await Order.countDocuments({ user: id, orderStatus: "delivered" });
  const revenue = await Order.aggregate([
    { $match: { user: id, orderStatus: "delivered", paymentStatus: { $in: ["paid", "collected"] } } },
    { $group: { _id: null, total: { $sum: "$total" } } },
  ]);
  const touched = await OrderStatusHistory.countDocuments({ actor: id });
  return { employee: u, totalOrders, delivered, touchedOrders: touched, revenue: revenue[0]?.total || 0 };
};
