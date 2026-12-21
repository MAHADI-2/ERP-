import mongoose from "mongoose";
import Attendance from "../model/Attendance.js";
import LeaveBalance from "../model/LeaveBalance.js";
import LeaveRequest from "../model/LeaveRequest.js";
import Payroll from "../model/Payroll.js";
import PayrollAdvance from "../model/PayrollAdvance.js";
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
const PAYROLL_ADVANCE_OVERVIEW_ROLES = new Set(["admin", "business-owner", "accountant"]);
let absenceJobTimer = null;
const actorRoles = (actor) => new Set(
  [actor?.role, ...(Array.isArray(actor?.roles) ? actor.roles : [])]
    .map((role) => normalizeRole(role))
    .filter(Boolean),
);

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

const withSession = (query, session) => session ? query.session(session) : query;

const nextPayrollPeriod = (period) => {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
};

const nextCalendarPayrollPeriod = (date = new Date()) => {
  const firstDayNextMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  return firstDayNextMonth.toISOString().slice(0, 7);
};

export const getPayrollAdvanceDirectReports = async (actor) => {
  const manager = await requireEmployee(actor._id, null, actorRoles(actor).has("admin"));
  if (!manager.company) return [];
  return User.find({
    reportsTo: manager._id,
    company: manager.company,
    status: "active",
    isBlocked: false,
    role: { $in: OFFICIAL_EMPLOYEE_ROLES },
  }).select("name employeeId role").sort({ name: 1 }).lean();
};

export const createPayrollAdvance = async (actor, body = {}) => {
  const manager = await requireEmployee(actor._id);
  if (!mongoose.isValidObjectId(body.employeeId)) {
    throw new AppError("Select an employee who reports directly to you", 400);
  }
  const employee = await User.findOne({
    _id: body.employeeId,
    reportsTo: manager._id,
    company: manager.company,
    status: "active",
    isBlocked: false,
    role: { $in: OFFICIAL_EMPLOYEE_ROLES },
  });
  if (!employee) throw new AppError("Only a direct report in your company can be submitted for an advance", 403);
  const amount = Number(body.amount);
  const roundedAmount = money(amount);
  const reason = String(body.reason || "").trim();
  if (!Number.isFinite(amount) || roundedAmount <= 0) throw new AppError("Advance amount must be greater than zero", 400);
  if (!reason) throw new AppError("A reason is required for a salary advance", 400);
  if (!Number(employee.payrollProfile?.basicSalary)) {
    throw new AppError("Employee must have a configured salary before an advance can be requested", 409);
  }
  const currency = String(employee.payrollProfile?.currency || "BDT").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new AppError("Employee payroll currency is invalid", 409);

  const submittedAt = new Date();
  const [advance] = await PayrollAdvance.create([{
    employee: employee._id,
    manager: manager._id,
    company: employee.company,
    amount: roundedAmount,
    currency,
    reason: reason.slice(0, 2000),
    recoveryPeriod: nextCalendarPayrollPeriod(),
    status: "pending-admin",
    managerForwardedBy: manager._id,
    managerForwardedAt: submittedAt,
    managerComment: String(body.comment || "").trim().slice(0, 2000),
  }]);
  const admins = await User.find({
    $or: [{ role: "admin" }, { roles: "admin" }],
    status: "active",
    isBlocked: false,
  }).select("_id");
  for (const admin of admins) {
    await createNotification({
      user: admin._id,
      title: "Salary advance awaiting approval",
      message: `${manager.name} submitted a ${currency} ${roundedAmount.toFixed(2)} salary advance request for ${employee.name}.`,
      type: "info",
      relatedId: advance._id,
      relatedModel: "PayrollAdvance",
      url: "/staff/payroll-advances",
    }, actor);
  }
  await auditLog({
    user: actor,
    action: "payroll-advance.request.submit",
    entity: "PayrollAdvance",
    entityId: advance._id,
    changes: { employee: employee._id, amount: advance.amount, currency, recoveryPeriod: advance.recoveryPeriod },
  });
  return advance;
};

export const listPayrollAdvances = async (query = {}, actor, ownOnly = false) => {
  const roles = actorRoles(actor);
  if (![...PAYROLL_ADVANCE_OVERVIEW_ROLES].some((role) => roles.has(role))) {
    throw new AppError("Salary advance reports are restricted to admins, business owners, and accountants", 403);
  }
  const filter = {};
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (roles.has("admin")) {
    if (query.company) filter.company = query.company;
  } else if ([...PAYROLL_ADVANCE_OVERVIEW_ROLES].some((role) => roles.has(role))) {
    if (query.company && String(query.company) !== String(actor.company || "")) {
      throw new AppError("Salary advances are outside your company", 403);
    }
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    filter.company = actor.company;
  }
  if (query.status) {
    const statuses = ["pending-manager", "pending-admin", "pending-accountant", "paid", "rejected"];
    if (!statuses.includes(query.status)) throw new AppError("Invalid salary advance status", 400);
    filter.status = query.status;
  }
  if (query.employee && !ownOnly) filter.employee = query.employee;
  return PayrollAdvance.find(filter)
    .populate("employee", "name employeeId role")
    .populate("manager", "name role")
    .populate("managerForwardedBy", "name role")
    .populate("approvedBy", "name role")
    .populate("rejectedBy", "name role")
    .populate("paidBy", "name role")
    .populate("journalEntry", "entryNumber status")
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(query.limit) || 100, 200));
};

const findPayrollAdvance = async (advanceId) => {
  if (!mongoose.isValidObjectId(advanceId)) throw new AppError("Salary advance request not found", 404);
  const advance = await PayrollAdvance.findById(advanceId);
  if (!advance) throw new AppError("Salary advance request not found", 404);
  return advance;
};

export const forwardPayrollAdvance = async (advanceId, body = {}, actor) => {
  const advance = await findPayrollAdvance(advanceId);
  if (String(advance.manager) !== String(actor._id)) {
    throw new AppError("Only the employee's direct manager can forward this request", 403);
  }
  if (advance.status !== "pending-manager") throw new AppError("Only requests awaiting manager review can be forwarded", 409);
  const managerComment = String(body.comment || "").trim().slice(0, 2000);
  const updated = await PayrollAdvance.findOneAndUpdate(
    { _id: advance._id, manager: actor._id, status: "pending-manager" },
    { $set: { status: "pending-admin", managerForwardedBy: actor._id, managerForwardedAt: new Date(), managerComment } },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) throw new AppError("Salary advance request has already been reviewed", 409);
  const admins = await User.find({
    $or: [{ role: "admin" }, { roles: "admin" }],
    status: "active",
    isBlocked: false,
  }).select("_id");
  for (const admin of admins) {
    await createNotification({
      user: admin._id,
      title: "Salary advance awaiting approval",
      message: `A manager forwarded a ${advance.currency} ${advance.amount.toFixed(2)} salary advance request.`,
      type: "info",
      relatedId: advance._id,
      relatedModel: "PayrollAdvance",
      url: "/staff/payroll-advances",
    }, actor);
  }
  await auditLog({
    user: actor,
    action: "payroll-advance.request.forward",
    entity: "PayrollAdvance",
    entityId: advance._id,
    changes: { previousStatus: advance.status, status: updated.status, managerComment },
  });
  return updated;
};

export const reviewPayrollAdvance = async (advanceId, body = {}, actor) => {
  if (!actorRoles(actor).has("admin")) throw new AppError("Only an admin can approve or reject salary advances", 403);
  const decision = String(body.decision || "");
  if (!["approve", "reject"].includes(decision)) throw new AppError("Decision must be approve or reject", 400);
  const comment = String(body.comment || "").trim().slice(0, 2000);
  if (decision === "reject" && !comment) throw new AppError("A reason is required when rejecting an advance", 400);
  const advance = await findPayrollAdvance(advanceId);
  if (advance.status !== "pending-admin") throw new AppError("Only requests awaiting admin approval can be reviewed", 409);

  const now = new Date();
  const update = decision === "approve"
    ? { status: "pending-accountant", approvedBy: actor._id, approvedAt: now, adminComment: comment }
    : { status: "rejected", rejectedBy: actor._id, rejectedAt: now, rejectionReason: comment };
  const updated = await PayrollAdvance.findOneAndUpdate(
    { _id: advance._id, status: "pending-admin" },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) throw new AppError("Salary advance request has already been reviewed", 409);

  if (decision === "approve") {
    const accountants = await User.find({
      $and: [
        { $or: [{ role: "accountant" }, { roles: "accountant" }] },
        { company: advance.company, status: "active", isBlocked: false },
      ],
    }).select("_id");
    for (const accountant of accountants) {
      await createNotification({
        user: accountant._id,
        title: "Salary advance ready for payment",
        message: `An approved ${advance.currency} ${advance.amount.toFixed(2)} salary advance is awaiting disbursement.`,
        type: "info",
        relatedId: advance._id,
        relatedModel: "PayrollAdvance",
        url: "/staff/payroll-advances",
      }, actor);
    }
  }
  await auditLog({
    user: actor,
    action: `payroll-advance.request.${decision}`,
    entity: "PayrollAdvance",
    entityId: advance._id,
    changes: { employee: advance.employee, previousStatus: advance.status, status: updated.status, comment },
  });
  return updated;
};

export const payPayrollAdvance = async (advanceId, body = {}, actor) => {
  if (!actorRoles(actor).has("accountant")) {
    throw new AppError("Only an accountant can record a salary advance payment", 403);
  }
  const advance = await findPayrollAdvance(advanceId);
  if (String(advance.company) !== String(actor.company || "")) {
    throw new AppError("Salary advance is outside your company", 403);
  }
  if (advance.status !== "pending-accountant") {
    throw new AppError("Only approved requests awaiting payment can be paid", 409);
  }
  const paymentReference = String(body.paymentReference || "").trim().slice(0, 120);
  const paidAt = new Date();
  const paid = await withTransaction(async (session) => {
    const current = await withSession(PayrollAdvance.findById(advance._id), session);
    if (!current || current.status !== "pending-accountant") {
      throw new AppError("Salary advance is no longer awaiting payment", 409);
    }
    let recoveryPeriod = nextCalendarPayrollPeriod(paidAt);
    if (recoveryPeriod < current.recoveryPeriod) recoveryPeriod = current.recoveryPeriod;
    while (await withSession(Payroll.exists({ employee: current.employee, period: recoveryPeriod }), session)) {
      recoveryPeriod = nextPayrollPeriod(recoveryPeriod);
    }
    const journal = await postOperationalJournal({
      company: current.company,
      currency: current.currency,
      entryNumber: `AUTO-ADVANCE-${current._id}`,
      entryDate: paidAt,
      description: `Salary advance disbursement for ${current.employee}`,
      sourceType: "PayrollAdvance",
      sourceId: current._id,
      sourceEvent: "disbursement",
      actor,
      session,
      lines: [
        { account: "employeeAdvancesReceivable", debit: current.amount },
        { account: "cash", credit: current.amount },
      ],
    });
    current.status = "paid";
    current.paidBy = actor._id;
    current.paidAt = paidAt;
    current.paidAmount = current.amount;
    current.paymentReference = paymentReference;
    current.recoveryPeriod = recoveryPeriod;
    current.journalEntry = journal._id;
    await current.save(session ? { session } : {});
    return current;
  });
  await auditLog({
    user: actor,
    action: "payroll-advance.payment.record",
    entity: "PayrollAdvance",
    entityId: paid._id,
    changes: { amount: paid.amount, currency: paid.currency, recoveryPeriod: paid.recoveryPeriod, paymentReference },
  });
  return paid;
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
  const existing = await Attendance.findOne({ employee: actor._id, workDate });
  if (!existing) throw new AppError("Check in before checking out", 409);
  if (existing.checkOutAt) throw new AppError("Attendance is already checked out", 409);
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
    { upsert: true, returnDocument: "after", runValidators: true },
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

const PAYROLL_ACCESS_ROLES = new Set(["admin", "business-owner", "accountant"]);
const payrollForRole = (payroll, role) => {
  if (role === "admin") return payroll;
  const record = typeof payroll.toObject === "function" ? payroll.toObject() : { ...payroll };
  delete record.generatedAt;
  delete record.createdAt;
  delete record.updatedAt;
  return record;
};

const payrollWithoutAdvanceDetails = (payroll) => {
  const record = typeof payroll.toObject === "function" ? payroll.toObject() : { ...payroll };
  delete record.salaryAdvanceDeductions;
  record.deductions = (record.deductions || []).filter((item) => item.name !== "Salary advance");
  return record;
};

const normalizeComponents = (items = []) => items.map((item) => ({
  name: String(item.name).trim(),
  amount: money(item.amount),
}));

export const generatePayroll = async (body, actor) => {
  const { period, employeeId } = body;
  validatePeriod(period);
  const role = normalizeRole(actor.role);
  if (!PAYROLL_ACCESS_ROLES.has(role)) {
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
      const regularDeductions = money(configuredDeductions + attendanceDeductions);
      let payroll = await Payroll.findOne({ employee: employee._id, period }).session(session);
      if (payroll && payroll.status !== "generated") {
        payslips.push(payroll);
        continue;
      }

      if (payroll) {
        for (const allocation of payroll.salaryAdvanceDeductions || []) {
          const previousAdvance = await PayrollAdvance.findById(allocation.advance).session(session);
          if (!previousAdvance) throw new AppError("A payroll advance linked to this payslip is missing", 409);
          previousAdvance.reservedAmount = money(Math.max(0, previousAdvance.reservedAmount - allocation.amount));
          await previousAdvance.save({ session });
        }
      }

      const currency = String(profile.currency || "BDT").toUpperCase();
      const salaryAdvanceDeductions = [];
      let remainingNetSalary = money(Math.max(0, grossSalary - regularDeductions));
      const advances = await PayrollAdvance.find({
        employee: employee._id,
        company: companyId,
        status: "paid",
        currency,
        recoveryPeriod: { $lte: period },
      }).session(session).sort({ paidAt: 1, createdAt: 1 });
      for (const advance of advances) {
        const outstanding = money(advance.paidAmount - advance.repaidAmount - advance.reservedAmount);
        const deductionAmount = money(Math.min(Math.max(0, outstanding), remainingNetSalary));
        if (deductionAmount <= 0) continue;
        advance.reservedAmount = money(advance.reservedAmount + deductionAmount);
        await advance.save({ session });
        salaryAdvanceDeductions.push({ advance: advance._id, amount: deductionAmount });
        remainingNetSalary = money(remainingNetSalary - deductionAmount);
        if (remainingNetSalary <= 0) break;
      }
      const salaryAdvanceDeduction = money(salaryAdvanceDeductions.reduce((sum, item) => sum + item.amount, 0));
      const payrollDeductions = salaryAdvanceDeduction > 0
        ? [...deductions, { name: "Salary advance", amount: salaryAdvanceDeduction }]
        : deductions;
      const totalDeductions = money(regularDeductions + salaryAdvanceDeduction);
      const netSalary = money(Math.max(0, grossSalary - totalDeductions));
      if (netSalary < 0) throw new AppError(`Deductions exceed gross salary for ${employee.name}`, 409);

      if (payroll) {
        payroll.set({
          currency,
          basicSalary,
          allowances,
          deductions: payrollDeductions,
          salaryAdvanceDeductions,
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
        payslips.push(payroll);
        continue;
      }

      const [created] = await Payroll.create([{
        employee: employee._id,
        company: companyId,
        period,
        currency,
        basicSalary,
        allowances,
        deductions: payrollDeductions,
        salaryAdvanceDeductions,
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
          { account: "payrollDeductionsPayable", credit: regularDeductions },
          { account: "employeeAdvancesReceivable", credit: salaryAdvanceDeduction },
        ],
      });
      created.journalEntry = journal._id;
      await created.save({ session });
      payslips.push(created);
    }
    return {
      period,
      generated: payslips.length,
      payslips: payslips.map((payroll) => payrollForRole(payroll, role)),
    };
  });
};

export const listPayroll = async (q = {}, actor, ownOnly = false) => {
  const filter = {};
  const role = normalizeRole(actor.role);
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (!PAYROLL_ACCESS_ROLES.has(role)) {
    throw new AppError("Only admin, owner, or accountant can view payroll records", 403);
  } else if (role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    filter.company = actor.company;
  } else if (q.company) {
    filter.company = q.company;
  }
  if (q.employee && !ownOnly) filter.employee = q.employee;
  if (q.period) {
    validatePeriod(q.period);
    filter.period = q.period;
  }
  let payrollQuery = Payroll.find(filter);
  if (role !== "admin") payrollQuery = payrollQuery.select("-generatedAt -createdAt -updatedAt");
  const records = await payrollQuery
    .populate("employee", "name employeeId role department")
    .populate("journalEntry", "entryNumber status")
    .sort({ period: -1, createdAt: -1 });
  const canViewAdvanceDetails = [...PAYROLL_ACCESS_ROLES].some((actorRole) => actorRoles(actor).has(actorRole));
  return ownOnly && !canViewAdvanceDetails
    ? records.map(payrollWithoutAdvanceDetails)
    : records;
};

const settlePayrollAdvances = async (payroll, session) => {
  for (const allocation of payroll.salaryAdvanceDeductions || []) {
    const advance = await withSession(PayrollAdvance.findById(allocation.advance), session);
    if (!advance || advance.status !== "paid") {
      throw new AppError("A salary advance linked to this payslip is unavailable", 409);
    }
    if (advance.reservedAmount < allocation.amount ||
        money(advance.repaidAmount + allocation.amount) > advance.paidAmount) {
      throw new AppError("Salary advance recovery no longer matches the outstanding balance", 409);
    }
    advance.reservedAmount = money(advance.reservedAmount - allocation.amount);
    advance.repaidAmount = money(advance.repaidAmount + allocation.amount);
    await advance.save(session ? { session } : {});
  }
};

export const markPayrollPaid = async (payrollId, body, actor) => {
  if (!mongoose.isValidObjectId(payrollId)) throw new AppError("Payslip not found", 404);
  const role = normalizeRole(actor.role);
  if (!PAYROLL_ACCESS_ROLES.has(role)) throw new AppError("Only admin, owner, or accountant can mark payroll paid", 403);
  const result = await withTransaction(async (session) => {
    const payroll = await withSession(Payroll.findById(payrollId), session);
    if (!payroll) throw new AppError("Payslip not found", 404);
    if (role !== "admin" && String(payroll.company) !== String(actor.company || "")) {
      throw new AppError("Payslip is outside your company", 403);
    }
    if (payroll.status === "paid") return { payroll, amount: payroll.paidAmount, changed: false };
    if (payroll.status === "void") throw new AppError("Void payslips cannot be marked paid", 409);
    const amount = body.amount === undefined ? payroll.netSalary : Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > payroll.netSalary) {
      throw new AppError("Paid amount must be between zero and the net salary", 400);
    }
    await settlePayrollAdvances(payroll, session);
    payroll.status = "paid";
    payroll.paidAt = new Date();
    payroll.paidBy = actor._id;
    payroll.paidAmount = amount;
    await payroll.save(session ? { session } : {});
    return { payroll, amount, changed: true };
  });
  if (result.changed) {
    await auditLog({
      user: actor,
      action: "payroll.paid",
      entity: "Payroll",
      entityId: result.payroll._id,
      changes: {
        period: result.payroll.period,
        employee: result.payroll.employee,
        paidAmount: result.amount,
        salaryAdvanceDeductions: result.payroll.salaryAdvanceDeductions,
      },
    });
  }
  return payrollForRole(result.payroll, role);
};

export const markPayrollPeriodPaid = async (body, actor) => {
  validatePeriod(body.period);
  const role = normalizeRole(actor.role);
  if (!PAYROLL_ACCESS_ROLES.has(role)) throw new AppError("Only admin, owner, or accountant can mark payroll paid", 403);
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
  const result = await withTransaction(async (session) => {
    const payslips = await withSession(Payroll.find(filter), session);
    let paidAmount = 0;
    for (const payroll of payslips) {
      await settlePayrollAdvances(payroll, session);
      payroll.status = "paid";
      payroll.paidAt = new Date();
      payroll.paidBy = actor._id;
      payroll.paidAmount = payroll.netSalary;
      await payroll.save(session ? { session } : {});
      paidAmount = money(paidAmount + payroll.netSalary);
    }
    return { paidCount: payslips.length, paidAmount };
  });
  await auditLog({
    user: actor,
    action: "payroll.period-paid",
    entity: "Payroll",
    changes: { period: body.period, ...result },
  });
  return { period: body.period, ...result };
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
  createPayrollAdvance,
  getPayrollAdvanceDirectReports,
  listPayrollAdvances,
  forwardPayrollAdvance,
  reviewPayrollAdvance,
  payPayrollAdvance,
};
