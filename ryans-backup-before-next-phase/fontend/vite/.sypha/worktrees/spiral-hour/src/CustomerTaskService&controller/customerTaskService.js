import CustomerTask from "../model/CustomerTask.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listCustomerTasks = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.customer) filter.customer = q.customer;
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.priority) filter.priority = q.priority;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (q.search) {
    filter.$or = [
      { title: { $regex: q.search, $options: "i" } },
      { description: { $regex: q.search, $options: "i" } },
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
