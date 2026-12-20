import Attendance from "../model/Attendance.js";
import Payroll from "../model/Payroll.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import { OFFICIAL_EMPLOYEE_ROLES } from "../utils/employeeRoles.js";

const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const todayUtc = () => new Date().toISOString().slice(0, 10);

const assertCompanyAccess = (company, actor) => {
  if (actor.role !== "admin" && String(actor.company || "") !== String(company)) {
    throw new AppError("Not authorized for this company", 403);
  }
};

const requireEmployee = async (id, session = null) => {
  let query = User.findById(id);
  if (session) query = query.session(session);
  const employee = await query;
  if (!employee?.isEmployee() || !employee.isActiveStatus()) {
    throw new AppError("An active employee account is required", 403);
  }
  if (!employee.company) throw new AppError("Employee must be assigned to a company", 409);
  return employee;
};

export const checkIn = async (actor, body = {}) => {
  const employee = await requireEmployee(actor._id);
  const workDate = todayUtc();
  const existing = await Attendance.findOne({ employee: employee._id, workDate });
  if (existing) throw new AppError("Attendance already has a check-in for today", 409);
  try {
    const [attendance] = await Attendance.create([{
      employee: employee._id,
      company: employee.company,
      branch: employee.branch,
      workDate,
      checkInAt: new Date(),
      checkInNote: body.note || "",
    }]);
    return attendance;
  } catch (error) {
    if (error?.code === 11000) throw new AppError("Attendance already has a check-in for today", 409);
    throw error;
  }
};

export const checkOut = async (actor, body = {}) => {
  const workDate = todayUtc();
  const attendance = await Attendance.findOneAndUpdate(
    { employee: actor._id, workDate, checkOutAt: { $exists: false } },
    { $set: { checkOutAt: new Date(), checkOutNote: body.note || "" } },
    { returnDocument: "after", runValidators: true },
  );
  if (attendance) return attendance;
  const existing = await Attendance.exists({ employee: actor._id, workDate });
  if (!existing) throw new AppError("Check in before checking out", 409);
  throw new AppError("Attendance is already checked out", 409);
};

export const listAttendance = async (q = {}, actor, ownOnly = false) => {
  const filter = {};
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (actor.role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    filter.company = actor.company;
  } else if (q.company) {
    filter.company = q.company;
  }
  if (q.employee) filter.employee = q.employee;
  if (q.workDate) filter.workDate = q.workDate;
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(parseInt(q.limit, 10) || 50, 100);
  const [items, total] = await Promise.all([
    Attendance.find(filter).populate("employee", "name employeeId role").sort({ workDate: -1, checkInAt: -1 }).skip((page - 1) * limit).limit(limit),
    Attendance.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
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
      let payroll = await Payroll.findOne({ employee: employee._id, period }).session(session);
      if (payroll) {
        payslips.push(payroll);
        continue;
      }
      const profile = employee.payrollProfile || {};
      const basicSalary = money(profile.basicSalary);
      const allowances = normalizeComponents(profile.allowances || []);
      const deductions = normalizeComponents(profile.deductions || []);
      const grossSalary = money(basicSalary + allowances.reduce((sum, item) => sum + item.amount, 0));
      const totalDeductions = money(deductions.reduce((sum, item) => sum + item.amount, 0));
      const netSalary = money(grossSalary - totalDeductions);
      if (netSalary < 0) throw new AppError(`Deductions exceed gross salary for ${employee.name}`, 409);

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
  if (ownOnly) {
    filter.employee = actor._id;
  } else if (actor.role !== "admin") {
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

export default { checkIn, checkOut, listAttendance, generatePayroll, listPayroll };
