import PickingInstruction from "../model/PickingInstruction.js";
import Order from "../model/Order.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { lookupBarcode } from "../ProductService&controller/productService.js";

export const listPickingInstructions = async (q = {}, actor = null) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.order) filter.order = q.order;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.status) filter.status = q.status;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (actor?.isEmployee?.() && actor.role !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(actor);
    if (q.warehouse) {
      await assertWarehouseAccess(actor, q.warehouse);
    } else {
      filter.warehouse = { $in: warehouseIds || [] };
    }
  }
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
  await assertWarehouseAccess(actor, warehouseDoc._id);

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

export const getPickingInstruction = async (id, actor = null) => {
  const instruction = await PickingInstruction.findById(id).populate("order", "orderNumber").populate("warehouse", "name code").populate("assignedTo", "name role employeeId").populate("pickedBy", "name").populate("verifiedBy", "name").populate("packedBy", "name");
  if (!instruction) throw new AppError("Picking instruction not found", 404);
  await assertWarehouseAccess(actor, instruction.warehouse?._id || instruction.warehouse);
  return instruction;
};

export const scanPickingInstruction = async (id, { value, phase } = {}, actor, req = null) => {
  const barcode = String(value || "").trim();
  if (!barcode) throw new AppError("Barcode or SKU is required", 400);
  if (!["pick", "pack"].includes(phase)) throw new AppError("phase must be pick or pack", 400);

  const instruction = await PickingInstruction.findById(id);
  if (!instruction) throw new AppError("Picking instruction not found", 404);
  await assertWarehouseAccess(actor, instruction.warehouse);
  if (["cancelled", "completed"].includes(instruction.status)) {
    throw new AppError(`Cannot scan items while instruction is ${instruction.status}`, 409);
  }

  const match = await lookupBarcode(barcode);
  if (!match.found) throw new AppError(`No product or variant matches "${barcode}"`, 404);
  const productId = String(match.product._id);
  const itemKey = String(match.item._id || "");
  const itemSku = String(match.item.sku || "");
  const line = instruction.items.find((candidate) =>
    String(candidate.product) === productId &&
    (match.type === "variant"
      ? String(candidate.productVariant || "") === itemKey || candidate.sku === itemSku
      : !candidate.productVariant)
  );
  if (!line) throw new AppError("Scanned product is not on this picking instruction", 409);

  if (phase === "pick") {
    if (Number(line.quantityPicked || 0) >= Number(line.quantityOrdered)) {
      throw new AppError("The ordered quantity for this item has already been picked", 409);
    }
    line.quantityPicked = Number(line.quantityPicked || 0) + 1;
    line.status = line.quantityPicked >= line.quantityOrdered ? "picked" : "pending";
    instruction.status = instruction.items.every((item) => Number(item.quantityPicked || 0) >= Number(item.quantityOrdered))
      ? "picked"
      : "picking";
    instruction.pickedBy = actor?._id;
    instruction.pickedByName = actor?.name || "";
    instruction.pickedAt = new Date();
  } else {
    const allPicked = instruction.items.every((item) => Number(item.quantityPicked || 0) >= Number(item.quantityOrdered));
    if (!allPicked) throw new AppError("All ordered quantities must be picked before packing", 409);
    if (Number(line.quantityPacked || 0) >= Number(line.quantityPicked || 0)) {
      throw new AppError("This item has no remaining picked quantity to pack", 409);
    }
    line.quantityPacked = Number(line.quantityPacked || 0) + 1;
    line.status = line.quantityPacked >= line.quantityOrdered ? "packed" : "picked";
    instruction.status = instruction.items.every((item) => Number(item.quantityPacked || 0) >= Number(item.quantityOrdered))
      ? "packed"
      : "picked";
    instruction.packedBy = actor?._id;
    instruction.packedByName = actor?.name || "";
    instruction.packedAt = new Date();
    const packageInfo = instruction.packageInfo?.toObject
      ? instruction.packageInfo.toObject()
      : instruction.packageInfo || {};
    instruction.packageInfo = { ...packageInfo, packedAt: instruction.packedAt };
  }

  await instruction.save();
  if (instruction.order) {
    const order = await Order.findById(instruction.order);
    if (order) {
      if (phase === "pick" && ["processing", "confirmed", "pending"].includes(order.orderStatus)) {
        order.orderStatus = "picking";
        await order.save();
      }
      if (phase === "pack" && instruction.status === "packed" && order.orderStatus !== "packed") {
        order.orderStatus = "packed";
        await order.save();
      }
    }
  }
  await auditLog({
    user: actor,
    action: `picking-instruction.${phase}.scan`,
    entity: "PickingInstruction",
    entityId: instruction._id,
    changes: { barcode, itemSku, phase },
    req,
  });
  return instruction;
};

export const updatePickingInstruction = async (id, body, actor, req = null) => {
  const existing = await PickingInstruction.findById(id);
  if (!existing) throw new AppError("Picking instruction not found", 404);
  await assertWarehouseAccess(actor, existing.warehouse);
  const instruction = await PickingInstruction.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  try { await auditLog({ user: actor, action: "picking-instruction.update", entity: "PickingInstruction", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return instruction;
};

export const deletePickingInstruction = async (id, actor, req = null) => {
  const existing = await PickingInstruction.findById(id);
  if (!existing) throw new AppError("Picking instruction not found", 404);
  await assertWarehouseAccess(actor, existing.warehouse);
  const instruction = await PickingInstruction.findByIdAndDelete(id);
  try { await auditLog({ user: actor, action: "picking-instruction.delete", entity: "PickingInstruction", entityId: id, changes: { orderNumber: instruction.orderNumber }, req }); } catch { /* ignore */ }
  return instruction;
};
