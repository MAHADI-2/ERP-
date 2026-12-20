import catchAsync from "../utils/catchAsync.js";
import * as s from "./employeeService.js";

export const listEmployees = catchAsync(async (req, res) => {
  const result = await s.listEmployees(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const getEmployee = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getEmployee(req.params.id) });
});
export const createEmployee = catchAsync(async (req, res) => {
  const data = await s.createEmployee(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateEmployee = catchAsync(async (req, res) => {
  const data = await s.updateEmployee(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const toggleEmployee = catchAsync(async (req, res) => {
  const data = await s.toggleEmployee(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const deleteEmployee = catchAsync(async (req, res) => {
  await s.deleteEmployee(req.params.id, req.user, req);
  res.json({ status: "success", message: "Employee deleted" });
});
export const setEmployeeStatus = catchAsync(async (req, res) => {
  const data = await s.setEmployeeStatus(req.params.id, req.body.status, req.user, req);
  res.json({ status: "success", data });
});
export const employeePerformance = catchAsync(async (req, res) => {
  const data = await s.employeePerformance(req.params.id);
  res.json({ status: "success", data });
});
export const listAssignments = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.listAssignments(req.params.id) });
});
export const createAssignment = catchAsync(async (req, res) => {
  const data = await s.createAssignment(req.params.id, req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const endAssignment = catchAsync(async (req, res) => {
  const data = await s.endAssignment(req.params.id, req.params.assignmentId, req.user, req);
  res.json({ status: "success", data });
});
