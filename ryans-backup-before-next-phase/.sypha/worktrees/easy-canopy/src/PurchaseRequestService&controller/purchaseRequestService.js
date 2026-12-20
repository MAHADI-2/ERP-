import mongoose from "mongoose";
import PurchaseRequest from "../model/PurchaseRequest.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Supplier from "../model/Supplier.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { getSettingValue } from "../utils/systemSettings.js";

const poSeq = async () => {
  const count = await PurchaseRequest.countDocuments();
  return "PRQ-" + String(count + 1).padStart(6, "0");
};

export const listPurchaseRequests = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.requestedBy) filter.requestedBy = q.requestedBy;
  if (q.targetWarehouse) filter.targetWarehouse = q.targetWarehouse;
  if (user && user.isEmployee() && user.role !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    filter.targetWarehouse = { $in: ids, ...(q.targetWarehouse ? { $eq: q.targetWarehouse } : {}) };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    PurchaseRequest.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("requestedBy", "name email employeeId")
      .populate("approvedBy", "name email employeeId")
      .populate("targetWarehouse", "name code")
      .populate("preferredSupplier", "name companyName"),
    PurchaseRequest.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getPurchaseRequest = async (id) => {
  const pr = await PurchaseRequest.findById(id)
    .populate("requestedBy", "name email employeeId")
    .populate("approvedBy", "name email employeeId")
    .populate("targetWarehouse", "name code")
    .populate("preferredSupplier", "name companyName")
    .populate("items.product", "name sku")
    .populate("items.productVariant", "name sku");
  if (!pr) throw new AppError("Purchase request not found", 404);
  return pr;
};

export const createPurchaseRequest = async (body, actor, req = null) => {
  const { items, targetWarehouse, preferredSupplier, notes } = body;
  if (!items || !items.length) throw new AppError("At least one item is required", 400);
  const warehouse = await Warehouse.findById(targetWarehouse);
  if (!warehouse) throw new AppError("Target warehouse not found", 404);
  await assertWarehouseAccess(actor, targetWarehouse);
  if (preferredSupplier) {
    const supplier = await Supplier.findById(preferredSupplier);
    if (!supplier) throw new AppError("Preferred supplier not found", 404);
  }
  const validatedItems = [];
  for (const it of items) {
    const product = await Product.findById(it.product);
    if (!product) throw new AppError(`Product ${it.product} not found`, 404);
    let variant = null;
    if (it.productVariant) {
      variant = await ProductVariant.findById(it.productVariant);
      if (!variant || String(variant.product) !== String(it.product)) throw new AppError(`Variant ${it.productVariant} not found for product`, 404);
    }
    validatedItems.push({
      product: it.product,
      productVariant: it.productVariant || null,
      name: product.name,
      sku: variant ? variant.sku : product.sku,
      quantity: Math.max(parseInt(it.quantity) || 1, 1),
      expectedPurchasePrice: Math.max(Number(it.expectedPurchasePrice) || 0, 0),
      reason: it.reason || "",
    });
  }
  const pr = await PurchaseRequest.create({
    requestNumber: await poSeq(),
    requestedBy: actor._id,
    requestedByName: actor.name,
    items: validatedItems,
    targetWarehouse,
    preferredSupplier: preferredSupplier || null,
    status: "draft",
    notes,
  });
  try { await auditLog({ user: actor, action: "purchase-request.create", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, items: validatedItems.length }, req }); } catch { /* ignore */ }
  return pr;
};

export const submitPurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (String(pr.requestedBy) !== String(actor._id) && actor.role !== "admin") throw new AppError("Not authorized to submit this request", 403);
  if (pr.status !== "draft") throw new AppError(`Cannot submit a request that is ${pr.status}`, 400);
  pr.status = "submitted";
  pr.submittedAt = new Date();
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.submit", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "submitted" }, req }); } catch { /* ignore */ }
  return pr;
};

export const approvePurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (pr.status !== "submitted") throw new AppError(`Cannot approve a request that is ${pr.status}`, 400);

  // Config-based threshold: BRANCH_MANAGER can approve up to L1_MAX, above that requires BUSINESS_OWNER
  const totalExpected = pr.items.reduce((sum, it) => sum + (it.quantity || 0) * (it.expectedPurchasePrice || 0), 0);
  const l1Max = await getSettingValue(pr.targetWarehouse || pr.company, "approval.purchase.L1_MAX", 100000);
  const isAboveL1 = totalExpected > l1Max;

  if (isAboveL1 && actor.role !== "business-owner" && actor.role !== "admin") {
    throw new AppError(`PR total exceeds config.approval.purchase.L1_MAX (${l1Max}). Requires BUSINESS_OWNER approval.`, 403);
  }
  if (!isAboveL1 && !["branch-manager", "business-owner", "admin"].includes(actor.role)) {
    throw new AppError("Only BRANCH_MANAGER or BUSINESS_OWNER can approve this PR.", 403);
  }

  pr.status = "approved";
  pr.approvedBy = actor._id;
  pr.approvedAt = new Date();
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.approve", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "approved", totalExpected, thresholdCheck: { l1Max, isAboveL1 } }, req }); } catch { /* ignore */ }
  return pr;
};

export const rejectPurchaseRequest = async (id, { reason }, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (pr.status !== "submitted") throw new AppError(`Cannot reject a request that is ${pr.status}`, 400);
  pr.status = "rejected";
  pr.rejectionReason = reason;
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.reject", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "rejected", reason }, req }); } catch { /* ignore */ }
  return pr;
};

export const deletePurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findByIdAndDelete(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  try { await auditLog({ user: actor, action: "purchase-request.delete", entity: "PurchaseRequest", entityId: id, changes: { requestNumber: pr.requestNumber }, req }); } catch { /* ignore */ }
  return pr;
};
