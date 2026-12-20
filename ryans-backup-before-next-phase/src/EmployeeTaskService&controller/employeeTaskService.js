import mongoose from "mongoose";
import EmployeeTask from "../model/EmployeeTask.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";

const taskSeq = async () => {
  const count = await EmployeeTask.countDocuments();
  return "TASK-" + String(count + 1).padStart(6, "0");
};

const ALLOWED_TRANSITIONS = {
  pending: ["assigned", "cancelled"],
  assigned: ["in-progress", "rejected", "cancelled"],
  "in-progress": ["completed", "rejected", "cancelled", "escalated"],
  completed: [],
  rejected: [],
  cancelled: [],
  escalated: ["in-progress", "completed", "cancelled"],
};

const getTaskVisibilityFilter = async (user) => {
  if (!user || !user.isEmployee() || user.role === "admin" || user.role === "business-owner") {
    return null;
  }

  const warehouseIds = await getAssignedWarehouseIds(user);
  const visibleTasks = [
    { assignedTo: user._id },
    { assignedBy: user._id },
  ];
  if (warehouseIds.length) visibleTasks.unshift({ warehouse: { $in: warehouseIds } });
  return { $or: visibleTasks };
};

export const listTasks = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.taskType) filter.taskType = q.taskType;
  if (q.priority) filter.priority = q.priority;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (q.company) filter.company = q.company;
  if (q.branch) filter.branch = q.branch;
  if (q.warehouse) filter.warehouse = q.warehouse;

  const visibilityFilter = await getTaskVisibilityFilter(user);
  if (visibilityFilter) filter.$and = [visibilityFilter];

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const sortField = q.sort || "createdAt";
  const sortDir = q.order === "asc" ? 1 : -1;
  const [items, total] = await Promise.all([
    EmployeeTask.find(filter)
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("assignedTo", "name email employeeId role")
      .populate("assignedBy", "name email employeeId role")
      .populate("completedBy", "name email employeeId role")
      .populate("warehouse", "name code")
      .populate("company", "name code"),
    EmployeeTask.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getTask = async (id, user = null) => {
  const task = await EmployeeTask.findById(id)
    .populate("assignedTo", "name email employeeId role")
    .populate("assignedBy", "name email employeeId role")
    .populate("completedBy", "name email employeeId role")
    .populate("warehouse", "name code")
    .populate("company", "name code");
  if (!task) throw new AppError("Task not found", 404);
  if (user && user.isEmployee() && user.role !== "admin" && user.role !== "business-owner") {
    const assignedToId = task.assignedTo?._id || task.assignedTo;
    const assignedById = task.assignedBy?._id || task.assignedBy;
    const isAssignedToUser = String(assignedToId || "") === String(user._id);
    const isCreatedByUser = String(assignedById || "") === String(user._id);
    const ids = isAssignedToUser || isCreatedByUser ? [] : await getAssignedWarehouseIds(user);
    const warehouseId = task.warehouse?._id || task.warehouse;
    const hasWarehouseAccess = ids.some((id) => String(id) === String(warehouseId || ""));
    if (!isAssignedToUser && !isCreatedByUser && !hasWarehouseAccess) {
      throw new AppError("Not authorized to view this task", 403);
    }
  }
  return task;
};

export const createTask = async (body, actor, req = null) => {
  const {
    title, description, taskType, assignedTo, assignedToRole, company, branch, warehouse, region,
    priority, dueDate, nextAction, requiresApproval, approvalThreshold, relatedEntity,
    relatedEntityId, relatedEntityNumber, notes, idempotencyKey,
  } = body;

  if (!title) throw new AppError("Task title is required", 400);
  if (!taskType) throw new AppError("Task type is required", 400);

  // Idempotency: prevent duplicate task creation
  if (idempotencyKey) {
    const existing = await EmployeeTask.findOne({ idempotencyKey });
    if (existing) return existing;
  }

  let assignedUser = null;
  if (assignedTo) {
    assignedUser = await User.findById(assignedTo);
    if (!assignedUser) throw new AppError("Assigned employee not found", 404);
    if (!assignedUser.isEmployee()) throw new AppError("Assigned user is not an employee", 400);
    if (assignedUser.isBlocked || assignedUser.status !== "active") {
      throw new AppError("Assigned employee is not active", 400);
    }
  }

  // Validate warehouse scope for the actor
  if (warehouse && actor.isEmployee() && actor.role !== "admin") {
    const ids = await getAssignedWarehouseIds(actor);
    if (!ids.includes(String(warehouse))) {
      throw new AppError("Cannot create task for a warehouse you are not assigned to", 403);
    }
  }

  const task = await EmployeeTask.create({
    taskNumber: await taskSeq(),
    title,
    description: description || "",
    taskType,
    assignedTo: assignedUser ? assignedUser._id : null,
    assignedToName: assignedUser ? assignedUser.name : null,
    assignedToRole: assignedToRole || (assignedUser ? assignedUser.role : null),
    assignedBy: actor._id,
    assignedByName: actor.name,
    company: company || (actor.company || null),
    branch: branch || (actor.branch || null),
    warehouse: warehouse || null,
    region: region || null,
    priority: priority || "medium",
    status: assignedTo ? "assigned" : "pending",
    dueDate: dueDate ? new Date(dueDate) : null,
    nextAction: nextAction || "",
    requiresApproval: requiresApproval || false,
    approvalThreshold: approvalThreshold || 0,
    relatedEntity: relatedEntity || null,
    relatedEntityId: relatedEntityId || null,
    relatedEntityNumber: relatedEntityNumber || null,
    notes: notes || "",
    idempotencyKey: idempotencyKey || undefined,
    history: [{
      status: assignedTo ? "assigned" : "pending",
      actor: actor._id,
      actorName: actor.name,
      at: new Date(),
    }],
  });

  // Send notification to assignee
  if (assignedUser) {
    try {
      await createNotification(
        {
          user: assignedUser._id,
          title: `New Task: ${title}`,
          message: description || `You have been assigned a ${taskType} task.`,
          type: "info",
          relatedId: task._id,
          relatedModel: "EmployeeTask",
          url: `/staff/tasks/${task._id}`,
        },
        actor,
        req
      );
      task.notificationSent = true;
      task.notificationSentAt = new Date();
      await task.save();
    } catch {
      // Notification failure must not fail task creation
    }
  }

  try {
    await auditLog({
      user: actor,
      action: "employee-task.create",
      entity: "EmployeeTask",
      entityId: task._id,
      changes: { taskNumber: task.taskNumber, taskType, assignedTo, status: task.status },
      req,
    });
  } catch {
    /* ignore */
  }

  return task;
};

export const updateTaskStatus = async (id, { status, note }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);

  const allowedNext = ALLOWED_TRANSITIONS[task.status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      `Cannot move task from ${task.status} to ${status}. Allowed: ${allowedNext.join(", ") || "none"}`,
      400
    );
  }

  // Authorization: only assignee, assigner, or admin can transition
  const isAssignee = task.assignedTo && String(task.assignedTo) === String(actor._id);
  const isAssigner = String(task.assignedBy) === String(actor._id);
  if (!isAssignee && !isAssigner && actor.role !== "admin") {
    throw new AppError("Not authorized to transition this task", 403);
  }

  const previousStatus = task.status;
  task.status = status;
  if (status === "completed") {
    task.completedAt = new Date();
    task.completedBy = actor._id;
    task.completedByName = actor.name;
  }
  if (status === "rejected") {
    task.rejectionReason = note || "";
  }
  if (note) {
    task.history.push({
      status,
      note,
      actor: actor._id,
      actorName: actor.name,
      at: new Date(),
    });
  } else {
    task.history.push({ status, actor: actor._id, actorName: actor.name, at: new Date() });
  }
  await task.save();

  // Notify assigner when assignee completes/rejects
  if (isAssignee && task.assignedBy && String(task.assignedBy) !== String(actor._id)) {
    const assigner = await User.findById(task.assignedBy);
    if (assigner) {
      try {
        await createNotification(
          {
            user: assigner._id,
            title: `Task ${status}: ${task.title}`,
            message: `Task ${task.taskNumber} (${task.taskType}) has been ${status} by ${actor.name}.`,
            type: status === "completed" ? "success" : "warning",
            relatedId: task._id,
            relatedModel: "EmployeeTask",
            url: `/staff/tasks/${task._id}`,
          },
          actor,
          req
        );
      } catch {
        /* ignore */
      }
    }
  }

  try {
    await auditLog({
      user: actor,
      action: "employee-task.status.change",
      entity: "EmployeeTask",
      entityId: task._id,
      changes: { taskNumber: task.taskNumber, previousStatus, status, note },
      req,
    });
  } catch {
    /* ignore */
  }

  return task;
};

export const assignTask = async (id, { assignedTo, assignedToRole, note, dueDate }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);

  // Only assigner, admin, or business-owner can reassign
  if (actor.role !== "admin" && actor.role !== "business-owner" && String(task.assignedBy) !== String(actor._id)) {
    throw new AppError("Not authorized to reassign this task", 403);
  }

  let assignedUser = null;
  if (assignedTo) {
    assignedUser = await User.findById(assignedTo);
    if (!assignedUser || !assignedUser.isEmployee()) throw new AppError("Valid assigned employee required", 400);
    if (assignedUser.isBlocked || assignedUser.status !== "active") throw new AppError("Assigned employee is not active", 400);
  }

  task.assignedTo = assignedUser ? assignedUser._id : null;
  task.assignedToName = assignedUser ? assignedUser.name : null;
  task.assignedToRole = assignedToRole || (assignedUser ? assignedUser.role : null);
  if (dueDate) task.dueDate = new Date(dueDate);
  if (note) task.notes = (task.notes || "") + (note ? `\nReassignment: ${note}` : "");
  task.status = assignedTo ? "assigned" : "pending";
  task.history.push({
    status: task.status,
    note: note || `Reassigned by ${actor.name}`,
    actor: actor._id,
    actorName: actor.name,
    at: new Date(),
  });
  await task.save();

  if (assignedUser) {
    try {
      await createNotification(
        {
          user: assignedUser._id,
          title: `Task Assigned: ${task.title}`,
          message: task.description || `You have been assigned task ${task.taskNumber}.`,
          type: "info",
          relatedId: task._id,
          relatedModel: "EmployeeTask",
          url: `/staff/tasks/${task._id}`,
        },
        actor,
        req
      );
    } catch {
      /* ignore */
    }
  }

  try {
    await auditLog({
      user: actor,
      action: "employee-task.assign",
      entity: "EmployeeTask",
      entityId: task._id,
      changes: { taskNumber: task.taskNumber, assignedTo, status: task.status },
      req,
    });
  } catch {
    /* ignore */
  }

  return task;
};

export const deleteTask = async (id, actor, req = null) => {
  const task = await EmployeeTask.findByIdAndDelete(id);
  if (!task) throw new AppError("Task not found", 404);
  try {
    await auditLog({
      user: actor,
      action: "employee-task.delete",
      entity: "EmployeeTask",
      entityId: id,
      changes: { taskNumber: task.taskNumber },
      req,
    });
  } catch {
    /* ignore */
  }
  return task;
};

export const getTaskStats = async (q = {}, user = null) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.warehouse) filter.warehouse = q.warehouse;
  const visibilityFilter = await getTaskVisibilityFilter(user);
  if (visibilityFilter) filter.$and = [visibilityFilter];

  const [total, byStatus, byType, overdue] = await Promise.all([
    EmployeeTask.countDocuments(filter),
    EmployeeTask.aggregate([{ $match: filter }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    EmployeeTask.aggregate([{ $match: filter }, { $group: { _id: "$taskType", count: { $sum: 1 } } }]),
    EmployeeTask.countDocuments({
      ...filter,
      status: { $nin: ["completed", "rejected", "cancelled"] },
      dueDate: { $lt: new Date() },
    }),
  ]);

  return {
    total,
    byStatus: byStatus.reduce((acc, b) => { acc[b._id] = b.count; return acc; }, {}),
    byType: byType.reduce((acc, b) => { acc[b._id] = b.count; return acc; }, {}),
    overdue,
  };
};

export const ALLOWED_TRANSITIONS_MAP = ALLOWED_TRANSITIONS;

export default {
  listTasks,
  getTask,
  createTask,
  updateTaskStatus,
  assignTask,
  deleteTask,
  getTaskStats,
  ALLOWED_TRANSITIONS_MAP,
};
