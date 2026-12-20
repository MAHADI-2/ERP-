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
import { createGRN } from "../GoodsReceivedNoteService&controller/goodsReceivedNoteService.js";
import { getSettingValue } from "../utils/systemSettings.js";
import {
  parseNonnegativePurchaseValue,
  validatePurchaseAmounts,
  validatePurchaseTotal,
} from "../utils/purchaseValidation.js";
import { normalizeRole } from "../utils/employeeRoles.js";

const poSeq = async () => {
  const count = await PurchaseOrder.countDocuments();
  return "PO-" + String(count + 1).padStart(6, "0");
};

const calcTotals = (items) => {
  let subtotal = 0, tax = 0, discount = 0;
  for (const it of items) {
    const qty = Number(it.orderedQuantity);
    const cost = Number(it.unitPurchaseCost);
    const lineTax = Number(it.tax || 0);
    const lineDisc = Number(it.discount || 0);
    subtotal += qty * cost;
    tax += lineTax;
    discount += lineDisc;
  }
  return { subtotal, tax, discount };
};

const buildPurchaseOrderItems = async (items, companyId) => {
  await validatePurchaseAmounts(items, {
    companyId,
    quantityField: "orderedQuantity",
    unitCostField: "unitPurchaseCost",
  });
  const validatedItems = [];
  for (const item of items) {
    const product = await Product.findById(item.product);
    if (!product) throw new AppError(`Product ${item.product} not found`, 404);
    const quantity = Number(item.orderedQuantity);
    const unitPurchaseCost = Number(item.unitPurchaseCost);
    const tax = parseNonnegativePurchaseValue(item.tax ?? 0, "Item tax");
    const discount = parseNonnegativePurchaseValue(item.discount ?? 0, "Item discount");
    validatedItems.push({
      product: item.product,
      productVariant: item.productVariant || null,
      name: product.name,
      sku: item.sku || product.sku,
      orderedQuantity: quantity,
      receivedQuantity: 0,
      unitPurchaseCost,
      tax,
      discount,
      lineTotal: quantity * unitPurchaseCost + tax - discount,
    });
  }
  return validatedItems;
};

const validateSavedPurchaseOrder = async (po) => {
  const warehouse = await Warehouse.findById(po.destinationWarehouse).select("company");
  if (!warehouse) throw new AppError("Destination warehouse not found", 404);
  const amounts = await validatePurchaseAmounts(po.items, {
    companyId: warehouse.company,
    quantityField: "orderedQuantity",
    unitCostField: "unitPurchaseCost",
  });
  const { subtotal, tax, discount } = calcTotals(po.items);
  const shippingCost = parseNonnegativePurchaseValue(po.shippingCost || 0, "Shipping cost");
  const calculatedTotal = subtotal + tax + shippingCost - discount;
  await validatePurchaseTotal(calculatedTotal, warehouse.company);
  if (Number(po.totalPurchaseAmount) !== calculatedTotal || amounts.total !== subtotal) {
    throw new AppError("Purchase order totals do not match its validated line items", 409);
  }
  return { companyId: warehouse.company, totalAmount: calculatedTotal };
};

export const listPurchaseOrders = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.supplier) filter.supplier = q.supplier;
  if (q.destinationWarehouse) filter.destinationWarehouse = q.destinationWarehouse;
  if (user && user.isEmployee() && normalizeRole(user.role) !== "admin") {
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
      .populate("purchaseRequest", "requestNumber requestedBy"),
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
    if (await PurchaseOrder.exists({ purchaseRequest: pr._id, status: { $ne: "cancelled" } })) {
      throw new AppError("A duplicate purchase order already exists for this purchase request", 409);
    }
  }

  const validatedItems = await buildPurchaseOrderItems(items, warehouse.company);
  const { subtotal, tax, discount } = calcTotals(validatedItems);
  const shippingCost = parseNonnegativePurchaseValue(body.shippingCost ?? 0, "Shipping cost");
  const totalPurchaseAmount = subtotal + tax + shippingCost - discount;
  await validatePurchaseTotal(totalPurchaseAmount, warehouse.company);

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

export const updatePurchaseOrder = async (id, body, actor, req = null) => {
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found", 404);
  if (po.status !== "draft") throw new AppError("Only draft purchase orders can be edited", 400);
  if (String(po.createdBy) !== String(actor._id) && normalizeRole(actor.role) !== "admin") {
    throw new AppError("Not authorized to edit this purchase order", 403);
  }
  const destinationWarehouse = body.destinationWarehouse || po.destinationWarehouse;
  const warehouse = await Warehouse.findById(destinationWarehouse);
  if (!warehouse) throw new AppError("Destination warehouse not found", 404);
  await assertWarehouseAccess(actor, destinationWarehouse);
  const supplierId = body.supplier || po.supplier;
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) throw new AppError("Supplier not found", 404);
  const items = await buildPurchaseOrderItems(body.items || po.items, warehouse.company);
  const { subtotal, tax, discount } = calcTotals(items);
  const shippingCost = parseNonnegativePurchaseValue(body.shippingCost ?? po.shippingCost ?? 0, "Shipping cost");
  const totalPurchaseAmount = subtotal + tax + shippingCost - discount;
  await validatePurchaseTotal(totalPurchaseAmount, warehouse.company);
  po.supplier = supplierId;
  po.supplierName = supplier.name;
  po.items = items;
  po.destinationWarehouse = destinationWarehouse;
  po.subtotal = subtotal;
  po.tax = tax;
  po.discount = discount;
  po.shippingCost = shippingCost;
  po.totalPurchaseAmount = totalPurchaseAmount;
  if (body.expectedDeliveryDate !== undefined) po.expectedDeliveryDate = body.expectedDeliveryDate;
  if (body.paymentTerms !== undefined) po.paymentTerms = body.paymentTerms;
  if (body.notes !== undefined) po.notes = body.notes;
  await po.save({ runValidators: true });
  try { await auditLog({ user: actor, action: "purchase-order.update", entity: "PurchaseOrder", entityId: po._id, changes: { poNumber: po.poNumber, total: totalPurchaseAmount }, req }); } catch { /* ignore */ }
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
  const requesterIds = [po.createdBy];
  if (po.purchaseRequest) {
    const purchaseRequest = await PurchaseRequest.findById(po.purchaseRequest).select("requestedBy").lean();
    if (purchaseRequest?.requestedBy) requesterIds.push(purchaseRequest.requestedBy);
  }
  if (actor?._id && requesterIds.some((requesterId) => String(requesterId?._id || requesterId) === String(actor._id))) {
    throw new AppError("You cannot approve your own request.", 403);
  }

  const { companyId, totalAmount } = await validateSavedPurchaseOrder(po);
  if (normalizeRole(actor.role) !== "admin") {
    await assertWarehouseAccess(actor, po.destinationWarehouse);
  }
  if (normalizeRole(actor.role) === "business-owner" && String(actor.company || "") !== String(companyId || "")) {
    throw new AppError("Only the Business Owner of this company can approve this purchase order", 403);
  }
  const l1Max = await getSettingValue(companyId, "approval.purchase.L1_MAX", 100000);
  const isAboveL1 = totalAmount > l1Max;

  const actorRole = normalizeRole(actor.role);
  if (isAboveL1 && !["business-owner", "admin"].includes(actorRole)) {
    throw new AppError(`PO total exceeds config.approval.purchase.L1_MAX (${l1Max}). Requires BUSINESS_OWNER approval.`, 403);
  }
  if (!isAboveL1 && !["branch-manager", "business-owner", "admin"].includes(actorRole)) {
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
export const receivePurchaseOrder = async (id, { items, idempotencyKey }, actor, req = null) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError("At least one received item is required", 400);
  }
  const grn = await createGRN({ purchaseOrder: id, items, idempotencyKey }, actor, req);
  const po = await PurchaseOrder.findById(id);
  if (!po) throw new AppError("Purchase order not found after receipt", 404);
  try {
    await auditLog({
      user: actor,
      action: "purchase-order.receive",
      entity: "PurchaseOrder",
      entityId: po._id,
      changes: { poNumber: po.poNumber, status: po.status, grn: grn.grnNumber },
      req,
    });
  } catch { /* ignore */ }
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
