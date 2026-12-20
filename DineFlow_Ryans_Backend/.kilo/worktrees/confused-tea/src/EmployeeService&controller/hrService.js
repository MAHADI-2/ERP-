import mongoose from "mongoose";
import Attendance from "../model/Attendance.js";
import LeaveBalance from "../model/LeaveBalance.js";
import LeaveRequest from "../model/LeaveRequest.js";
import Payroll from "../model/Payroll.js";
import SystemSetting from "../model/SystemSetting.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import { OFFICIAL_EMPLOYEE_ROLES, normalizeRole } from "../utils/employeeRoles.js";
import { getManagedEmployeeIds } from "../utils/employeeHierarchy.js";
import { auditLog } from "../utils/auditLogger.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";

const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const DEFAULT_ATTENDANCE_POLICY = { timezone: "Asia/Dhaka", checkInTime: "09:00", checkOutTime: "17:00" };
const DEFAULT_LEAVE_DAYS = { annual: 14, sick: 10, casual: 10 };
const LEAVE_TYPES = ["annual", "sick", "casual", "unpaid"];
let absenceJobTimer = null;

const localParts = (date, timezone) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
};

const workDateFor = (date, timezone) => {
  const parts = localParts(date, timezone);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const minuteOfDay = (date, timezone) => {
  const parts = localParts(date, timezone);
  return Number(parts.hour) * 60 + Number(parts.minute);
};

const parseClock = (value, label) => {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new AppError(`${label} must use HH:MM`, 400);
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
};

const getAttendancePolicy = async (company) => {
  if (!company) return { ...DEFAULT_ATTENDANCE_POLICY };
  const settings = await SystemSetting.find({
    company,
    key: { $in: ["attendance.timezone", "attendance.check-in-time", "attendance.check-out-time"] },
    isActive: true,
  }).select("key value").lean();
  const values = Object.fromEntries(settings.map((setting) => [setting.key, setting.value]));
  const policy = {
    timezone: values["attendance.timezone"] || DEFAULT_ATTENDANCE_POLICY.timezone,
    checkInTime: values["attendance.check-in-time"] || DEFAULT_ATTENDANCE_POLICY.checkInTime,
    checkOutTime: values["attendance.check-out-time"] || DEFAULT_ATTENDANCE_POLICY.checkOutTime,
  };
  parseClock(policy.checkInTime, "Configured check-in time");
  parseClock(policy.checkOutTime, "Configured check-out time");
  try {
    new Intl.DateTimeFormat("en", { timeZone: policy.timezone }).format(new Date());
  } catch {
    throw new AppError("Configured attendance timezone is invalid", 409);
  }
  return policy;
};

export const getCurrentWorkDate = async (company, now = new Date()) => {
  const policy = await getAttendancePolicy(company);
  return workDateFor(now, policy.timezone);
};

const assertCompanyAccess = (company, actor) => {
  const role = normalizeRole(actor.role);
  if (role !== "admin" && role !== "super-admin" && String(actor.company || "") !== String(company)) {
    throw new AppError("Not authorized for this company", 403);
  }
};

const requireEmployee = async (id, session = null, allowNoCompany = false) => {
  let query = User.findById(id);
  if (session) query = query.session(session);
  const employee = await query;
  if (!employee?.isEmployee() || !employee.isActiveStatus()) {
    throw new AppError("An active employee account is required", 403);
  }
  if (!employee.company && !allowNoCompany) throw new AppError("Employee must be assigned to a company", 409);
  return employee;
};

export const checkIn = async (actor, body = {}, now = new Date()) => {
  const employee = await requireEmployee(actor._id, null, Boolean(body.company));
  const selectedCompany = body.company || employee.company;
  if (normalizeRole(actor.role) !== "admin" && body.company && String(body.company) !== String(employee.company || "")) {
    throw new AppError("Cannot check in for another company", 403);
  }
  const policy = await getAttendancePolicy(selectedCompany);
  const workDate = workDateFor(now, policy.timezone);
  const existing = await Attendance.findOne({ employee: employee._id, workDate });
  if (existing?.checkInAt) throw new AppError("Attendance already has a check-in for today", 409);
  const lateMinutes = Math.max(0, minuteOfDay(now, policy.timezone) - parseClock(policy.checkInTime, "Configured check-in time"));
  const note = String(body.reason || body.note || "").trim();
  if (lateMinutes > 0 && !note) throw new AppError("A reason is required for a late check-in", 400);
  if (existing?.status === "on-leave") throw new AppError("Approved leave is recorded for today", 409);
  if (existing) {
    return Attendance.findOneAndUpdate(
      { _id: existing._id },
      { $set: { company: selectedCompany, checkInAt: now, checkInNote: note, status: lateMinutes > 0 ? "late" : "present", lateMinutes, absenceReason: null } },
      { returnDocument: "after", runValidators: true },
    );
  }
  try {
    const [attendance] = await Attendance.create([{
      employee: employee._id,
      company: selectedCompany,
      branch: employee.branch,
      workDate,
      checkInAt: now,
      checkInNote: note,
      status: lateMinutes > 0 ? "late" : "present",
      lateMinutes,
    }]);
    return attendance;
  } catch (error) {
    if (error?.code === 11000) throw new AppError("Attendance already has a check-in for today", 409);
    throw error;
  }
};

export const checkOut = async (actor, body = {}, now = new Date()) => {
  const employee = await requireEmployee(actor._id, null, Boolean(body.company));
  const selectedCompany = body.company || employee.company;
  if (normalizeRole(actor.role) !== "admin" && body.company && String(body.company) !== String(employee.company || "")) {
    throw new AppError("Cannot check out for another company", 403);
  }
  const policy = await getAttendancePolicy(selectedCompany);
  const workDate = workDateFor(now, policy.timezone);
  const earlyLeaveMinutes = Math.max(0, parseClock(policy.checkOutTime, "Configured check-out time") - minuteOfDay(now, policy.timezone));
  const note = String(body.reason || body.note || "").trim();
  if (earlyLeaveMinutes > 0 && !note) throw new AppError("A reason is required for an early check-out", 400);
  const attendance = await Attendance.findOneAndUpdate(
    { employee: actor._id, workDate, checkOutAt: { $exists: false } },
    { $set: {
      checkOutAt: now,
      checkOutNote: note,
      ...(earlyLeaveMinutes ? { status: "early-left" } : {}),
      earlyLeaveMinutes,
    } },
    { returnDocument: "after", runValidators: true },
  );
  if (attendance) return attendance;
  const existing = await Attendance.exists({ employee: actor._id, workDate });
  if (!existing) throw new AppError("Check in before checking out", 409);
  throw new AppError("Attendance is already checked out", 409);
};

export const listAttendance = async (q = {}, actor, ownOnly = false) => {
  const filter = {};
  const role = normalizeRole(actor.role);
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (role === "admin") {
    if (q.company) filter.company = q.company;
  } else if (role === "business-owner" || role === "accountant") {
    if (q.company) {
      if (role === "business-owner" && String(q.company) !== String(actor.company || "")) {
        throw new AppError("Not authorized for this company", 403);
      }
      filter.company = q.company;
    } else if (actor.company) {
      filter.company = actor.company;
    }
    if (q.employee) filter.employee = q.employee;
  } else {
    const managedIds = await getManagedEmployeeIds(actor);
    filter.employee = { $in: managedIds };
    if (!managedIds.length) filter.employee.$in = [];
  }
  if (q.employee) {
    if (filter.employee && !Array.isArray(filter.employee)) {
      if (String(filter.employee) !== String(q.employee)) filter.employee = { $in: [] };
    } else if (filter.employee?.$in) {
      filter.employee.$in = filter.employee.$in.filter((id) => String(id) === String(q.employee));
    } else {
      filter.employee = q.employee;
    }
  }
  if (q.workDate) filter.workDate = q.workDate;
  if (q.fromDate || q.toDate) {
    filter.workDate = {
      ...(q.fromDate ? { $gte: q.fromDate } : {}),
      ...(q.toDate ? { $lte: q.toDate } : {}),
    };
  }
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(parseInt(q.limit, 10) || 50, 100);
  const [items, total] = await Promise.all([
    Attendance.find(filter).populate("employee", "name employeeId role").populate("leaveRequest", "leaveType fromDate toDate status").sort({ workDate: -1, checkInAt: -1 }).skip((page - 1) * limit).limit(limit),
    Attendance.countDocuments(filter),
  ]);
  return {
    items,
    total,
    page,
    pages: Math.ceil(total / limit),
    ...(ownOnly ? { currentWorkDate: await getCurrentWorkDate(actor.company) } : {}),
  };
};

const isDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const addDate = (date, days) => {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};
const daysByYear = (fromDate, toDate) => {
  const results = new Map();
  for (let date = fromDate; date <= toDate; date = addDate(date, 1)) {
    const year = Number(date.slice(0, 4));
    results.set(year, (results.get(year) || 0) + 1);
  }
  return results;
};

const assertEmployeeVisible = async (employee, actor, ownOnly = false) => {
  if (ownOnly && String(employee._id) !== String(actor._id)) throw new AppError("Employees can only access their own leave records", 403);
  if (String(employee._id) === String(actor._id)) return;
  if (actor.role === "admin") return;
  if (actor.role === "business-owner" && String(employee.company || "") === String(actor.company || "")) return;
  const managedIds = await getManagedEmployeeIds(actor);
  if (!managedIds.some((id) => String(id) === String(employee._id))) {
    throw new AppError("Employee is outside your reporting team", 403);
  }
};

export const getLeaveBalances = async (employeeId, year, actor, ownOnly = false) => {
  const selectedYear = Number(year) || new Date().getFullYear();
  if (!Number.isInteger(selectedYear) || selectedYear < 2000 || selectedYear > 2100) throw new AppError("Invalid leave balance year", 400);
  const employee = await requireEmployee(employeeId);
  await assertEmployeeVisible(employee, actor, ownOnly);
  const existing = await LeaveBalance.find({ employee: employee._id, year: selectedYear }).lean();
  const byType = new Map(existing.map((balance) => [balance.leaveType, balance]));
  return {
    employee: employee._id,
    year: selectedYear,
    balances: ["annual", "sick", "casual"].map((leaveType) => {
      const balance = byType.get(leaveType);
      const allocatedDays = balance?.allocatedDays ?? DEFAULT_LEAVE_DAYS[leaveType];
      const usedDays = balance?.usedDays || 0;
      return { leaveType, allocatedDays, usedDays, remainingDays: Math.max(0, allocatedDays - usedDays) };
    }),
    unpaidLeave: { leaveType: "unpaid", requiresBalance: false },
  };
};

export const setLeaveBalance = async (employeeId, body, actor) => {
  const role = normalizeRole(actor.role);
  if (!["admin", "business-owner"].includes(role)) throw new AppError("Only an owner or admin can configure leave balances", 403);
  if (!["annual", "sick", "casual"].includes(body.leaveType)) throw new AppError("Invalid leave balance type", 400);
  const allocatedDays = Number(body.allocatedDays);
  const year = Number(body.year);
  if (!Number.isFinite(allocatedDays) || allocatedDays < 0 || !Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new AppError("Provide a valid year and non-negative allocated day count", 400);
  }
  const employee = await requireEmployee(employeeId);
  if (actor.role !== "admin" && String(employee.company || "") !== String(actor.company || "")) {
    throw new AppError("Employee is outside your company", 403);
  }
  const existing = await LeaveBalance.findOne({ employee: employee._id, year, leaveType: body.leaveType });
  if (existing && allocatedDays < existing.usedDays) throw new AppError("Allocated leave days cannot be lower than days already used", 409);
  const balance = await LeaveBalance.findOneAndUpdate(
    { employee: employee._id, year, leaveType: body.leaveType },
    {
      $set: { allocatedDays, configuredBy: actor._id },
      $setOnInsert: { employee: employee._id, company: employee.company, year, leaveType: body.leaveType, usedDays: 0 },
    },
    { upsert: true, new: true, runValidators: true },
  );
  await auditLog({
    user: actor,
    action: "leave.balance.configure",
    entity: "LeaveBalance",
    entityId: balance._id,
    changes: { employee: employee._id, year, leaveType: body.leaveType, allocatedDays },
  });
  return balance;
};

export const createLeaveRequest = async (actor, body) => {
  const employee = await requireEmployee(actor._id);
  const leaveType = String(body.leaveType || "");
  const fromDate = body.fromDate;
  const toDate = body.toDate;
  const reason = String(body.reason || "").trim();
  if (!LEAVE_TYPES.includes(leaveType)) throw new AppError("Invalid leave type", 400);
  if (!isDateOnly(fromDate) || !isDateOnly(toDate) || fromDate > toDate) {
    throw new AppError("Leave dates must be valid YYYY-MM-DD values with fromDate no later than toDate", 400);
  }
  if (!reason) throw new AppError("A reason is required for a leave request", 400);
  if (!employee.reportsTo) throw new AppError("A direct manager must be configured before requesting leave", 409);
  const manager = await User.findOne({ _id: employee.reportsTo, status: "active", isBlocked: false });
  if (!manager?.isEmployee()) throw new AppError("Employee's direct manager is not active", 409);
  const overlap = await LeaveRequest.exists({
    employee: employee._id,
    status: { $in: ["pending", "approved"] },
    fromDate: { $lte: toDate },
    toDate: { $gte: fromDate },
  });
  if (overlap) throw new AppError("A pending or approved leave request already covers these dates", 409);
  const days = [...daysByYear(fromDate, toDate).values()].reduce((sum, count) => sum + count, 0);
  const [request] = await LeaveRequest.create([{
    employee: employee._id,
    company: employee.company,
    branch: employee.branch,
    leaveType,
    fromDate,
    toDate,
    days,
    reason: reason.slice(0, 2000),
  }]);
  if (employee.reportsTo) {
    await createNotification({
      user: employee.reportsTo,
      title: "Leave request submitted",
      message: `${employee.name} requested ${days} day(s) of ${leaveType} leave.`,
      type: "info",
      relatedId: request._id,
      relatedModel: "LeaveRequest",
      url: "/staff/attendance",
    }, actor);
  }
  await auditLog({ user: actor, action: "leave.request.create", entity: "LeaveRequest", entityId: request._id, changes: { leaveType, fromDate, toDate, days } });
  return request;
};

export const listLeaveRequests = async (query = {}, actor, ownOnly = false) => {
  const filter = {};
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (actor.role === "admin") {
    if (query.company) filter.company = query.company;
  } else {
    const managedIds = await getManagedEmployeeIds(actor);
    filter.employee = { $in: managedIds };
  }
  if (query.status && ["pending", "approved", "rejected"].includes(query.status)) filter.status = query.status;
  if (query.fromDate) filter.toDate = { $gte: query.fromDate };
  if (query.toDate) filter.fromDate = { ...(filter.fromDate || {}), $lte: query.toDate };
  return LeaveRequest.find(filter)
    .populate("employee", "name employeeId role reportsTo")
    .populate("reviewedBy", "name role")
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(query.limit) || 100, 200));
};

export const reviewLeaveRequest = async (requestId, body, actor) => {
  if (!mongoose.isValidObjectId(requestId)) throw new AppError("Leave request not found", 404);
  const decision = String(body.decision || "");
  if (!["approve", "reject"].includes(decision)) throw new AppError("Decision must be approve or reject", 400);
  const comment = String(body.comment || "").trim().slice(0, 2000);
  if (decision === "reject" && !comment) throw new AppError("A comment is required when rejecting leave", 400);
  const request = await LeaveRequest.findById(requestId);
  if (!request) throw new AppError("Leave request not found", 404);
  const employee = await User.findById(request.employee);
  if (!employee) throw new AppError("Leave request employee not found", 404);
  if (String(employee.reportsTo || "") !== String(actor._id)) {
    throw new AppError("Only the employee's direct manager can review this leave request", 403);
  }
  if (request.status !== "pending") throw new AppError("Only pending leave requests can be reviewed", 409);
  const nextStatus = decision === "approve" ? "approved" : "rejected";
  const updated = await withTransaction(async (session) => {
    const options = session ? { session } : {};
    if (decision === "approve") {
      for (const [year, days] of daysByYear(request.fromDate, request.toDate)) {
        if (request.leaveType === "unpaid") continue;
        const existing = await LeaveBalance.findOne({
          employee: employee._id,
          year,
          leaveType: request.leaveType,
        }).session(session || null);
        const allocatedDays = existing?.allocatedDays ?? DEFAULT_LEAVE_DAYS[request.leaveType];
        const usedDays = existing?.usedDays || 0;
        if (usedDays + days > allocatedDays) {
          throw new AppError(`Insufficient ${request.leaveType} leave balance for ${year}`, 409);
        }
        await LeaveBalance.updateOne(
          { employee: employee._id, year, leaveType: request.leaveType },
          {
            $inc: { usedDays: days },
            $setOnInsert: { company: employee.company, allocatedDays, configuredBy: null },
          },
          { upsert: true, ...options },
        );
      }
      const attendanceRows = [];
      for (let date = request.fromDate; date <= request.toDate; date = addDate(date, 1)) {
        attendanceRows.push({
          updateOne: {
            filter: { employee: employee._id, workDate: date },
            update: {
              $set: { status: "on-leave", leaveRequest: request._id },
              $setOnInsert: { company: employee.company, branch: employee.branch },
            },
            upsert: true,
          },
        });
      }
      await Attendance.bulkWrite(attendanceRows, options);
    }
    return LeaveRequest.findOneAndUpdate(
      { _id: request._id, status: "pending" },
      { $set: { status: nextStatus, reviewedBy: actor._id, reviewedAt: new Date(), reviewComment: comment } },
      { returnDocument: "after", runValidators: true, ...options },
    );
  });
  if (!updated) throw new AppError("Leave request has already been reviewed", 409);
  await createNotification({
    user: employee._id,
    title: decision === "approve" ? "Leave request approved" : "Leave request rejected",
    message: decision === "approve"
      ? `Your ${request.leaveType} leave from ${request.fromDate} to ${request.toDate} was approved.`
      : `Your leave request was rejected: ${comment}`,
    type: decision === "approve" ? "success" : "warning",
    relatedId: request._id,
    relatedModel: "LeaveRequest",
    url: "/staff/attendance",
  }, actor);
  await auditLog({
    user: actor,
    action: `leave.request.${decision}`,
    entity: "LeaveRequest",
    entityId: request._id,
    changes: { employee: employee._id, previousStatus: "pending", status: nextStatus, comment },
  });
  return updated;
};

export const setAttendancePolicy = async (body, actor) => {
  if (!["admin", "business-owner"].includes(actor.role)) throw new AppError("Only an owner or admin can configure attendance policy", 403);
  if (!actor.company && actor.role !== "admin") throw new AppError("Company assignment is required", 403);
  const timezone = String(body.timezone || DEFAULT_ATTENDANCE_POLICY.timezone);
  const checkInTime = String(body.checkInTime || DEFAULT_ATTENDANCE_POLICY.checkInTime);
  const checkOutTime = String(body.checkOutTime || DEFAULT_ATTENDANCE_POLICY.checkOutTime);
  parseClock(checkInTime, "Check-in time");
  parseClock(checkOutTime, "Check-out time");
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date());
  } catch {
    throw new AppError("Attendance timezone is invalid", 400);
  }
  const company = body.company || actor.company;
  if (!company) throw new AppError("Company is required", 400);
  if (actor.role !== "admin" && String(company) !== String(actor.company)) throw new AppError("Cannot configure another company", 403);
  const values = [
    ["attendance.timezone", timezone, "string"],
    ["attendance.check-in-time", checkInTime, "string"],
    ["attendance.check-out-time", checkOutTime, "string"],
  ];
  for (const [key, value, type] of values) {
    await SystemSetting.updateOne(
      { company, key },
      { $set: { value, type, category: "hr", description: `Attendance ${key.split(".").pop().replaceAll("-", " ")}`, isActive: true } },
      { upsert: true, setDefaultsOnInsert: true },
    );
  }
  await auditLog({ user: actor, action: "attendance.policy.configure", entity: "SystemSetting", changes: { company, timezone, checkInTime, checkOutTime } });
  return { company, timezone, checkInTime, checkOutTime };
};

export const markAbsentForDate = async (workDate, companyId = null) => {
  if (!isDateOnly(workDate)) throw new AppError("Work date must use YYYY-MM-DD", 400);
  const employeeFilter = {
    role: { $in: OFFICIAL_EMPLOYEE_ROLES },
    status: "active",
    isBlocked: false,
    company: { $ne: null },
    ...(companyId ? { company: companyId } : {}),
  };
  const employees = await User.find(employeeFilter).select("_id company branch").lean();
  if (!employees.length) return { workDate, marked: 0 };
  const employeeIds = employees.map((employee) => employee._id);
  const [attendance, approvedLeave] = await Promise.all([
    Attendance.find({ employee: { $in: employeeIds }, workDate }).select("employee status checkInAt").lean(),
    LeaveRequest.find({
      employee: { $in: employeeIds },
      status: "approved",
      fromDate: { $lte: workDate },
      toDate: { $gte: workDate },
    }).select("employee").lean(),
  ]);
  const attendanceByEmployee = new Map(attendance.map((row) => [String(row.employee), row]));
  const leaveIds = new Set(approvedLeave.map((leave) => String(leave.employee)));
  let marked = 0;
  for (const employee of employees) {
    const id = String(employee._id);
    const existing = attendanceByEmployee.get(id);
    if (leaveIds.has(id) || existing?.status === "on-leave" || existing?.checkInAt) continue;
    if (existing) {
      if (existing.status !== "absent") {
        await Attendance.updateOne({ _id: existing._id }, { $set: { status: "absent", absenceReason: "No check-in recorded by end of day" } });
        marked += 1;
      }
      continue;
    }
    const result = await Attendance.updateOne(
      { employee: employee._id, workDate },
      {
        $setOnInsert: {
          company: employee.company,
          branch: employee.branch,
          status: "absent",
          absenceReason: "No check-in recorded by end of day",
        },
      },
      { upsert: true },
    );
    if (result.upsertedCount) marked += 1;
  }
  return { workDate, marked };
};

export const runAutomaticAbsenceJob = async (now = new Date()) => {
  const companies = await User.find({
    role: { $in: OFFICIAL_EMPLOYEE_ROLES },
    status: "active",
    isBlocked: false,
    company: { $ne: null },
  }).distinct("company");
  let marked = 0;
  for (const company of companies) {
    const policy = await getAttendancePolicy(company);
    if (minuteOfDay(now, policy.timezone) < parseClock(policy.checkOutTime, "Configured check-out time")) continue;
    const result = await markAbsentForDate(workDateFor(now, policy.timezone), company);
    marked += result.marked;
  }
  return { marked };
};

export const startAutomaticAbsenceJob = () => {
  if (absenceJobTimer) return;
  absenceJobTimer = setInterval(() => {
    runAutomaticAbsenceJob().catch((error) => console.error("Automatic absence marking failed:", error.message));
  }, 15 * 60 * 1000);
  absenceJobTimer.unref?.();
  runAutomaticAbsenceJob().catch((error) => console.error("Automatic absence marking on startup failed:", error.message));
};

const validatePeriod = (period) => {
  if (typeof period !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    throw new AppError("Payroll period must use YYYY-MM format", 400);
  }
};

const normalizeComponents = (items = []) => items.map((item) => ({
  name: String(item.name).trim(),
  amount: money(item.amount),
}));

export const generatePayroll = async (body, actor) => {
  const { period, employeeId } = body;
  validatePeriod(period);
  const role = normalizeRole(actor.role);
  if (!["admin", "business-owner", "accountant"].includes(role)) {
    throw new AppError("Only admin, owner, or accountant can generate payroll", 403);
  }
  const companyId = body.company || actor.company;
  if (!companyId) throw new AppError("Company is required to generate payroll", 400);
  assertCompanyAccess(companyId, actor);

  return withTransaction(async (session) => {
    const employeeFilter = {
      company: companyId,
      role: { $in: OFFICIAL_EMPLOYEE_ROLES },
      status: "active",
      "payrollProfile.basicSalary": { $gt: 0 },
      ...(employeeId ? { _id: employeeId } : {}),
    };
    const employees = await User.find(employeeFilter).session(session).sort({ _id: 1 });
    if (employeeId && !employees.length) {
      throw new AppError("Active employee with a configured salary profile not found", 404);
    }

    const payslips = [];
    for (const employee of employees) {
      const profile = employee.payrollProfile || {};
      const basicSalary = money(profile.basicSalary);
      const allowances = normalizeComponents(profile.allowances || []);
      const deductions = normalizeComponents(profile.deductions || []);
      const grossSalary = money(basicSalary + allowances.reduce((sum, item) => sum + item.amount, 0));
      const [year, month] = period.split("-").map(Number);
      const calendarDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const periodStart = `${period}-01`;
      const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
      const attendanceRows = await Attendance.find({
        employee: employee._id,
        workDate: { $gte: periodStart, $lte: periodEnd },
      }).select("status").lean();
      const statusCounts = attendanceRows.reduce((counts, row) => {
        const status = row.status || "present";
        counts[status] = (counts[status] || 0) + 1;
        return counts;
      }, {});
      const presentDays = statusCounts.present || 0;
      const lateDays = statusCounts.late || 0;
      const absentDays = statusCounts.absent || 0;
      const leaveDays = statusCounts["on-leave"] || 0;
      const lateDeductionDays = Math.floor(lateDays / 3);
      const payableDays = Math.min(calendarDays, presentDays + lateDays + leaveDays - lateDeductionDays);
      const configuredDeductions = money(deductions.reduce((sum, item) => sum + item.amount, 0));
      const dailySalary = money(basicSalary / calendarDays);
      const presentEarning = money(presentDays * dailySalary);
      const lateEarning = money(lateDays * dailySalary);
      const leaveEarning = 0;
      const leaveDeductionAmount = money(leaveDays * dailySalary);
      const absentDeduction = money(absentDays * dailySalary);
      const lateDeductionAmount = money(lateDeductionDays * dailySalary);
      const attendanceDeductions = money(absentDeduction + leaveDeductionAmount + lateDeductionAmount);
      const totalDeductions = money(configuredDeductions + attendanceDeductions);
      const netSalary = money(Math.max(0, grossSalary - totalDeductions));
      if (netSalary < 0) throw new AppError(`Deductions exceed gross salary for ${employee.name}`, 409);

      let payroll = await Payroll.findOne({ employee: employee._id, period }).session(session);
      if (payroll) {
        if (payroll.status === "generated") {
          payroll.set({
            currency: profile.currency || "BDT",
            basicSalary,
            allowances,
            deductions,
            grossSalary,
            totalDeductions,
            netSalary,
            presentDays,
            lateDays,
            lateDeductionDays,
            absentDays,
            leaveDays,
            leaveDeductionAmount,
            payableDays,
            calendarDays,
            dailySalary,
            presentEarning,
            lateEarning,
            leaveEarning: 0,
            absentDeduction,
            lateDeductionAmount,
          });
          await payroll.save({ session });
        }
        payslips.push(payroll);
        continue;
      }

      const [created] = await Payroll.create([{
        employee: employee._id,
        company: companyId,
        period,
        currency: profile.currency || "BDT",
        basicSalary,
        allowances,
        deductions,
        grossSalary,
        totalDeductions,
        netSalary,
        presentDays,
        lateDays,
        lateDeductionDays,
        absentDays,
        leaveDays,
        payableDays,
        calendarDays,
        dailySalary,
        presentEarning,
        lateEarning,
        leaveEarning,
        leaveDeductionAmount,
        absentDeduction,
        lateDeductionAmount,
        generatedBy: actor._id,
      }], { session });
      const journal = await postOperationalJournal({
        company: companyId,
        currency: created.currency,
        entryNumber: `AUTO-PAYROLL-${created._id}`,
        entryDate: new Date(`${period}-01T00:00:00.000Z`),
        description: `Payroll accrual for ${employee.name}, ${period}`,
        sourceType: "Payroll",
        sourceId: created._id,
        sourceEvent: "monthly-accrual",
        actor,
        session,
        lines: [
          { account: "salaryExpense", debit: grossSalary },
          { account: "payrollPayable", credit: netSalary },
          { account: "payrollDeductionsPayable", credit: totalDeductions },
        ],
      });
      created.journalEntry = journal._id;
      await created.save({ session });
      payslips.push(created);
    }
    return { period, generated: payslips.length, payslips };
  });
};

export const listPayroll = async (q = {}, actor, ownOnly = false) => {
  const filter = {};
  const role = normalizeRole(actor.role);
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    filter.company = actor.company;
  } else if (q.company) {
    filter.company = q.company;
  }
  if (q.employee) filter.employee = q.employee;
  if (q.period) {
    validatePeriod(q.period);
    filter.period = q.period;
  }
  return Payroll.find(filter)
    .populate("employee", "name employeeId role department")
    .populate("journalEntry", "entryNumber status")
    .sort({ period: -1, createdAt: -1 });
};

export const markPayrollPaid = async (payrollId, body, actor) => {
  if (!mongoose.isValidObjectId(payrollId)) throw new AppError("Payslip not found", 404);
  const role = normalizeRole(actor.role);
  if (!["admin", "business-owner", "accountant"].includes(role)) throw new AppError("Only admin, owner, or accountant can mark payroll paid", 403);
  const payroll = await Payroll.findById(payrollId);
  if (!payroll) throw new AppError("Payslip not found", 404);
  if (role !== "admin" && String(payroll.company) !== String(actor.company || "")) {
    throw new AppError("Payslip is outside your company", 403);
  }
  if (payroll.status === "paid") return payroll;
  if (payroll.status === "void") throw new AppError("Void payslips cannot be marked paid", 409);
  const amount = body.amount === undefined ? payroll.netSalary : Number(body.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > payroll.netSalary) {
    throw new AppError("Paid amount must be between zero and the net salary", 400);
  }
  payroll.status = "paid";
  payroll.paidAt = new Date();
  payroll.paidBy = actor._id;
  payroll.paidAmount = amount;
  await payroll.save();
  await auditLog({
    user: actor,
    action: "payroll.paid",
    entity: "Payroll",
    entityId: payroll._id,
    changes: { period: payroll.period, employee: payroll.employee, paidAmount: amount },
  });
  return payroll;
};

export const markPayrollPeriodPaid = async (body, actor) => {
  validatePeriod(body.period);
  const role = normalizeRole(actor.role);
  if (!["admin", "business-owner", "accountant"].includes(role)) throw new AppError("Only admin, owner, or accountant can mark payroll paid", 403);
  if (body.company && role !== "admin" && String(body.company) !== String(actor.company || "")) {
    throw new AppError("Payroll period is outside your company", 403);
  }
  const filter = {
    period: body.period,
    status: "generated",
    ...(body.company
      ? { company: body.company }
      : role !== "admin" && actor.company ? { company: actor.company } : {}),
  };
  if (body.employeeId) filter.employee = body.employeeId;
  const payslips = await Payroll.find(filter);
  let paidAmount = 0;
  for (const payroll of payslips) {
    payroll.status = "paid";
    payroll.paidAt = new Date();
    payroll.paidBy = actor._id;
    payroll.paidAmount = payroll.netSalary;
    await payroll.save();
    paidAmount = money(paidAmount + payroll.netSalary);
  }
  await auditLog({
    user: actor,
    action: "payroll.period-paid",
    entity: "Payroll",
    changes: { period: body.period, paidCount: payslips.length, paidAmount },
  });
  return { period: body.period, paidCount: payslips.length, paidAmount };
};

export default {
  checkIn,
  checkOut,
  listAttendance,
  createLeaveRequest,
  listLeaveRequests,
  reviewLeaveRequest,
  getLeaveBalances,
  setLeaveBalance,
  setAttendancePolicy,
  getCurrentWorkDate,
  markAbsentForDate,
  runAutomaticAbsenceJob,
  startAutomaticAbsenceJob,
  generatePayroll,
  listPayroll,
  markPayrollPaid,
  markPayrollPeriodPaid,
};
