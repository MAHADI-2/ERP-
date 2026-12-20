import PickingInstruction from "../model/PickingInstruction.js";
import Order from "../model/Order.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listPickingInstructions = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.order) filter.order = q.order;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.status) filter.status = q.status;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (q.search) {
    filter.$or = [
      { orderNumber: { $regex: q.search, $options: "i" } },
      { warehouseName: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    PickingInstruction.find(filter).populate("order", "orderNumber").populate("warehouse", "name code").populate("assignedTo", "name role employeeId").populate("pickedBy", "name").populate("verifiedBy", "name").populate("packedBy", "name").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    PickingInstruction.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createPickingInstruction = async (body, actor, req = null) => {
  const { order, warehouse, items } = body;
  if (!order) throw new AppError("Order is required", 400);
  if (!warehouse) throw new AppError("Warehouse is required", 400);
  if (!items || !items.length) throw new AppError("At least one item is required", 400);

  const orderDoc = await Order.findById(order);
  if (!orderDoc) throw new AppError("Order not found", 404);
  const warehouseDoc = await Warehouse.findById(warehouse);
  if (!warehouseDoc) throw new AppError("Warehouse not found", 404);

  const existing = await PickingInstruction.findOne({ order });
  if (existing) throw new AppError("Picking instruction already exists for this order", 409);

  const instruction = await PickingInstruction.create({
    company: orderDoc.company || undefined,
    order, orderNumber: orderDoc.orderNumber,
    warehouse, warehouseName: warehouseDoc.name,
    status: "pending",
    assignedTo: body.assignedTo,
    assignedToName: body.assignedToName || "",
    items: items.map((it) => ({
      product: it.product,
      productVariant: it.productVariant || null,
      name: it.name || "",
      sku: it.sku || "",
      location: it.location || "",
      quantityOrdered: Math.max(parseInt(it.quantityOrdered) || 1, 1),
      quantityPicked: 0,
      quantityPacked: 0,
      status: "pending",
      shortageQuantity: 0,
      shortageReason: it.shortageReason || "",
    })),
    packageInfo: body.packageInfo || {},
    notes: body.notes || "",
  });
  try { await auditLog({ user: actor, action: "picking-instruction.create", entity: "PickingInstruction", entityId: instruction._id, changes: { orderNumber: instruction.orderNumber }, req }); } catch { /* ignore */ }
  return instruction;
};

export const getPickingInstruction = async (id) => {
  const instruction = await PickingInstruction.findById(id).populate("order", "orderNumber").populate("warehouse", "name code").populate("assignedTo", "name role employeeId").populate("pickedBy", "name").populate("verifiedBy", "name").populate("packedBy", "name");
  if (!instruction) throw new AppError("Picking instruction not found", 404);
  return instruction;
};

export const updatePickingInstruction = async (id, body, actor, req = null) => {
  const instruction = await PickingInstruction.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!instruction) throw new AppError("Picking instruction not found", 404);
  try { await auditLog({ user: actor, action: "picking-instruction.update", entity: "PickingInstruction", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return instruction;
};

export const deletePickingInstruction = async (id, actor, req = null) => {
  const instruction = await PickingInstruction.findByIdAndDelete(id);
  if (!instruction) throw new AppError("Picking instruction not found", 404);
  try { await auditLog({ user: actor, action: "picking-instruction.delete", entity: "PickingInstruction", entityId: id, changes: { orderNumber: instruction.orderNumber }, req }); } catch { /* ignore */ }
  return instruction;
};
