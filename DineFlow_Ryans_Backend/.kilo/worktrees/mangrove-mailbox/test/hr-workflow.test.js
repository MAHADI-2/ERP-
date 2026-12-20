import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import User from "../src/model/User.js";
import Attendance from "../src/model/Attendance.js";
import LeaveRequest from "../src/model/LeaveRequest.js";
import Notification from "../src/model/Notification.js";
import AuditLog from "../src/model/AuditLog.js";
import Payroll from "../src/model/Payroll.js";
import PayrollAdvance from "../src/model/PayrollAdvance.js";
import JournalEntry from "../src/model/JournalEntry.js";
import {
  checkIn,
  checkOut,
  createLeaveRequest,
  listAttendance,
  listLeaveRequests,
  markAbsentForDate,
  generatePayroll,
  listPayroll,
  markPayrollPaid,
  markPayrollPeriodPaid,
  reviewLeaveRequest,
  createPayrollAdvance,
  getPayrollAdvanceDirectReports,
  listPayrollAdvances,
  forwardPayrollAdvance,
  reviewPayrollAdvance,
  payPayrollAdvance,
} from "../src/EmployeeService&controller/hrService.js";

let mongod;
let company;
let branch;
let owner;
let manager;
let employee;
let otherManager;
let otherEmployee;
let emailCounter = 0;

const createEmployee = (role, reportsTo, label) => User.create({
  name: label,
  email: `hr-workflow-${++emailCounter}@example.com`,
  password: "StrongPass123!",
  role,
  company: company._id,
  branch: branch._id,
  reportsTo: reportsTo?._id,
  isVerified: true,
  status: "active",
  isBlocked: false,
});

test("setup HR workflow fixture", async () => {
  mongod = await connectTestMongo(mongoose);
  company = await Company.create({ name: "HR Workflow Company", defaultCurrency: "BDT", isActive: true });
  const division = new mongoose.Types.ObjectId();
  const district = new mongoose.Types.ObjectId();
  branch = await Branch.create({
    company: company._id,
    name: "HR Workflow Branch",
    code: "HRW",
    address: { division, district, city: "Dhaka" },
    isActive: true,
  });
  owner = await createEmployee("business-owner", null, "HR Owner");
  manager = await createEmployee("branch-manager", owner, "Direct Manager");
  employee = await createEmployee("warehouse-operator", manager, "Team Employee");
  otherManager = await createEmployee("branch-manager", owner, "Other Manager");
  otherEmployee = await createEmployee("warehouse-operator", otherManager, "Other Employee");
});

test("leave approval is limited to the direct manager and records attendance, audit, and notice", async () => {
  const request = await createLeaveRequest(employee, {
    leaveType: "annual",
    fromDate: "2027-03-10",
    toDate: "2027-03-11",
    reason: "Family commitment",
  });

  await assert.rejects(
    reviewLeaveRequest(request._id, { decision: "approve" }, owner),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    reviewLeaveRequest(request._id, { decision: "approve" }, otherManager),
    (error) => error.statusCode === 403,
  );
  const approved = await reviewLeaveRequest(request._id, { decision: "approve" }, manager);
  assert.equal(approved.status, "approved");

  const leaveAttendance = await Attendance.find({
    employee: employee._id,
    workDate: { $gte: "2027-03-10", $lte: "2027-03-11" },
  }).sort({ workDate: 1 }).lean();
  assert.deepEqual(leaveAttendance.map((row) => row.status), ["on-leave", "on-leave"]);
  assert.ok(await Notification.exists({ user: employee._id, relatedId: request._id, title: "Leave request approved" }));
  assert.ok(await AuditLog.exists({ action: "leave.request.approve", entityId: request._id }));
});

test("rejected leave notifies the employee with the manager's comment", async () => {
  const request = await createLeaveRequest(otherEmployee, {
    leaveType: "sick",
    fromDate: "2027-03-20",
    toDate: "2027-03-20",
    reason: "Medical appointment",
  });
  await assert.rejects(
    reviewLeaveRequest(request._id, { decision: "reject" }, otherManager),
    (error) => error.statusCode === 400,
  );
  const rejected = await reviewLeaveRequest(
    request._id,
    { decision: "reject", comment: "Please submit the clinic note." },
    otherManager,
  );
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.reviewComment, "Please submit the clinic note.");
  assert.ok(await Notification.exists({
    user: otherEmployee._id,
    relatedId: request._id,
    message: /clinic note/,
  }));
});

test("late check-in and early check-out require reasons and store their statuses", async () => {
  const checkInTime = new Date("2027-04-05T04:30:00.000Z");
  await assert.rejects(checkIn(employee, {}, checkInTime), (error) => error.statusCode === 400);
  const late = await checkIn(employee, { reason: "Bus delay" }, checkInTime);
  assert.equal(late.status, "late");
  assert.equal(late.checkInNote, "Bus delay");

  const checkOutTime = new Date("2027-04-05T10:00:00.000Z");
  await assert.rejects(checkOut(employee, {}, checkOutTime), (error) => error.statusCode === 400);
  const early = await checkOut(employee, { reason: "Medical appointment" }, checkOutTime);
  assert.equal(early.status, "early-left");
  assert.equal(early.checkOutNote, "Medical appointment");
});

test("Super Admin can check in and check out with a selected company", async () => {
  const superAdmin = await User.create({
    name: "Attendance Super Admin",
    email: `attendance-admin-${++emailCounter}@example.com`,
    password: "StrongPass123!",
    role: "admin",
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const checkInRecord = await checkIn(
    superAdmin,
    { company: company._id, reason: "Admin check-in" },
    new Date("2027-04-07T03:00:00.000Z"),
  );
  assert.equal(String(checkInRecord.company), String(company._id));
  const checkOutRecord = await checkOut(
    superAdmin,
    { company: company._id, reason: "Admin check-out" },
    new Date("2027-04-07T11:00:00.000Z"),
  );
  assert.ok(checkOutRecord.checkOutAt);
});

test("approved leave supersedes a same-day attendance record and marks it on leave", async () => {
  await Attendance.updateOne(
    { employee: employee._id, workDate: "2027-04-05" },
    {
      $set: { status: "present", checkInAt: new Date("2027-04-05T03:30:00.000Z") },
      $setOnInsert: { company: company._id, branch: branch._id },
    },
    { upsert: true },
  );
  const leave = await createLeaveRequest(employee, {
    leaveType: "casual",
    fromDate: "2027-04-05",
    toDate: "2027-04-05",
    reason: "Approved leave supersedes the recorded check-in",
  });
  const approved = await reviewLeaveRequest(leave._id, { decision: "approve" }, manager);
  assert.equal(approved.status, "approved");
  const attendance = await Attendance.findOne({ employee: employee._id, workDate: "2027-04-05" });
  assert.equal(attendance.status, "on-leave");
});

test("end-of-day absence marking preserves approved leave and is idempotent", async () => {
  const leave = await createLeaveRequest(employee, {
    leaveType: "casual",
    fromDate: "2027-04-06",
    toDate: "2027-04-06",
    reason: "Personal appointment",
  });
  await reviewLeaveRequest(leave._id, { decision: "approve" }, manager);

  const first = await markAbsentForDate("2027-04-06", company._id);
  const second = await markAbsentForDate("2027-04-06", company._id);
  assert.ok(first.marked > 0);
  assert.equal(second.marked, 0);
  assert.equal((await Attendance.findOne({ employee: employee._id, workDate: "2027-04-06" })).status, "on-leave");
  assert.equal((await Attendance.findOne({ employee: otherEmployee._id, workDate: "2027-04-06" })).status, "absent");
});

test("employees can list only their own attendance and leave", async () => {
  const ownAttendance = await listAttendance({}, employee, true);
  const ownLeave = await listLeaveRequests({}, employee, true);
  assert.ok(ownAttendance.items.every((row) => String(row.employee._id || row.employee) === String(employee._id)));
  assert.ok(ownLeave.every((row) => String(row.employee._id || row.employee) === String(employee._id)));
});

test("monthly payroll applies three-late rule and Paid-all reports a real total", async () => {
  await User.findByIdAndUpdate(employee._id, {
    $set: {
      payrollProfile: {
        basicSalary: 30000,
        currency: "BDT",
        allowances: [],
        deductions: [],
      },
    },
  });
  await Attendance.deleteMany({ employee: employee._id, workDate: { $gte: "2027-05-01", $lte: "2027-05-31" } });
  await Attendance.create([
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-01", status: "present", checkInAt: new Date("2027-05-01T03:00:00Z") },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-02", status: "late", lateMinutes: 20 },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-03", status: "late", lateMinutes: 20 },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-04", status: "late", lateMinutes: 20 },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-05", status: "absent", absenceReason: "No check-in" },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-05-06", status: "on-leave" },
  ]);

  const result = await generatePayroll({ period: "2027-05", employeeId: employee._id }, owner);
  assert.equal(result.payslips[0].generatedAt, undefined);
  assert.equal(result.payslips[0].createdAt, undefined);
  assert.equal(result.payslips[0].updatedAt, undefined);
  const payroll = await Payroll.findById(result.payslips[0]._id);
  assert.ok(payroll.generatedAt instanceof Date);
  assert.equal(payroll.presentDays, 1);
  assert.equal(payroll.lateDays, 3);
  assert.equal(payroll.lateDeductionDays, 1);
  assert.equal(payroll.absentDays, 1);
  assert.equal(payroll.leaveDays, 1);
  assert.equal(payroll.payableDays, 4);
  assert.equal(payroll.calendarDays, 31);
  assert.ok(payroll.dailySalary > 0);
  assert.ok(payroll.presentEarning > 0);
  assert.ok(payroll.lateEarning > 0);
  assert.equal(payroll.leaveEarning, 0);
  assert.ok(payroll.leaveDeductionAmount > 0);
  assert.ok(payroll.absentDeduction > 0);
  assert.ok(payroll.lateDeductionAmount > 0);
  assert.ok(payroll.leaveDeductionAmount > 0);
  assert.equal(
    payroll.netSalary,
    Math.round((30000 - payroll.totalDeductions + Number.EPSILON) * 100) / 100,
  );
  assert.equal(payroll.status, "generated");

  const paid = await markPayrollPaid(payroll._id, { amount: payroll.netSalary }, owner);
  assert.equal(paid.status, "paid");
  assert.equal(paid.paidAmount, payroll.netSalary);
  assert.ok(paid.paidAt instanceof Date);
  assert.equal(paid.generatedAt, undefined);
  assert.equal(paid.createdAt, undefined);
  assert.equal(paid.updatedAt, undefined);

  const ownerRecords = await listPayroll({ period: "2027-05" }, owner);
  assert.equal(ownerRecords[0].generatedAt, undefined);
  assert.equal(ownerRecords[0].createdAt, undefined);
  assert.equal(ownerRecords[0].updatedAt, undefined);
  assert.ok(ownerRecords[0].paidAt instanceof Date);
  const ownRecords = await listPayroll({ period: "2027-05" }, employee, true);
  assert.equal(ownRecords[0].generatedAt, undefined);
  await assert.rejects(listPayroll({ period: "2027-05" }, manager), (error) => error.statusCode === 403);

  const accountant = await createEmployee("accountant", owner, "Payroll Accountant");
  const accountantRecords = await listPayroll({ period: "2027-05" }, accountant);
  assert.equal(accountantRecords.length, 1);
  assert.equal(accountantRecords[0].generatedAt, undefined);
  assert.equal(accountantRecords[0].createdAt, undefined);
  assert.equal(accountantRecords[0].updatedAt, undefined);

  const payrollAdmin = await createEmployee("admin", null, "Payroll Admin");
  const adminRecords = await listPayroll({ period: "2027-05", company: company._id }, payrollAdmin);
  assert.ok(adminRecords[0].generatedAt instanceof Date);
  assert.ok(adminRecords[0].createdAt instanceof Date);

  const periodPaid = await markPayrollPeriodPaid({ period: "2027-05" }, owner);
  assert.equal(periodPaid.paidCount, 0);
});

test("salary advance requires manager and admin approvals, records payment, and carries recovery forward", async () => {
  await User.findByIdAndUpdate(employee._id, {
    $set: {
      payrollProfile: {
        basicSalary: 10000,
        currency: "BDT",
        allowances: [],
        deductions: [],
      },
    },
  });
  await User.findByIdAndUpdate(otherEmployee._id, {
    $set: { payrollProfile: { basicSalary: 10000, currency: "BDT", allowances: [], deductions: [] } },
  });
  await assert.rejects(
    createPayrollAdvance(employee, { employeeId: employee._id, amount: 15000, reason: "Direct employee request" }),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    createPayrollAdvance(otherManager, { employeeId: employee._id, amount: 15000, reason: "Cross-team request" }),
    (error) => error.statusCode === 403,
  );
  const directReports = await getPayrollAdvanceDirectReports(manager);
  assert.ok(directReports.some((item) => item._id.toString() === employee._id.toString()));

  const request = await createPayrollAdvance(manager, {
    employeeId: employee._id,
    amount: 15000,
    reason: "Urgent family medical expense reported to manager",
  });
  assert.equal(request.status, "pending-admin");
  assert.equal(String(request.manager), String(manager._id));
  assert.ok(await Notification.exists({
    relatedId: request._id,
    title: "Salary advance awaiting approval",
  }));
  assert.equal(await Notification.exists({ user: employee._id, relatedId: request._id }), null);
  await assert.rejects(
    listPayrollAdvances({}, employee, true),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    listPayrollAdvances({}, manager),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    listPayrollAdvances({}, otherManager),
    (error) => error.statusCode === 403,
  );

  await assert.rejects(
    forwardPayrollAdvance(request._id, {}, owner),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    forwardPayrollAdvance(request._id, {}, otherManager),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    forwardPayrollAdvance(request._id, {}, manager),
    (error) => error.statusCode === 409,
  );

  const admin = await createEmployee("admin", null, "Advance Admin");
  assert.ok((await listPayrollAdvances({}, admin)).some((item) => item._id.toString() === request._id.toString()));
  const companyRecords = await listPayrollAdvances({}, owner);
  assert.ok(companyRecords.some((item) => item._id.toString() === request._id.toString()));
  await assert.rejects(
    listPayrollAdvances({ employee: otherEmployee._id }, employee, true),
    (error) => error.statusCode === 403,
  );
  await assert.rejects(
    reviewPayrollAdvance(request._id, { decision: "approve" }, owner),
    (error) => error.statusCode === 403,
  );
  const rejectedRequest = await createPayrollAdvance(otherManager, {
    employeeId: otherEmployee._id,
    amount: 2500,
    reason: "Unexpected travel expense reported to manager",
  });
  await assert.rejects(
    reviewPayrollAdvance(rejectedRequest._id, { decision: "reject" }, admin),
    (error) => error.statusCode === 400,
  );
  const rejected = await reviewPayrollAdvance(
    rejectedRequest._id,
    { decision: "reject", comment: "Please submit this request through the expense process." },
    admin,
  );
  assert.equal(rejected.status, "rejected");
  assert.equal(await Notification.exists({
    user: otherEmployee._id,
    relatedId: rejectedRequest._id,
  }), null);

  const approved = await reviewPayrollAdvance(request._id, { decision: "approve" }, admin);
  assert.equal(approved.status, "pending-accountant");

  const accountant = await createEmployee("warehouse-operator", owner, "Advance Accountant");
  accountant.roles = ["accountant"];
  await accountant.save();
  assert.ok((await listPayrollAdvances({}, accountant)).some((item) => item._id.toString() === request._id.toString()));
  await assert.rejects(
    payPayrollAdvance(request._id, {}, admin),
    (error) => error.statusCode === 403,
  );
  const paidAdvance = await payPayrollAdvance(request._id, { paymentReference: "BANK-ADV-001" }, accountant);
  assert.equal(paidAdvance.status, "paid");
  assert.equal(paidAdvance.paidAmount, 15000);
  assert.equal(paidAdvance.paymentReference, "BANK-ADV-001");
  const advanceJournal = await JournalEntry.findById(paidAdvance.journalEntry);
  assert.equal(advanceJournal.status, "posted");
  assert.equal(advanceJournal.totalDebit, 15000);
  assert.equal(advanceJournal.totalCredit, 15000);

  await PayrollAdvance.updateOne({ _id: paidAdvance._id }, { $set: { recoveryPeriod: "2027-07" } });
  const july = await generatePayroll({ period: "2027-07", employeeId: employee._id }, owner);
  const julyPayroll = await Payroll.findById(july.payslips[0]._id);
  assert.equal(julyPayroll.totalDeductions, 10000);
  assert.equal(julyPayroll.netSalary, 0);
  assert.deepEqual(julyPayroll.salaryAdvanceDeductions.map((item) => item.amount), [10000]);
  assert.ok(julyPayroll.deductions.some((item) => item.name === "Salary advance" && item.amount === 10000));
  const employeeJulyPayslip = await listPayroll({ period: "2027-07" }, employee, true);
  assert.equal(employeeJulyPayslip[0].salaryAdvanceDeductions, undefined);
  assert.ok(employeeJulyPayslip[0].deductions.every((item) => item.name !== "Salary advance"));
  const adminJulyPayslip = await listPayroll({ period: "2027-07" }, admin);
  assert.equal(adminJulyPayslip[0].salaryAdvanceDeductions[0].amount, 10000);
  await markPayrollPaid(julyPayroll._id, { amount: 0 }, owner);
  let outstanding = await PayrollAdvance.findById(paidAdvance._id);
  assert.equal(outstanding.repaidAmount, 10000);
  assert.equal(outstanding.reservedAmount, 0);

  const august = await generatePayroll({ period: "2027-08", employeeId: employee._id }, owner);
  const augustPayroll = await Payroll.findById(august.payslips[0]._id);
  assert.equal(augustPayroll.totalDeductions, 5000);
  assert.equal(augustPayroll.netSalary, 5000);
  assert.deepEqual(augustPayroll.salaryAdvanceDeductions.map((item) => item.amount), [5000]);
  await markPayrollPaid(augustPayroll._id, { amount: augustPayroll.netSalary }, owner);
  outstanding = await PayrollAdvance.findById(paidAdvance._id);
  assert.equal(outstanding.repaidAmount, 15000);
  assert.equal(outstanding.reservedAmount, 0);
});

test("Admin can list monthly attendance history for all employees in a company", async () => {
  const superAdmin = await User.create({
    name: "Attendance Sheet Admin",
    email: `attendance-sheet-admin-${++emailCounter}@example.com`,
    password: "StrongPass123!",
    role: "admin",
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  await Attendance.create([
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-06-01", status: "present", checkInAt: new Date("2027-06-01T03:00:00Z") },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-06-02", status: "late", lateMinutes: 25 },
    { employee: employee._id, company: company._id, branch: branch._id, workDate: "2027-06-03", status: "absent", absenceReason: "No check-in" },
  ]);
  const sheet = await listAttendance({
    company: company._id,
    employee: employee._id,
    fromDate: "2027-06-01",
    toDate: "2027-06-30",
  }, superAdmin);
  assert.equal(sheet.total, 3);
  assert.deepEqual(sheet.items.map((row) => row.status).sort(), ["absent", "late", "present"]);
});

test("Super Admin can generate payroll for a selected company", async () => {
  const superAdmin = await User.create({
    name: "Super Admin",
    email: `hr-super-admin-${++emailCounter}@example.com`,
    password: "StrongPass123!",
    role: "admin",
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const secondCompany = await Company.create({
    name: "Payroll Second Company",
    defaultCurrency: "BDT",
    isActive: true,
  });
  await User.findByIdAndUpdate(employee._id, {
    $set: { company: secondCompany._id },
  });
  await User.findByIdAndUpdate(owner._id, {
    $set: { payrollProfile: { basicSalary: 25000, currency: "BDT", allowances: [], deductions: [] } },
  });
  const result = await generatePayroll(
    { period: "2027-06", company: secondCompany._id },
    superAdmin,
  );
  assert.equal(result.period, "2027-06");
  assert.ok(result.generated >= 1);
  const periodPaid = await markPayrollPeriodPaid(
    { period: "2027-06", company: secondCompany._id },
    superAdmin,
  );
  assert.ok(periodPaid.paidCount >= 1);
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
