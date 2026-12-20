import catchAsync from "../utils/catchAsync.js";
import * as s from "./customerTaskService.js";

export const listCustomerTasks = catchAsync(async (req, res) => {
  const result = await s.listCustomerTasks(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createCustomerTask = catchAsync(async (req, res) => {
  const data = await s.createCustomerTask(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getCustomerTask = catchAsync(async (req, res) => {
  const task = await s.getCustomerTask(req.params.id);
  const role = String(req.user?.role || "").toLowerCase();
  const isManager = ["branch-manager", "operations-manager", "admin", "business-owner"].includes(role);
  if (!isManager && String(task.assignedTo) !== String(req.user._id)) {
    return res.status(403).json({ status: "error", message: "Not authorized to view this follow-up" });
  }
  res.json({ status: "success", data: task });
});
export const updateCustomerTask = catchAsync(async (req, res) => {
  const data = await s.updateCustomerTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCustomerTask = catchAsync(async (req, res) => {
  await s.deleteCustomerTask(req.params.id, req.user, req);
  res.json({ status: "success", message: "Customer task deleted" });
});
export const markCustomerTaskCompleted = catchAsync(async (req, res) => {
  const data = await s.markCustomerTaskCompleted(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
