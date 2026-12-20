import catchAsync from "../utils/catchAsync.js";
import * as taskService from "./employeeTaskService.js";
import AppError from "../utils/AppError.js";

export const listTasks = catchAsync(async (req, res) => {
  const result = await taskService.listTasks(req.query, req.user);
  res.json({ status: "success", data: result });
});

export const getTask = catchAsync(async (req, res) => {
  const task = await taskService.getTask(req.params.id, req.user);
  res.json({ status: "success", data: task });
});

export const createTask = catchAsync(async (req, res) => {
  const task = await taskService.createTask(req.body, req.user, req);
  res.status(201).json({ status: "success", data: task });
});

export const updateTaskStatus = catchAsync(async (req, res) => {
  const task = await taskService.updateTaskStatus(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const assignTask = catchAsync(async (req, res) => {
  const task = await taskService.assignTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const deleteTask = catchAsync(async (req, res) => {
  await taskService.deleteTask(req.params.id, req.user, req);
  res.json({ status: "success", data: null });
});

export const getTaskStats = catchAsync(async (req, res) => {
  const stats = await taskService.getTaskStats(req.query, req.user);
  res.json({ status: "success", data: stats });
});
