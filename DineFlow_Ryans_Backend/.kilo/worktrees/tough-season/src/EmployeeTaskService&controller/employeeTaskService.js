import mongoose from "mongoose";
import EmployeeTask from "../model/EmployeeTask.js";
import User from "../model/User.js";
import Branch from "../model/Branch.js";
import Order from "../model/Order.js";
import Shipment from "../model/Shipment.js";
import SupportTicket from "../model/SupportTicket.js";
import Return from "../model/Return.js";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import PurchaseRequest from "../model/PurchaseRequest.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import StockTransfer from "../model/StockTransfer.js";
import Warehouse from "../model/Warehouse.js";
import PickingInstruction from "../model/PickingInstruction.js";
import Inventory from "../model/Inventory.js";
import Attendance from "../model/Attendance.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { assertManagedEmployee, getManagedEmployeeIds } from "../utils/employeeHierarchy.js";
import { assertRegionalScope, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import { getCurrentWorkDate } from "../EmployeeService&controller/hrService.js";

const taskSeq = async () => {
  const count = await EmployeeTask.countDocuments();
  return "TASK-" + String(count + 1).padStart(6, "0");
};

const ALLOWED_TRANSITIONS = {
  pending: ["assigned", "cancelled"],
  assigned: ["accepted", "blocked", "rejected", "cancelled"],
  accepted: ["in_progress", "in-progress", "blocked", "cancelled"],
  in_progress: ["submitted", "blocked", "cancelled", "escalated"],
  "in-progress": ["submitted", "done", "completed", "blocked", "rejected", "cancelled", "escalated"],
  submitted: [],
  approved: ["closed"],
  "returned-for-rework": ["in_progress", "in-progress", "blocked"],
  closed: [],
  completed: ["closed"],
  done: ["completed"],
  rejected: [],
  cancelled: [],
  escalated: ["in_progress", "in-progress", "done", "completed", "blocked", "cancelled"],
  blocked: ["in_progress", "in-progress", "escalated", "cancelled"],
};
const hasGlobalTaskScope = (actor) => ["admin", "business-owner"].includes(normalizeRole(actor?.role));
const isFinalTaskStatus = (status) => ["approved", "closed", "completed", "done", "cancelled", "rejected"].includes(status);

const notifyTaskActor = async (task, recipientId, actor, title, message, type = "info", req = null) => {
  if (!recipientId || String(recipientId) === String(actor?._id)) return;
  await createNotification({
    user: recipientId,
    title,
    message,
    type,
    relatedId: task._id,
    relatedModel: "EmployeeTask",
    url: `/staff/tasks/${task._id}`,
  }, actor, req);
};

const appendTaskHistory = (task, status, actor, note = "") => {
  task.history.push({
    status,
    ...(note ? { note: String(note).slice(0, 1000) } : {}),
    actor: actor._id,
    actorName: actor.name,
    assignedTo: task.assignedTo || undefined,
    at: new Date(),
  });
};

const normalizeTaskResult = (taskType, result = {}) => {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new AppError("A structured work result is required", 400);
  }
  const type = String(taskType || "").toLowerCase();
  const notes = String(result.notes || "").trim().slice(0, 5000);
  if (["stock-counting", "stock-count", "stock-reconciliation"].includes(type)) {
    const items = Array.isArray(result.items) ? result.items.map((item) => ({
      product: String(item.product || ""),
      ...(item.productVariant ? { productVariant: String(item.productVariant) } : {}),
      countedQuantity: Number(item.countedQuantity),
    })) : [];
    const totalCountedQuantity = result.totalCountedQuantity === undefined
      ? undefined
      : Number(result.totalCountedQuantity);
    if (items.some((item) => !mongoose.isValidObjectId(item.product) || !Number.isFinite(item.countedQuantity) || item.countedQuantity < 0)) {
      throw new AppError("Provide a valid non-negative count for each product", 400);
    }
    if (items.length === 0 && (!Number.isFinite(totalCountedQuantity) || totalCountedQuantity < 0)) {
      throw new AppError("Provide counted quantity per product or a total counted quantity", 400);
    }
    return { ...(items.length ? { items } : {}), ...(totalCountedQuantity === undefined ? {} : { totalCountedQuantity }), notes };
  }
  if (["order-picking", "order-packing", "pick-pack"].includes(type)) {
    if (result.done !== true) throw new AppError("Confirm that the pick/pack work is done", 400);
    return { done: true, notes };
  }
  if (["grn-receiving", "goods-receiving", "goods-received"].includes(type)) {
    const acceptedQuantity = Number(result.acceptedQuantity);
    const damagedQuantity = Number(result.damagedQuantity);
    if (!Number.isFinite(acceptedQuantity) || acceptedQuantity < 0 || !Number.isFinite(damagedQuantity) || damagedQuantity < 0) {
      throw new AppError("Provide non-negative accepted and damaged quantities", 400);
    }
    return { acceptedQuantity, damagedQuantity, notes };
  }
  if (["daily-report", "daily-reporting"].includes(type)) {
    const text = String(result.text || result.report || "").trim().slice(0, 10000);
    if (!text) throw new AppError("Daily report text is required", 400);
    return { text, notes };
  }
  const text = String(result.text || "").trim().slice(0, 10000);
  if (!text && !notes) throw new AppError("Result text or notes are required", 400);
  return { ...(text ? { text } : {}), notes };
};

const getStockComparison = async (task, result) => {
  if (!task.warehouse || !result) return null;
  if (Array.isArray(result.items) && result.items.length) {
    const productIds = result.items.map((item) => item.product);
    const inventory = await Inventory.find({
      warehouse: task.warehouse,
      product: { $in: productIds },
    }).populate("product", "name sku").lean();
    const inventoryByProduct = new Map(inventory.map((row) => [String(row.product?._id || row.product), row]));
    return result.items.map((item) => {
      const row = inventoryByProduct.get(String(item.product));
      const systemQuantity = Number(row?.physicalStock || 0);
      return {
        product: row?.product || { _id: item.product, name: "Product" },
        countedQuantity: item.countedQuantity,
        systemQuantity,
        difference: item.countedQuantity - systemQuantity,
      };
    });
  }
  if (Number.isFinite(result.totalCountedQuantity)) {
    const inventory = await Inventory.find({ warehouse: task.warehouse }).select("physicalStock").lean();
    const systemQuantity = inventory.reduce((sum, row) => sum + Number(row.physicalStock || 0), 0);
    return {
      countedQuantity: result.totalCountedQuantity,
      systemQuantity,
      difference: result.totalCountedQuantity - systemQuantity,
    };
  }
  return null;
};

const loadRelatedRecord = async (relatedEntity, relatedEntityId) => {
  const key = String(relatedEntity || "").toLowerCase().replace(/[^a-z]/g, "");
  const id = String(relatedEntityId || "");
  if (!mongoose.isValidObjectId(id)) throw new AppError("Related record ID is invalid", 400);

  if (key === "order") {
    const record = await Order.findById(id).select("warehouse").lean();
    return record ? [record.warehouse] : null;
  }
  if (key === "shipment") {
    const record = await Shipment.findById(id).select("warehouse order").lean();
    if (!record) return null;
    const order = record.order ? await Order.findById(record.order).select("warehouse").lean() : null;
    if (!record.warehouse || !order) throw new AppError("Shipment has an invalid warehouse or order reference", 409);
    return [record.warehouse, order?.warehouse];
  }
  if (key === "ticket" || key === "supportticket") {
    const record = await SupportTicket.findById(id).select("order").lean();
    if (!record) return null;
    const order = record.order ? await Order.findById(record.order).select("warehouse").lean() : null;
    return [order?.warehouse];
  }
  if (key === "return" || key === "returns") {
    const record = await Return.findById(id).select("warehouse order").lean();
    if (!record) return null;
    const order = record.order ? await Order.findById(record.order).select("warehouse").lean() : null;
    if (!order) throw new AppError("Return has an invalid order reference", 409);
    return [record.warehouse, order?.warehouse];
  }
  if (key === "grn" || key === "goodsreceivednote") {
    const record = await GoodsReceivedNote.findById(id).select("warehouse purchaseOrder").lean();
    if (!record) return null;
    const purchaseOrder = record.purchaseOrder
      ? await PurchaseOrder.findById(record.purchaseOrder).select("destinationWarehouse").lean()
      : null;
    if (!record.warehouse || !purchaseOrder) throw new AppError("GRN has an invalid warehouse or purchase order reference", 409);
    return [record.warehouse, purchaseOrder?.destinationWarehouse];
  }
  if (key === "purchaserequest") {
    const record = await PurchaseRequest.findById(id).select("targetWarehouse").lean();
    return record ? [record.targetWarehouse] : null;
  }
  if (key === "purchaseorder") {
    const record = await PurchaseOrder.findById(id).select("destinationWarehouse").lean();
    return record ? [record.destinationWarehouse] : null;
  }
  if (key === "transfer" || key === "stocktransfer") {
    const record = await StockTransfer.findById(id).select("fromWarehouse toWarehouse").lean();
    if (!record) return null;
    if (!record.fromWarehouse || !record.toWarehouse) throw new AppError("Stock transfer has an invalid warehouse reference", 409);
    return [record.fromWarehouse, record.toWarehouse];
  }
  throw new AppError(`Unsupported related record type: ${relatedEntity}`, 400);
};

const assertRecordWarehousesAccessible = async (user, warehouseIds) => {
  const role = normalizeRole(user?.role);
  if (role === "admin") return;
  const allowedIds = await getAssignedWarehouseIds(user);
  if (!allowedIds?.length || warehouseIds.some((warehouseId) =>
    !allowedIds.some((allowedId) => String(allowedId) === String(warehouseId))
  )) {
    throw new AppError("Related record is outside the employee's warehouse scope", 403);
  }
};

const assertRelatedRecordScope = async (actor, assignee, relatedEntity, relatedEntityId) => {
  if (!relatedEntity && !relatedEntityId) return;
  if (!relatedEntity || !relatedEntityId) {
    throw new AppError("Related record type and ID must be provided together", 400);
  }
  const referencedIds = await loadRelatedRecord(relatedEntity, relatedEntityId);
  if (!referencedIds) throw new AppError("Related record not found", 404);
  const warehouseIds = [...new Set(referencedIds.filter(Boolean).map(String))];
  if (!warehouseIds.length) {
    throw new AppError("Related record has no warehouse scope", 403);
  }
  const existingWarehouses = await Warehouse.find({ _id: { $in: warehouseIds } }).select("_id").lean();
  if (existingWarehouses.length !== warehouseIds.length) {
    throw new AppError("Related record has an invalid warehouse reference", 409);
  }
  await assertRecordWarehousesAccessible(actor, warehouseIds);
  if (assignee) await assertRecordWarehousesAccessible(assignee, warehouseIds);
};

const canManageTask = async (task, actor) => {
  if (hasGlobalTaskScope(actor) || String(task.assignedBy || "") === String(actor?._id || "")) return true;
  if (!task.assignedTo) return false;
  const memberIds = await getManagedEmployeeIds(actor);
  return memberIds.some((employeeId) => String(employeeId) === String(task.assignedTo));
};

const getTaskVisibilityFilter = async (user) => {
  const role = normalizeRole(user?.role);
  if (!user || !user.isEmployee() || role === "admin") return null;
  if (role === "business-owner") {
    return user.company ? { company: user.company } : { _id: { $in: [] } };
  }
  const memberIds = await getManagedEmployeeIds(user);
  const visibleTasks = [
    { assignedTo: user._id },
    { assignedBy: user._id },
    ...(memberIds.length ? [{ assignedTo: { $in: memberIds } }, { assignedBy: { $in: memberIds } }] : []),
  ];
  return {
    ...(user.company ? { company: user.company } : {}),
    $or: visibleTasks,
  };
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
  const assigneeIds = [...new Set(items.map((item) => String(item.assignedTo?._id || item.assignedTo || "")).filter(Boolean))];
  const workDate = await getCurrentWorkDate(user?.company);
  const availability = await Attendance.find({
    employee: { $in: assigneeIds },
    workDate,
    status: { $in: ["absent", "on-leave"] },
  }).select("employee status").lean();
  const availabilityByEmployee = new Map(availability.map((item) => [String(item.employee), item.status]));
  return {
    items: items.map((item) => {
      const current = item.toObject();
      const status = availabilityByEmployee.get(String(item.assignedTo?._id || item.assignedTo || ""));
      return {
        ...current,
        ...(status ? {
          availabilityWarning: status === "on-leave" ? "Assigned employee is on approved leave today." : "Assigned employee is marked absent today.",
          reassignSuggestion: true,
        } : {}),
      };
    }),
    total,
    page,
    pages: Math.ceil(total / limit),
  };
};

export const getTask = async (id, user = null) => {
  const task = await EmployeeTask.findById(id)
    .populate("assignedTo", "name email employeeId role")
    .populate("assignedBy", "name email employeeId role")
    .populate("completedBy", "name email employeeId role")
    .populate("parentTask", "taskNumber title status assignedBy assignedByName assignedTo assignedToName parentTask")
    .populate("warehouse", "name code")
    .populate("company", "name code");
  if (!task) throw new AppError("Task not found", 404);
  const visibilityFilter = await getTaskVisibilityFilter(user);
  if (visibilityFilter && !(await EmployeeTask.exists({ _id: task._id, ...visibilityFilter }))) {
    throw new AppError("Not authorized to view this task", 403);
  }
  const children = await EmployeeTask.find({ parentTask: task._id })
    .select("taskNumber title taskType status assignedTo assignedToName submittedAt approvedAt dueDate result warehouse")
    .sort({ createdAt: 1 })
    .lean();
  for (const child of children) {
    if (child.result && ["stock-counting", "stock-count", "stock-reconciliation"].includes(child.taskType) && !child.result.stockComparison) {
      child.result.stockComparison = await getStockComparison(child, child.result);
    }
  }
  const result = task.result ? { ...task.result } : null;
  if (result && !result.stockComparison && ["stock-counting", "stock-count", "stock-reconciliation"].includes(task.taskType)) {
    result.stockComparison = await getStockComparison(task, result);
  }
  return { ...task.toObject(), result, children };
};

export const createTask = async (body, actor, req = null) => {
  const {
    title, description, taskType, assignedTo, assignedToRole, company, branch, warehouse, region,
    priority, dueDate, nextAction, requiresApproval, approvalThreshold, relatedEntity,
    relatedEntityId, relatedEntityNumber, notes, idempotencyKey, parentTask,
    skipManagedCheck,
  } = body;

  if (!title) throw new AppError("Task title is required", 400);
  if (!taskType) throw new AppError("Task type is required", 400);

  // Idempotency: prevent duplicate task creation
  if (idempotencyKey) {
    const existing = await EmployeeTask.findOne({ idempotencyKey });
    if (existing) return existing;
  }

  let parent = null;
  if (parentTask) {
    if (!mongoose.isValidObjectId(parentTask)) throw new AppError("Parent task ID is invalid", 400);
    parent = await EmployeeTask.findById(parentTask);
    if (!parent) throw new AppError("Parent task not found", 404);
    if (String(parent.assignedTo || "") !== String(actor._id)) {
      throw new AppError("Only the employee assigned the parent task can delegate it", 403);
    }
    if (parent.status === "submitted" || isFinalTaskStatus(parent.status)) {
      throw new AppError("A submitted or completed parent task cannot receive new child work", 409);
    }
    if (branch && parent.branch && String(branch) !== String(parent.branch)) {
      throw new AppError("Child task must remain in the parent's branch", 400);
    }
    if (warehouse && parent.warehouse && String(warehouse) !== String(parent.warehouse)) {
      throw new AppError("Child task must remain in the parent's warehouse", 400);
    }
    if (company && parent.company && String(company) !== String(parent.company)) {
      throw new AppError("Child task must remain in the parent's company", 400);
    }
  }
  const effectiveBranch = parent?.branch || branch || actor.branch || null;
  const effectiveWarehouse = parent?.warehouse || warehouse || null;
  const effectiveCompany = parent?.company || company || actor.company || null;
  const effectiveRegion = parent?.region || region || null;

  let assignedUser = null;
  if (assignedTo) {
    assignedUser = await User.findById(assignedTo);
    if (!assignedUser) throw new AppError("Assigned employee not found", 404);
    if (!assignedUser.isEmployee()) throw new AppError("Assigned user is not an employee", 400);
    if (assignedUser.isBlocked || assignedUser.status !== "active") {
      throw new AppError("Assigned employee is not active", 400);
    }
    const isGlobalActor = normalizeRole(actor.role) === "admin";
    const isRoutingActor = !isGlobalActor && ["operations-manager", "warehouse-manager"].includes(normalizeRole(actor.role));
    if (!skipManagedCheck && !isGlobalActor) await assertManagedEmployee(actor, assignedUser._id);
    if (skipManagedCheck && !isRoutingActor) {
      throw new AppError("Cross-team task creation is not authorized for your role", 403);
    }
  }

  // Validate warehouse scope for the actor
  if (effectiveWarehouse && actor.isEmployee() && normalizeRole(actor.role) !== "admin") {
    const ids = await getAssignedWarehouseIds(actor);
    if (!ids?.some((id) => String(id) === String(effectiveWarehouse))) {
      throw new AppError("Cannot create task for a warehouse you are not assigned to", 403);
    }
  }
  if (effectiveBranch && actor.isEmployee() && normalizeRole(actor.role) !== "admin") {
    if (normalizeRole(actor.role) === "business-owner") {
      const branchDoc = await Branch.findById(effectiveBranch).select("company").lean();
      if (!branchDoc || String(branchDoc.company) !== String(actor.company)) {
        throw new AppError("Cannot create task outside your company", 403);
      }
    } else {
      await assertRegionalScope(actor, { branch: effectiveBranch });
    }
  }
  if (effectiveCompany && actor.company && String(effectiveCompany) !== String(actor.company) && normalizeRole(actor.role) !== "admin") {
    throw new AppError("Cannot create task outside your company", 403);
  }
  if (effectiveWarehouse && assignedUser) {
    await assertRecordWarehousesAccessible(assignedUser, [String(effectiveWarehouse)]);
  }
  await assertRelatedRecordScope(actor, assignedUser, relatedEntity, relatedEntityId);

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
    branch: effectiveBranch,
    warehouse: effectiveWarehouse,
    region: effectiveRegion,
    parentTask: parent?._id || null,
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
      assignedTo: assignedUser?._id || undefined,
      at: new Date(),
    }],
  });

  if (["order-picking", "order-packing"].includes(taskType) && relatedEntity === "Order" && relatedEntityId) {
    const order = await Order.findById(relatedEntityId).select("orderNumber company warehouse items");
    if (!order) throw new AppError("Related order not found", 404);
    if (!effectiveWarehouse || String(order.warehouse || "") !== String(effectiveWarehouse)) {
      throw new AppError("Picking/packing task must belong to the order's assigned warehouse", 400);
    }
    if (!assignedUser || String(assignedUser.role) !== "warehouse-operator") {
      throw new AppError("Only a warehouse operator can receive picking or packing work", 400);
    }

    let instruction = await PickingInstruction.findOne({ order: order._id });
    if (taskType === "order-picking" && !instruction) {
      const warehouse = await Warehouse.findById(effectiveWarehouse).select("name");
      instruction = await PickingInstruction.create({
        company: order.company || effectiveCompany,
        order: order._id,
        orderNumber: order.orderNumber,
        warehouse: effectiveWarehouse,
        warehouseName: warehouse?.name || "",
        status: "pending",
        assignedTo: assignedUser._id,
        assignedToName: assignedUser.name,
        items: (order.items || []).map((item) => ({
          product: item.product,
          productVariant: item.productVariant || null,
          name: item.name || "",
          sku: item.sku || item.model || "",
          quantityOrdered: Math.max(Number(item.qty) || 1, 1),
          quantityPicked: 0,
          quantityPacked: 0,
          status: "pending",
        })),
      });
    } else if (taskType === "order-picking" && !instruction.assignedTo) {
      instruction.assignedTo = assignedUser._id;
      instruction.assignedToName = assignedUser.name;
      await instruction.save();
    }
    if (taskType === "order-packing") {
      if (!instruction || instruction.status !== "picked") {
        throw new AppError("Packing can be assigned only after all ordered items are picked", 409);
      }
    }
  }

  // Send notification to assignee
  if (assignedUser) {
    await notifyTaskActor(task, assignedUser._id, actor, `New Task: ${title}`, description || `You have been assigned a ${taskType} task.`, "info", req);
    task.notificationSent = true;
    task.notificationSentAt = new Date();
    await task.save();
  }

  await auditLog({
    user: actor,
    action: "employee-task.create",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, taskType, assignedTo, parentTask: parent?._id, status: task.status },
    req,
  });

  return task;
};

export const submitTask = async (id, { result, attachments = [] } = {}, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (String(task.assignedTo || "") !== String(actor._id)) {
    throw new AppError("Only the assigned employee can submit this work", 403);
  }
  if (!["in_progress", "in-progress"].includes(task.status)) {
    throw new AppError("Accept and start the task before submitting it", 409);
  }
  const children = await EmployeeTask.find({ parentTask: task._id }).select("status").lean();
  if (children.some((child) => !["approved", "closed"].includes(child.status))) {
    throw new AppError("Approve all child tasks before submitting the parent task", 409);
  }
  if (!Array.isArray(attachments) || attachments.length > 10) {
    throw new AppError("Attach no more than 10 files", 400);
  }
  const normalizedAttachments = attachments.map((file) => {
    const url = String(file.url || "");
    if (!url || !url.startsWith("https://")) throw new AppError("Task attachments must have secure URLs", 400);
    return {
      name: String(file.name || "attachment").slice(0, 255),
      url,
      ...(file.publicId ? { publicId: String(file.publicId).slice(0, 255) } : {}),
      ...(file.mimeType ? { mimeType: String(file.mimeType).slice(0, 100) } : {}),
      ...(Number.isFinite(Number(file.size)) ? { size: Number(file.size) } : {}),
      uploadedAt: new Date(),
    };
  });

  const previousStatus = task.status;
  task.result = normalizeTaskResult(task.taskType, result);
  task.attachments = normalizedAttachments;
  task.status = "submitted";
  task.submittedAt = new Date();
  task.submittedBy = actor._id;
  appendTaskHistory(task, "submitted", actor);
  await task.save();
  await notifyTaskActor(
    task,
    task.assignedBy,
    actor,
    `Work submitted: ${task.title}`,
    `${actor.name} submitted task ${task.taskNumber} for review.`,
    "success",
    req,
  );
  await auditLog({
    user: actor,
    action: "employee-task.submit",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, previousStatus, status: task.status, attachmentCount: normalizedAttachments.length },
    req,
  });
  return task;
};

export const reviewTask = async (id, { decision, comment = "" } = {}, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (String(task.assignedBy || "") !== String(actor._id)) {
    throw new AppError("Only the employee who assigned this task can review it", 403);
  }
  if (task.status !== "submitted") throw new AppError("Only submitted work can be reviewed", 409);
  const reviewComment = String(comment || "").trim().slice(0, 2000);
  if (!["approve", "return"].includes(decision)) throw new AppError("Decision must be approve or return", 400);
  if (decision === "return" && !reviewComment) {
    throw new AppError("A comment is required when returning work for rework", 400);
  }
  const previousStatus = task.status;
  const status = decision === "approve" ? "approved" : "returned-for-rework";
  if (decision === "approve" && ["stock-counting", "stock-count", "stock-reconciliation"].includes(task.taskType)) {
    task.result = {
      ...task.result,
      stockComparison: await getStockComparison(task, task.result),
    };
  }
  task.status = status;
  task.reviewedBy = actor._id;
  task.reviewComment = reviewComment;
  task[decision === "approve" ? "approvedAt" : "returnedAt"] = new Date();
  appendTaskHistory(task, status, actor, reviewComment);
  await task.save();
  await notifyTaskActor(
    task,
    task.assignedTo,
    actor,
    decision === "approve" ? `Work approved: ${task.title}` : `Work returned: ${task.title}`,
    decision === "approve"
      ? `Task ${task.taskNumber} was approved by ${actor.name}.`
      : `Task ${task.taskNumber} was returned for rework by ${actor.name}: ${reviewComment}`,
    decision === "approve" ? "success" : "warning",
    req,
  );
  await auditLog({
    user: actor,
    action: decision === "approve" ? "employee-task.approve" : "employee-task.return",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, previousStatus, status, comment: reviewComment },
    req,
  });
  return task;
};

export const closeTask = async (id, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (String(task.assignedBy || "") !== String(actor._id)) {
    throw new AppError("Only the task assigner can close approved work", 403);
  }
  if (task.status !== "approved") throw new AppError("Only approved work can be closed", 409);
  task.status = "closed";
  task.closedAt = new Date();
  appendTaskHistory(task, "closed", actor);
  await task.save();
  await notifyTaskActor(task, task.assignedTo, actor, `Task closed: ${task.title}`, `Task ${task.taskNumber} is closed.`, "success", req);
  await auditLog({
    user: actor,
    action: "employee-task.close",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, status: task.status },
    req,
  });
  return task;
};

export const updateTaskStatus = async (id, { status, note }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (["submitted", "approved", "returned-for-rework", "closed"].includes(status)) {
    throw new AppError("Use the submit or review action for this task status", 400);
  }

  const allowedNext = ALLOWED_TRANSITIONS[task.status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      `Cannot move task from ${task.status} to ${status}. Allowed: ${allowedNext.join(", ") || "none"}`,
      400
    );
  }
  if (status === "blocked" && !String(note || "").trim()) {
    throw new AppError("A reason is required when blocking work", 400);
  }

  const previousStatus = task.status;
  const isAssignee = task.assignedTo && String(task.assignedTo) === String(actor._id);
  const isAssigner = String(task.assignedBy) === String(actor._id);
  // Authorization: only assignee, assigner, or admin can transition
  if (!isAssignee && !isAssigner && normalizeRole(actor.role) !== "admin") {
    throw new AppError("Not authorized to transition this task", 403);
  }

  if (previousStatus === "done" && status === "completed" && !isAssigner && normalizeRole(actor.role) !== "admin") {
    throw new AppError("Only the task assigner may verify completion", 403);
  }
  if (status === "completed" && previousStatus === "done") {
    task.verifiedAt = new Date();
    task.verifiedBy = actor._id;
    task.verifiedByName = actor.name;
  }
  task.status = status;
  if (status === "done" || (status === "completed" && previousStatus !== "done")) {
    task.completedAt = new Date();
    task.completedBy = actor._id;
    task.completedByName = actor.name;
  }
  if (status === "rejected") {
    task.rejectionReason = note || "";
  }
  if (status === "blocked") {
    task.blockedReason = String(note).trim().slice(0, 1000);
    task.blockedAt = new Date();
  }
  if (status !== "blocked" && task.blockedReason) task.blockedReason = undefined;
  if (status === "accepted") task.acceptedAt = new Date();
  if (["in_progress", "in-progress"].includes(status)) task.startedAt = new Date();
  appendTaskHistory(task, status, actor, note);
  await task.save();

  if (isAssignee) {
    await notifyTaskActor(task, task.assignedBy, actor, `Task ${status}: ${task.title}`, `Task ${task.taskNumber} was marked ${status} by ${actor.name}.${note ? ` ${note}` : ""}`, ["done", "completed"].includes(status) ? "success" : "info", req);
  }
  await auditLog({
    user: actor,
    action: "employee-task.status.change",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, previousStatus, status, note },
    req,
  });

  return task;
};

export const assignTask = async (id, { assignedTo, assignedToRole, note, dueDate }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);

  if (!(await canManageTask(task, actor))) {
    throw new AppError("Not authorized to reassign this task", 403);
  }
  if (["submitted", "approved", "closed", "completed", "done", "cancelled"].includes(task.status)) {
    throw new AppError("Submitted or completed work cannot be reassigned", 409);
  }
  const isGlobal = hasGlobalTaskScope(actor);

  let assignedUser = null;
  if (assignedTo) {
    assignedUser = await User.findById(assignedTo);
    if (!assignedUser || !assignedUser.isEmployee()) throw new AppError("Valid assigned employee required", 400);
    if (assignedUser.isBlocked || assignedUser.status !== "active") throw new AppError("Assigned employee is not active", 400);
    if (!isGlobal) await assertManagedEmployee(actor, assignedUser._id);
  }
  if (assignedUser && task.warehouse) {
    await assertRecordWarehousesAccessible(assignedUser, [String(task.warehouse)]);
  }
  await assertRelatedRecordScope(actor, assignedUser, task.relatedEntity, task.relatedEntityId);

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
    assignedTo: assignedUser?._id || undefined,
    at: new Date(),
  });
  await task.save();

  if (assignedUser) {
    await notifyTaskActor(task, assignedUser._id, actor, `Task Assigned: ${task.title}`, task.description || `You have been assigned task ${task.taskNumber}.`, "info", req);
  }

  await auditLog({
    user: actor,
    action: "employee-task.assign",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { taskNumber: task.taskNumber, assignedTo, status: task.status },
    req,
  });

  return task;
};

export const bulkAssignTasks = async ({ taskIds, assignedTo, note, dueDate }, actor, req = null) => {
  if (!Array.isArray(taskIds) || taskIds.length === 0 || taskIds.length > 100) {
    throw new AppError("Provide between 1 and 100 task IDs", 400);
  }
  const uniqueIds = [...new Set(taskIds.map(String))];
  if (uniqueIds.some((id) => !mongoose.isValidObjectId(id))) throw new AppError("One or more task IDs are invalid", 400);
  const tasks = await EmployeeTask.find({ _id: { $in: uniqueIds } });
  if (tasks.length !== uniqueIds.length) throw new AppError("One or more tasks were not found", 404);
  const target = await User.findById(assignedTo);
  if (!target || !target.isEmployee()) throw new AppError("Valid assigned employee required", 400);
  if (target.isBlocked || target.status !== "active") throw new AppError("Assigned employee is not active", 400);
  if (!hasGlobalTaskScope(actor)) await assertManagedEmployee(actor, target._id);
  for (const task of tasks) {
    if (!(await canManageTask(task, actor))) {
      throw new AppError("Not authorized to reassign one or more tasks", 403);
    }
    if (task.warehouse) await assertRecordWarehousesAccessible(target, [String(task.warehouse)]);
    await assertRelatedRecordScope(actor, target, task.relatedEntity, task.relatedEntityId);
  }
  const results = [];
  for (const task of tasks) {
    results.push(await assignTask(task._id, { assignedTo, note, dueDate }, actor, req));
  }
  return results;
};

export const updateTaskPriority = async (id, { priority, note }, actor, req = null) => {
  if (!["low", "medium", "high", "urgent"].includes(priority)) throw new AppError("Invalid task priority", 400);
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (!(await canManageTask(task, actor))) {
    throw new AppError("Not authorized to change task priority", 403);
  }
  const previous = task.priority;
  task.priority = priority;
  task.history.push({ status: task.status, note: note || `Priority changed from ${previous} to ${priority}`, actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await auditLog({ user: actor, action: "employee-task.priority.change", entity: "EmployeeTask", entityId: task._id, changes: { previous, priority, note }, req });
  return task;
};

export const cancelTask = async (id, { note }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  if (!(await canManageTask(task, actor))) {
    throw new AppError("Not authorized to cancel this task", 403);
  }
  if (!ALLOWED_TRANSITIONS[task.status]?.includes("cancelled")) {
    throw new AppError(`Cannot cancel a task that is ${task.status}`, 400);
  }
  task.status = "cancelled";
  task.history.push({ status: "cancelled", note: String(note || "Cancelled by manager").slice(0, 1000), actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await auditLog({ user: actor, action: "employee-task.cancel", entity: "EmployeeTask", entityId: task._id, changes: { note }, req });
  return task;
};

export const escalateTask = async (id, { note }, actor, req = null) => {
  const task = await EmployeeTask.findById(id);
  if (!task) throw new AppError("Task not found", 404);
  const canEscalate = ["admin", "business-owner"].includes(normalizeRole(actor.role)) ||
    String(task.assignedTo || "") === String(actor._id) ||
    String(task.assignedBy || "") === String(actor._id) ||
    (await getManagedEmployeeIds(actor)).some((employeeId) => String(employeeId) === String(task.assignedTo));
  if (!canEscalate) throw new AppError("Task is outside your reporting team", 403);
  if (!actor.reportsTo) throw new AppError("Your manager is not configured", 409);
  const manager = await User.findOne({ _id: actor.reportsTo, status: "active", isBlocked: false }).select("_id");
  if (!manager) throw new AppError("Your manager is not active", 409);
  if (!ALLOWED_TRANSITIONS[task.status]?.includes("escalated")) throw new AppError(`Cannot escalate a task that is ${task.status}`, 400);
  const reason = String(note || "").trim();
  task.status = "escalated";
  task.history.push({ status: "escalated", note: reason || `Escalated by ${actor.name}`, actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await createNotification({
    user: manager._id,
    title: `Escalated work: ${task.title}`,
    message: `${task.taskNumber} was escalated by ${actor.name}.${reason ? ` ${reason}` : ""}`,
    type: "warning",
    relatedId: task._id,
    relatedModel: "EmployeeTask",
    url: `/staff/tasks/${task._id}`,
  }, actor, req);
  await auditLog({ user: actor, action: "employee-task.escalate", entity: "EmployeeTask", entityId: task._id, changes: { manager: manager._id, note: reason }, req });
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
      status: { $in: ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "done", "returned-for-rework"] },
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
  submitTask,
  reviewTask,
  closeTask,
  updateTaskStatus,
  assignTask,
  bulkAssignTasks,
  updateTaskPriority,
  cancelTask,
  escalateTask,
  deleteTask,
  getTaskStats,
  ALLOWED_TRANSITIONS_MAP,
};
