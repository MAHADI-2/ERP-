import bcrypt from "bcryptjs";
import User, { EMPLOYEE_ROLE_LIST } from "../model/User.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import EmployeeAssignment from "../model/EmployeeAssignment.js";
import { withTransaction } from "../utils/transaction.js";
import { validateAssignmentRegion } from "../utils/employeeRegionAccess.js";

const EMPLOYEE_ROLES = EMPLOYEE_ROLE_LIST;

export const listEmployees = async (q = {}) => {
  const filter = { role: { $in: EMPLOYEE_ROLES } };
  if (q.role) filter.role = q.role;
  if (q.isActive !== undefined) filter.isBlocked = q.isActive === "true" ? false : true;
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
  const { name, email, phone, password, role, employeeId, department, assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse, roles, status } = body;
  if (!name || !email || !password || !role) throw new AppError("Name, email, password and role are required", 400);
  if (!EMPLOYEE_ROLES.includes(role)) throw new AppError("Invalid employee role", 400);
  const scope = { division: assignedDivision, district: assignedDistrict, upazila: assignedUpazila, warehouse: assignedWarehouse };
  await validateAssignmentRegion(scope);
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
      assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse,
      company: body.company || null,
      branch: body.branch || null,
      roles: Array.isArray(roles) ? roles : [],
      status: statusValue,
      isBlocked: statusValue !== "active",
      isVerified: true,
    }], { session });
    const employee = created[0];
    if (role !== "admin" && Object.values(scope).some(Boolean)) {
      await EmployeeAssignment.create([{
        employee: employee._id,
        role,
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
    const { name, phone, role, employeeId, department, assignedDivision, assignedDistrict, assignedUpazila, assignedWarehouse, isBlocked } = body;
    if (name !== undefined) employee.name = name;
    if (phone !== undefined) employee.phone = phone;
    if (role !== undefined) {
      if (!EMPLOYEE_ROLES.includes(role)) throw new AppError("Invalid employee role", 400);
      employee.role = role;
    }
    if (employeeId !== undefined) employee.employeeId = employeeId || null;
    if (department !== undefined) employee.department = department;
    if (assignedDivision !== undefined) employee.assignedDivision = assignedDivision || null;
    if (assignedDistrict !== undefined) employee.assignedDistrict = assignedDistrict || null;
    if (assignedUpazila !== undefined) employee.assignedUpazila = assignedUpazila || null;
    if (assignedWarehouse !== undefined) employee.assignedWarehouse = assignedWarehouse || null;
    if (isBlocked !== undefined) employee.isBlocked = isBlocked;

    const assignmentFields = ["assignedDivision", "assignedDistrict", "assignedUpazila", "assignedWarehouse"];
    if (assignmentFields.some((field) => body[field] !== undefined)) {
      const scope = {
        division: employee.assignedDivision,
        district: employee.assignedDistrict,
        upazila: employee.assignedUpazila,
        warehouse: employee.assignedWarehouse,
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
  const u = await User.findByIdAndDelete(id);
  if (!u || !EMPLOYEE_ROLES.includes(u.role)) throw new AppError("Employee not found", 404);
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
  const touched = await Order.countDocuments({ "statusHistory.employee": id });
  return { employee: u, totalOrders, delivered, touchedOrders: touched, revenue: revenue[0]?.total || 0 };
};
