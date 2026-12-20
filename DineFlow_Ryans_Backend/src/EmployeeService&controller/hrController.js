import catchAsync from "../utils/catchAsync.js";
import * as hrService from "./hrService.js";

export const checkIn = catchAsync(async (req, res) => {
  const data = await hrService.checkIn(req.user, req.body);
  res.status(201).json({ status: "success", data });
});

export const checkOut = catchAsync(async (req, res) => {
  const data = await hrService.checkOut(req.user, req.body);
  res.json({ status: "success", data });
});

export const listAttendance = catchAsync(async (req, res) => {
  const data = await hrService.listAttendance(req.query, req.user);
  res.json({ status: "success", data });
});

export const myAttendance = catchAsync(async (req, res) => {
  const data = await hrService.listAttendance(req.query, req.user, true);
  res.json({ status: "success", data });
});

export const createLeaveRequest = catchAsync(async (req, res) => {
  const data = await hrService.createLeaveRequest(req.user, req.body);
  res.status(201).json({ status: "success", data });
});

export const myLeaveRequests = catchAsync(async (req, res) => {
  const data = await hrService.listLeaveRequests(req.query, req.user, true);
  res.json({ status: "success", data });
});

export const teamLeaveRequests = catchAsync(async (req, res) => {
  const data = await hrService.listLeaveRequests(req.query, req.user);
  res.json({ status: "success", data });
});

export const reviewLeaveRequest = catchAsync(async (req, res) => {
  const data = await hrService.reviewLeaveRequest(req.params.id, req.body, req.user);
  res.json({ status: "success", data });
});

export const myLeaveBalances = catchAsync(async (req, res) => {
  const data = await hrService.getLeaveBalances(req.user._id, req.query.year, req.user, true);
  res.json({ status: "success", data });
});

export const setLeaveBalance = catchAsync(async (req, res) => {
  const data = await hrService.setLeaveBalance(req.params.employeeId, req.body, req.user);
  res.json({ status: "success", data });
});

export const setAttendancePolicy = catchAsync(async (req, res) => {
  const data = await hrService.setAttendancePolicy(req.body, req.user);
  res.json({ status: "success", data });
});

export const generatePayroll = catchAsync(async (req, res) => {
  const data = await hrService.generatePayroll(req.body, req.user);
  res.status(201).json({ status: "success", data });
});

export const listPayroll = catchAsync(async (req, res) => {
  const data = await hrService.listPayroll(req.query, req.user);
  res.json({ status: "success", data });
});

export const markPayrollPaid = catchAsync(async (req, res) => {
  const data = await hrService.markPayrollPaid(req.params.id, req.body, req.user);
  res.json({ status: "success", data });
});

export const markPayrollPeriodPaid = catchAsync(async (req, res) => {
  const data = await hrService.markPayrollPeriodPaid(req.body, req.user);
  res.json({ status: "success", data });
});

export const myPayslips = catchAsync(async (req, res) => {
  const data = await hrService.listPayroll(req.query, req.user, true);
  res.json({ status: "success", data });
});

export const createPayrollAdvance = catchAsync(async (req, res) => {
  const data = await hrService.createPayrollAdvance(req.user, req.body);
  res.status(201).json({ status: "success", data });
});

export const payrollAdvanceDirectReports = catchAsync(async (req, res) => {
  const data = await hrService.getPayrollAdvanceDirectReports(req.user);
  res.json({ status: "success", data });
});

export const myPayrollAdvances = catchAsync(async (req, res) => {
  const data = await hrService.listPayrollAdvances(req.query, req.user, true);
  res.json({ status: "success", data });
});

export const teamPayrollAdvances = catchAsync(async (req, res) => {
  const data = await hrService.listPayrollAdvances(req.query, req.user);
  res.json({ status: "success", data });
});

export const forwardPayrollAdvance = catchAsync(async (req, res) => {
  const data = await hrService.forwardPayrollAdvance(req.params.id, req.body, req.user);
  res.json({ status: "success", data });
});

export const reviewPayrollAdvance = catchAsync(async (req, res) => {
  const data = await hrService.reviewPayrollAdvance(req.params.id, req.body, req.user);
  res.json({ status: "success", data });
});

export const payPayrollAdvance = catchAsync(async (req, res) => {
  const data = await hrService.payPayrollAdvance(req.params.id, req.body, req.user);
  res.json({ status: "success", data });
});
