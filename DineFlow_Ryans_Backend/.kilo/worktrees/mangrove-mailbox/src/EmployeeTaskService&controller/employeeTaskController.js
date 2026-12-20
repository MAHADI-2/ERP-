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

export const submitTask = catchAsync(async (req, res) => {
  let result = req.body.result;
  if (typeof result === "string") {
    try {
      result = JSON.parse(result);
    } catch {
      throw new AppError("Task result must be valid JSON", 400);
    }
  }
  const attachments = (req.files || []).map((file) => ({
    name: file.originalname,
    url: file.path,
    publicId: file.filename,
    mimeType: file.mimetype,
    size: file.size,
  }));
  const task = await taskService.submitTask(req.params.id, { result, attachments }, req.user, req);
  res.json({ status: "success", data: task });
});

export const reviewTask = catchAsync(async (req, res) => {
  const task = await taskService.reviewTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const closeTask = catchAsync(async (req, res) => {
  const task = await taskService.closeTask(req.params.id, req.user, req);
  res.json({ status: "success", data: task });
});

export const assignTask = catchAsync(async (req, res) => {
  const task = await taskService.assignTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const bulkAssignTasks = catchAsync(async (req, res) => {
  const tasks = await taskService.bulkAssignTasks(req.body, req.user, req);
  res.json({ status: "success", data: tasks });
});

export const updateTaskPriority = catchAsync(async (req, res) => {
  const task = await taskService.updateTaskPriority(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const cancelTask = catchAsync(async (req, res) => {
  const task = await taskService.cancelTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data: task });
});

export const escalateTask = catchAsync(async (req, res) => {
  const task = await taskService.escalateTask(req.params.id, req.body, req.user, req);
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
