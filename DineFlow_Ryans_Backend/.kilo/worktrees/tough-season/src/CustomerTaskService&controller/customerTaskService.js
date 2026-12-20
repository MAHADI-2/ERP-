import CustomerTask from "../model/CustomerTask.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { completeFollowUpForOrder } from "../OrderService&controller/orderService.js";

export const listCustomerTasks = async (q = {}, actor = null) => {
  const filter = {};
  const role = actor ? String(actor.role || "").toLowerCase() : "";
  const isManager = ["branch-manager", "operations-manager", "admin", "business-owner"].includes(role);

  if (!isManager && actor) {
    filter.assignedTo = actor._id;
  }
  if (q.company) filter.company = q.company;
  if (q.customer) filter.customer = q.customer;
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.priority) filter.priority = q.priority;
  if (q.assignedTo && isManager) filter.assignedTo = q.assignedTo;
  if (q.search) {
    filter.$or = [
      { title: { $regex: q.search, $options: "i" } },
      { description: { $regex: q.search, $options: "i" } },
      { customerName: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CustomerTask.find(filter).populate("customer", "name email phone").populate("assignedTo", "name role employeeId").populate("relatedOrder", "orderNumber").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    CustomerTask.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const markCustomerTaskCompleted = async (id, body, actor, req = null) => {
  const task = await CustomerTask.findById(id);
  if (!task) throw new AppError("Customer task not found", 404);
  if (task.status === "completed") return task;
  const role = actor ? String(actor.role || "").toLowerCase() : "";
  const isManager = ["branch-manager", "operations-manager", "admin", "business-owner"].includes(role);
  if (!isManager && String(task.assignedTo) !== String(actor._id)) {
    throw new AppError("Not authorized to complete this follow-up", 403);
  }
  task.status = "completed";
  task.completedAt = new Date();
  if (body.outcome) task.outcome = body.outcome;
  if (body.notes) {
    task.notes = [...(task.notes || []), { note: body.notes, addedBy: actor._id, addedAt: new Date() }];
  }
  await task.save();
  try { await auditLog({ user: actor, action: "customer-task.complete", entity: "CustomerTask", entityId: task._id, changes: { status: "completed", outcome: body.outcome }, req }); } catch { /* ignore */ }

  // Completing a follow-up task persists the follow-up state on the order
  // itself, so it survives logout/login and refresh and is never repeated.
  if (String(task.type || "").toLowerCase() === "follow-up" && task.relatedOrder) {
    try { await completeFollowUpForOrder(task.relatedOrder, actor, req); } catch { /* order update must not fail the task completion */ }
  }
  return task;
};

export const createCustomerTask = async (body, actor, req = null) => {
  const { customer, title, description, type, priority, dueDate, assignedTo, relatedOrder } = body;
  if (!customer || !title) throw new AppError("Customer and title are required", 400);
  const task = await CustomerTask.create({
    company: body.company,
    customer, customerName: body.customerName || "",
    title, description: description || "",
    type: type || "follow-up",
    priority: priority || "medium",
    status: "pending",
    dueDate: dueDate ? new Date(dueDate) : undefined,
    assignedTo,
    assignedToName: body.assignedToName || "",
    relatedOrder,
    relatedOrderNumber: body.relatedOrderNumber || "",
  });
  try { await auditLog({ user: actor, action: "customer-task.create", entity: "CustomerTask", entityId: task._id, changes: { title }, req }); } catch { /* ignore */ }
  return task;
};

export const getCustomerTask = async (id) => {
  const task = await CustomerTask.findById(id).populate("customer", "name email phone").populate("assignedTo", "name role employeeId").populate("relatedOrder", "orderNumber");
  if (!task) throw new AppError("Customer task not found", 404);
  return task;
};

export const updateCustomerTask = async (id, body, actor, req = null) => {
  const task = await CustomerTask.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!task) throw new AppError("Customer task not found", 404);
  try { await auditLog({ user: actor, action: "customer-task.update", entity: "CustomerTask", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return task;
};

export const deleteCustomerTask = async (id, actor, req = null) => {
  const task = await CustomerTask.findByIdAndDelete(id);
  if (!task) throw new AppError("Customer task not found", 404);
  try { await auditLog({ user: actor, action: "customer-task.delete", entity: "CustomerTask", entityId: id, changes: { title: task.title }, req }); } catch { /* ignore */ }
  return task;
};
