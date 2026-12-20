import mongoose from "mongoose";
import PurchaseOrder from "../model/PurchaseOrder.js";
import PurchaseRequest from "../model/PurchaseRequest.js";
import Supplier from "../model/Supplier.js";
import Warehouse from "../model/Warehouse.js";
import Product from "../model/Product.js";
import SupplierInvoice from "../model/SupplierInvoice.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { getSettingValue } from "../utils/systemSettings.js";

const poSeq = async () => {
  const count = await PurchaseOrder.countDocuments();
  return "PO-" + String(count + 1).padStart(6, "0");
};

const calcTotals = (items) => {
  let subtotal = 0, tax = 0, discount = 0;
  for (const it of items) {
    const qty = Math.max(parseInt(it.orderedQuantity) || 0, 0);
    const cost = Math.max(Number(it.unitPurchaseCost) || 0, 0);
    const lineTax = Math.max(Number(it.tax) || 0, 0);
    const lineDisc = Math.max(Number(it.discount) || 0, 0);
    subtotal += qty * cost;
    tax += lineTax;
    discount += lineDisc;
  }
  return { subtotal, tax, discount };
};

export const listPurchaseOrders = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.supplier) filter.supplier = q.supplier;
  if (q.destinationWarehouse) filter.destinationWarehouse = q.destinationWarehouse;
  if (user && user.isEmployee() && user.role !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    filter.destinationWarehouse = { $in: ids, ...(q.destinationWarehouse ? { $eq: q.destinationWarehouse } : {}) };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    PurchaseOrder.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("supplier", "name companyName")
      .populate("createdBy", "name email employeeId")
      .populate("approvedBy", "name email employeeId")
      .populate("destinationWarehouse", "name code")
      .populate("purchaseRequest", "requestNumber"),
    PurchaseOrder.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getPurchaseOrder = async (id) => {
  const po = await PurchaseOrder.findById(id)
    .populate("supplier", "name companyName phone email")
    .populate("createdBy", "name email employeeId")
    .populate("approvedBy", "name email employeeId")
    .populate("destinationWarehouse", "name code address")
    .populate("purchaseRequest", "requestNumber status");
  if (!po) throw new AppError("Purchase order not found", 404);
  return po;
};

export const createPurchaseOrder = async (body, actor, req = null) => {
  const { supplier, items, expectedDeliveryDate, destinationWarehouse, paymentTerms, notes, idempotencyKey, purchaseRequest } = body;
  if (!supplier) throw new AppError("Supplier is required", 400);
  if (!items || !items.length) throw new AppError("At least one item is required", 400);
  const supplierDoc = await Supplier.findById(supplier);
  if (!supplierDoc) throw new AppError("Supplier not found", 404);
  const warehouse = await Warehouse.findById(destinationWarehouse);
  if (!warehouse) throw new AppError("Destination warehouse not found", 404);
  await assertWarehouseAccess(actor, destinationWarehouse);

  let pr = null;
  if (purchaseRequest) {
    pr = await PurchaseRequest.findById(purchaseRequest);
    if (!pr) throw new AppError("Purchase request not found", 404);
    if (pr.status !== "approved") throw new AppError("Purchase request must be approved before creating a PO", 400);
  }

  const validatedItems = [];
  for (const it of items) {
    const product = await Product.findById(it.product);
    if (!product) throw new AppError(`Product ${it.product} not found`, 404);
    validatedItems.push({
      product: it.product,
      productVariant: it.productVariant || null,
      name: product.name,
      sku: it.sku || product.sku,
      orderedQuantity: Math.max(parseInt(it.orderedQuantity) || 1, 1),
      receivedQuantity: 0,
      unitPurchaseCost: Math.max(Number(it.unitPurchaseCost) || 0, 0),
      tax: Math.max(Number(it.tax) || 0, 0),
      discount: Math.max(Number(it.discount) || 0, 0),
      lineTotal: 0,
    });
  }
  const { subtotal, tax, discount } = calcTotals(validatedItems);
  const shippingCost = Math.max(Number(body.shippingCost) || 0, 0);
  const totalPurchaseAmount = subtotal + tax + shippingCost - discount;

  // Check for duplicate idempotency key before creating
  if (idempotencyKey) {
    const existing = await PurchaseOrder.findOne({ idempotencyKey });
    if (existing) throw new AppError(`Duplicate PO idempotency key: ${idempotencyKey}`, 409);
  }

  const po = await PurchaseOrder.create({
    poNumber: await poSeq(),
    supplier, supplierName: supplierDoc.name,
    items: validatedItems,
    subtotal, tax, discount, shippingCost, totalPurchaseAmount,
    expectedDeliveryDate,
    destinationWarehouse,
    paymentTerms: paymentTerms || supplierDoc.paymentTerms,
    createdBy: actor._id,
    createdByName: actor.name,
    purchaseRequest: pr ? pr._id : null,
    status: "draft",
    notes,
    idempotencyKey: idempotencyKey || undefined,
  });
  try { await auditLog({ user: actor, action: "purchase-order.create", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, supplier, total: totalPurchaseAmount }, req }); } catch { /* ignore */ }
  return po;
};

export const submitPurchaseOrder = async (id, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status !== "draft") throw new AppError(`Cannot submit a PO that is ${po.status}`, 400);
  po.status = "pending-approval";
  po.submittedAt = new Date();
  await po.save();
  try { await auditLog({ user: actor, action: "purchase-order.submit", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: "pending-approval" }, req }); } catch { /* ignore */ }
  return po;
};

export const approvePurchaseOrder = async (id, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status !== "pending-approval") throw new AppError(`Cannot approve a PO that is ${po.status}`, 400);

  // Config-based threshold: BRANCH_MANAGER can approve up to L1_MAX, above that requires BUSINESS_OWNER
  const l1Max = await getSettingValue(po.supplier ? await (await Supplier.findById(po.supplier))._id : po.supplier, "approval.purchase.L1_MAX", 100000);
  const totalAmount = po.totalPurchaseAmount || 0;
  const isAboveL1 = totalAmount > l1Max;

  if (isAboveL1 && actor.role !== "business-owner" && actor.role !== "admin") {
    throw new AppError(`PO total exceeds config.approval.purchase.L1_MAX (${l1Max}). Requires BUSINESS_OWNER approval.`, 403);
  }
  if (!isAboveL1 && !["branch-manager", "business-owner", "admin"].includes(actor.role)) {
    throw new AppError("Only BRANCH_MANAGER or BUSINESS_OWNER can approve this PO.", 403);
  }

  po.status = "approved";
  po.approvedBy = actor._id;
  po.approvedAt = new Date();
  await po.save();
  try { await auditLog({ user: actor, action: "purchase-order.approve", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: "approved", totalAmount, thresholdCheck: { l1Max, isAboveL1 } }, req }); } catch { /* ignore */ }
  return po;
};

export const rejectPurchaseOrder = async (id, { reason }, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status !== "pending-approval") throw new AppError(`Cannot reject a PO that is ${po.status}`, 400);
  po.status = "cancelled";
  po.rejectionReason = reason;
  await po.save();
  try { await auditLog({ user: actor, action: "purchase-order.reject", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: "cancelled", reason }, req }); } catch { /* ignore */ }
  return po;
};

export const sendPurchaseOrder = async (id, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status !== "approved") throw new AppError(`Cannot send a PO that is ${po.status}`, 400);
  po.status = "sent-to-supplier";
  po.sentAt = new Date();
  await po.save();
  try { await auditLog({ user: actor, action: "purchase-order.send", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: "sent-to-supplier" }, req }); } catch { /* ignore */ }
  return po;
};

export const cancelPurchaseOrder = async (id, { reason }, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (["fully-received", "cancelled"].includes(po.status)) throw new AppError(`Cannot cancel a PO that is ${po.status}`, 400);
  po.status = "cancelled";
  po.rejectionReason = reason || "Cancelled";
  await po.save();
  try { await auditLog({ user: actor, action: "purchase-order.cancel", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: "cancelled", reason }, req }); } catch { /* ignore */ }
  return po;
};

/**
 * Receive receipt for partial or full delivery.
 * Updates receivedQuantity per item and transitions status:
 *   - all items fully received → "fully-received"
 *   - at least one item partially received → "partially-received"
 *   - no items received → error
 */
export const receivePurchaseOrder = async (id, { items }, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status === "fully-received") throw new AppError("PO is already fully received", 400);
  if (po.status === "cancelled") throw new AppError("Cannot receive a cancelled PO", 400);
  if (!items || !Array.isArray(items) || items.length === 0) throw new AppError("At least one received item is required", 400);

  let totalReceived = 0;
  let totalOrdered = 0;
  const itemUpdates = [];

  for (const recv of items) {
    const poItem = po.items.find((it) => String(it.product) === String(recv.product) && String(it.productVariant || "") === String(recv.productVariant || ""));
    if (!poItem) throw new AppError(`Product ${recv.product} not found in PO items`, 404);
    const receivedQty = Math.max(parseInt(recv.receivedQuantity) || 0, 0);
    if (receivedQty > poItem.orderedQuantity - poItem.receivedQuantity) {
      throw new AppError(`Received quantity for ${poItem.sku} exceeds remaining ordered quantity`, 400);
    }
    poItem.receivedQuantity += receivedQty;
    totalOrdered += poItem.orderedQuantity;
    totalReceived += poItem.receivedQuantity;
    itemUpdates.push({ product: poItem.product, productVariant: poItem.productVariant, receivedQuantity: poItem.receivedQuantity });
  }

  await po.save();

  let newStatus = po.status;
  if (totalReceived >= totalOrdered) {
    newStatus = "fully-received";
  } else if (totalReceived > 0) {
    newStatus = "partially-received";
  }
  if (newStatus !== po.status) {
    po.status = newStatus;
    await po.save();
  }

  try { await auditLog({ user: actor, action: "purchase-order.receive", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, status: newStatus, items: itemUpdates }, req }); } catch { /* ignore */ }
  return po;
};

export const deletePurchaseOrder = async (id, actor, req = null) => {
  const po = await PurchaseOrder.findByIdAndDelete(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  try { await auditLog({ user: actor, action: "purchase-order.delete", entity: "PurchaseOrder", entityId: id, changes: { poNumber: po.poNumber }, req }); } catch { /* ignore */ }
  return po;
};

export const purchaseOrderAnalytics = async (q = {}, user = null) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.destinationWarehouse) filter.destinationWarehouse = q.destinationWarehouse;
  if (user && user.isEmployee() && user.role !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    filter.destinationWarehouse = { $in: ids };
  }
  const byStatus = await PurchaseOrder.aggregate([
    { $match: filter },
    { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$totalPurchaseAmount" } } },
  ]);
  const bySupplier = await PurchaseOrder.aggregate([
    { $match: filter },
    { $group: { _id: "$supplier", count: { $sum: 1 }, total: { $sum: "$totalPurchaseAmount" } } },
    { $lookup: { from: "suppliers", localField: "_id", foreignField: "_id", as: "s" } },
    { $unwind: "$s" },
    { $project: { _id: 0, supplier: "$s.name", count: 1, total: 1 } },
    { $sort: { total: -1 } },
  ]);
  const grandTotal = await PurchaseOrder.aggregate([
    { $match: filter },
    { $group: { _id: null, total: { $sum: "$totalPurchaseAmount" }, count: { $sum: 1 } } },
  ]);
  return {
    byStatus,
    bySupplier,
    grandTotal: grandTotal[0] || { total: 0, count: 0 },
  };
};
