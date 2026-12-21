import mongoose from "mongoose";
import PurchaseRequest from "../model/PurchaseRequest.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Supplier from "../model/Supplier.js";
import Warehouse from "../model/Warehouse.js";
import User from "../model/User.js";
import PurchaseApprovalDelegate from "../model/PurchaseApprovalDelegate.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import { getSettingValue } from "../utils/systemSettings.js";
import { validatePurchaseAmounts } from "../utils/purchaseValidation.js";

const poSeq = async () => {
  const count = await PurchaseRequest.countDocuments();
  return "PRQ-" + String(count + 1).padStart(6, "0");
};

const getPurchaseRequestCompanyId = async (purchaseRequest) => {
  const warehouseId = purchaseRequest.targetWarehouse?._id || purchaseRequest.targetWarehouse;
  const warehouse = await Warehouse.findById(warehouseId).select("company").lean();
  return warehouse?.company || null;
};

const getReferenceId = (value) => value?._id || value?.id || value;

const buildPurchaseRequestItems = async (items, companyId) => {
  await validatePurchaseAmounts(items, {
    companyId,
    quantityField: "quantity",
    unitCostField: "expectedPurchasePrice",
  });
  const validatedItems = [];
  for (const item of items) {
    const product = await Product.findById(item.product);
    if (!product) throw new AppError(`Product ${item.product} not found`, 404);
    let variant = null;
    if (item.productVariant) {
      variant = await ProductVariant.findById(item.productVariant);
      if (!variant || String(variant.product) !== String(item.product)) {
        throw new AppError(`Variant ${item.productVariant} not found for product`, 404);
      }
    }
    validatedItems.push({
      product: item.product,
      productVariant: item.productVariant || null,
      name: product.name,
      sku: variant ? variant.sku : product.sku,
      quantity: Number(item.quantity),
      expectedPurchasePrice: Number(item.expectedPurchasePrice),
      reason: item.reason || "",
    });
  }
  return validatedItems;
};

export const flagInvalidPurchaseRequests = async ({ companyId = null, apply = false } = {}) => {
  const requests = await PurchaseRequest.find({})
    .populate("targetWarehouse", "company")
    .select("requestNumber items targetWarehouse needsCorrection correctionReason")
    .lean();
  const flagged = [];
  const cleared = [];
  for (const request of requests) {
    const requestCompany = request.targetWarehouse?.company;
    if (companyId && String(requestCompany || "") !== String(companyId)) continue;
    let validationError = null;
    try {
      await validatePurchaseAmounts(request.items, {
        companyId: requestCompany,
        quantityField: "quantity",
        unitCostField: "expectedPurchasePrice",
      });
    } catch (error) {
      validationError = error;
    }
    if (validationError) {
      flagged.push({ id: request._id, requestNumber: request.requestNumber, reason: validationError.message });
      if (apply) {
        await PurchaseRequest.updateOne(
          { _id: request._id },
          {
            $set: {
              needsCorrection: true,
              correctionReason: validationError.message,
              correctionFlaggedAt: new Date(),
            },
          },
        );
      }
    } else if (request.needsCorrection) {
      cleared.push({ id: request._id, requestNumber: request.requestNumber });
      if (apply) {
        await PurchaseRequest.updateOne(
          { _id: request._id },
          { $set: { needsCorrection: false }, $unset: { correctionReason: "", correctionFlaggedAt: "" } },
        );
      }
    }
  }
  return { dryRun: !apply, flagged, cleared };
};

export const runPurchaseRequestCorrectionAudit = async (actor, apply = false) => {
  const role = normalizeRole(actor?.role);
  if (!["admin", "business-owner"].includes(role)) {
    throw new AppError("Only Super Admin or Business Owner may flag purchase requests for correction", 403);
  }
  if (role === "business-owner" && !actor.company) {
    throw new AppError("Business Owner must be assigned to a company", 403);
  }
  return flagInvalidPurchaseRequests({ companyId: role === "business-owner" ? actor.company : null, apply });
};

const isBusinessOwnerForPurchaseRequest = async (user, companyId, warehouseId) => {
  if (normalizeRole(user?.role) !== "business-owner") return false;
  if (companyId && String(getReferenceId(user.company) || "") === String(getReferenceId(companyId))) {
    return true;
  }
  if (!warehouseId) return false;
  const assignedWarehouseIds = await getAssignedWarehouseIds(user);
  return assignedWarehouseIds.some((id) => String(id) === String(getReferenceId(warehouseId)));
};

const isPurchaseRequestDelegate = async (user, companyId) => {
  if (!user?._id || !companyId) return false;
  return Boolean(await PurchaseApprovalDelegate.exists({ company: companyId, delegates: user._id }));
};

const isPurchaseFallbackApprover = async (user, purchaseRequest, companyId) => {
  const role = normalizeRole(user?.role);
  if (role === "business-owner") {
    return isBusinessOwnerForPurchaseRequest(user, companyId, purchaseRequest.targetWarehouse);
  }
  if (role === "operations-manager") {
    const warehouseId = getReferenceId(purchaseRequest.targetWarehouse);
    return (await getAssignedWarehouseIds(user)).some((id) => String(id) === String(warehouseId));
  }
  return role === "procurement-manager" &&
    String(getReferenceId(user?.company) || "") === String(getReferenceId(companyId) || "");
};

const canApprovePurchaseRequestForUser = async (purchaseRequest, user, totalExpected, l1Max) => {
  const role = normalizeRole(user?.role);
  if (!user?._id || String(getReferenceId(purchaseRequest.requestedBy)) === String(user._id)) return false;
  if (role === "admin") return true;
  const companyId = await getPurchaseRequestCompanyId(purchaseRequest);
  const requester = await User.findById(getReferenceId(purchaseRequest.requestedBy)).select("role").lean();
  if (normalizeRole(requester?.role) === "branch-manager" && totalExpected <= l1Max) {
    return isPurchaseFallbackApprover(user, purchaseRequest, companyId);
  }
  if (totalExpected <= l1Max) {
    return role === "branch-manager" &&
      (await getAssignedWarehouseIds(user)).some((id) => String(id) === String(purchaseRequest.targetWarehouse?._id || purchaseRequest.targetWarehouse));
  }
  return await isBusinessOwnerForPurchaseRequest(user, companyId, purchaseRequest.targetWarehouse) ||
    isPurchaseRequestDelegate(user, companyId);
};

export const listPurchaseRequests = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.requestedBy) filter.requestedBy = q.requestedBy;
  if (q.targetWarehouse) filter.targetWarehouse = q.targetWarehouse;
  if (q.search) {
    const search = String(q.search).trim();
    if (search) {
      filter.$or = [
        { requestNumber: { $regex: search, $options: "i" } },
        { requestedByName: { $regex: search, $options: "i" } },
        { "items.name": { $regex: search, $options: "i" } },
        { "items.sku": { $regex: search, $options: "i" } },
      ];
    }
  }
  if (user && user.isEmployee() && normalizeRole(user.role) !== "admin") {
    const role = normalizeRole(user.role);
    const delegateCompanyIds = role === "business-owner"
      ? []
      : await PurchaseApprovalDelegate.find({ delegates: user._id }).distinct("company");
    const ids = role === "business-owner"
      ? user.company ? await Warehouse.find({ company: user.company }).distinct("_id") : await getAssignedWarehouseIds(user)
      : delegateCompanyIds.length
        ? await Warehouse.find({ company: { $in: delegateCompanyIds } }).distinct("_id")
        : await getAssignedWarehouseIds(user);
    filter.targetWarehouse = { $in: ids, ...(q.targetWarehouse ? { $eq: q.targetWarehouse } : {}) };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    PurchaseRequest.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("requestedBy", "name email employeeId")
      .populate("approvedBy", "name email employeeId")
      .populate("targetWarehouse", "name code company")
      .populate("preferredSupplier", "name companyName"),
    PurchaseRequest.countDocuments(filter),
  ]);
  const itemsWithApprovalPermission = await Promise.all(items.map(async (request) => {
    const warehouse = request.targetWarehouse;
    const l1Max = await getSettingValue(warehouse?.company, "approval.purchase.L1_MAX", 100000);
    const totalExpected = request.items.reduce(
      (sum, item) => sum + (item.quantity || 0) * (item.expectedPurchasePrice || 0),
      0
    );
    const result = request.toObject();
    result.canApprove = request.status === "submitted" &&
      await canApprovePurchaseRequestForUser(request, user, totalExpected, l1Max);
    return result;
  }));
  return { items: itemsWithApprovalPermission, total, page, pages: Math.ceil(total / limit) };
};

export const getPurchaseApprovalDelegates = async (actor) => {
  if (normalizeRole(actor?.role) !== "business-owner") {
    throw new AppError("Only a Business Owner can manage purchase approval delegates", 403);
  }
  if (!actor.company) throw new AppError("Business Owner must be assigned to a company", 400);
  const record = await PurchaseApprovalDelegate.findOne({ company: actor.company })
    .populate("delegates", "name email role status isBlocked");
  return record?.delegates || [];
};

export const setPurchaseApprovalDelegates = async (delegateIds, actor, req = null) => {
  if (normalizeRole(actor?.role) !== "business-owner") {
    throw new AppError("Only a Business Owner can manage purchase approval delegates", 403);
  }
  if (!actor.company) throw new AppError("Business Owner must be assigned to a company", 400);
  if (!Array.isArray(delegateIds)) throw new AppError("delegateIds must be an array", 400);
  const ids = [...new Set(delegateIds.map(String))];
  if (ids.length) {
    const users = await User.find({
      _id: { $in: ids },
      company: actor.company,
      status: "active",
      isBlocked: false,
      role: { $nin: ["admin", "business-owner"] },
    }).select("_id");
    if (users.length !== ids.length) {
      throw new AppError("Delegates must be active employees in your company and cannot be Admins or Business Owners", 400);
    }
  }
  const previous = await PurchaseApprovalDelegate.findOne({ company: actor.company }).select("delegates").lean();
  if (!ids.length) {
    await PurchaseApprovalDelegate.deleteOne({ company: actor.company });
    const { invalidateWorkspace } = await import("../EmployeeService&controller/workspaceService.js");
    for (const id of previous?.delegates || []) invalidateWorkspace(id);
    return [];
  }
  const record = await PurchaseApprovalDelegate.findOneAndUpdate(
    { company: actor.company },
    { $set: { delegates: ids, updatedBy: actor._id } },
    { upsert: true, returnDocument: "after", runValidators: true }
  ).populate("delegates", "name email role status isBlocked");
  const { invalidateWorkspace } = await import("../EmployeeService&controller/workspaceService.js");
  for (const id of [...(previous?.delegates || []), ...ids]) invalidateWorkspace(id);
  try {
    await auditLog({
      user: actor,
      action: "purchase-request.delegates.update",
      entity: "PurchaseApprovalDelegate",
      entityId: record._id,
      changes: { delegateIds: ids },
      req,
    });
  } catch { /* ignore */ }
  return record.delegates;
};

export const getPurchaseRequest = async (id, user = null) => {
  const pr = await PurchaseRequest.findById(id)
    .populate("requestedBy", "name email employeeId")
    .populate("approvedBy", "name email employeeId")
    .populate("targetWarehouse", "name code company")
    .populate("preferredSupplier", "name companyName")
    .populate("items.product", "name sku")
    .populate("items.productVariant", "name sku");
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (user && normalizeRole(user.role) !== "admin") {
    const companyId = pr.targetWarehouse?.company;
    const isOwnerOfCompany = await isBusinessOwnerForPurchaseRequest(
      user,
      companyId,
      pr.targetWarehouse?._id || pr.targetWarehouse
    );
    if (!isOwnerOfCompany && !(await isPurchaseRequestDelegate(user, companyId))) {
      await assertWarehouseAccess(user, pr.targetWarehouse?._id || pr.targetWarehouse);
    }
  }
  const approval = await getApprovalRequirement(pr);
  const result = pr.toObject();
  result.canApprove = pr.status === "submitted" &&
    await canApprovePurchaseRequestForUser(pr, user, approval.totalExpected, approval.l1Max);
  return result;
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
  const validatedItems = await buildPurchaseRequestItems(items, warehouse.company);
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

export const updatePurchaseRequest = async (id, body, actor, req = null) => {
  const request = await PurchaseRequest.findById(id);
  if (!request) throw new AppError("Purchase request not found", 404);
  if (request.status !== "draft") throw new AppError("Only draft purchase requests can be edited", 400);
  if (String(request.requestedBy) !== String(actor._id) && normalizeRole(actor.role) !== "admin") {
    throw new AppError("Not authorized to edit this purchase request", 403);
  }
  const targetWarehouse = body.targetWarehouse || request.targetWarehouse;
  const warehouse = await Warehouse.findById(targetWarehouse);
  if (!warehouse) throw new AppError("Target warehouse not found", 404);
  await assertWarehouseAccess(actor, targetWarehouse);
  const items = body.items || request.items;
  request.items = await buildPurchaseRequestItems(items, warehouse.company);
  request.targetWarehouse = targetWarehouse;
  if (body.preferredSupplier !== undefined) {
    if (body.preferredSupplier) {
      const supplier = await Supplier.findById(body.preferredSupplier);
      if (!supplier) throw new AppError("Preferred supplier not found", 404);
    }
    request.preferredSupplier = body.preferredSupplier || null;
  }
  if (body.notes !== undefined) request.notes = body.notes;
  request.needsCorrection = false;
  request.correctionReason = undefined;
  request.correctionFlaggedAt = undefined;
  await request.save();
  try { await auditLog({ user: actor, action: "purchase-request.update", entity: "PurchaseRequest", entityId: request._id, changes: { requestNumber: request.requestNumber, items: request.items.length }, req }); } catch { /* ignore */ }
  return request;
};

export const submitPurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (String(pr.requestedBy) !== String(actor._id) && actor.role !== "admin") throw new AppError("Not authorized to submit this request", 403);
  if (pr.status !== "draft") throw new AppError(`Cannot submit a request that is ${pr.status}`, 400);
  await getApprovalRequirement(pr);
  pr.status = "submitted";
  pr.submittedAt = new Date();
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.submit", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "submitted" }, req }); } catch { /* ignore */ }
  return pr;
};

const getApprovalRequirement = async (pr) => {
  const companyId = await getPurchaseRequestCompanyId(pr);
  let totalExpected;
  try {
    ({ total: totalExpected } = await validatePurchaseAmounts(pr.items, {
      companyId,
      quantityField: "quantity",
      unitCostField: "expectedPurchasePrice",
    }));
  } catch (error) {
    await PurchaseRequest.updateOne(
      { _id: pr._id },
      {
        $set: {
          needsCorrection: true,
          correctionReason: error.message,
          correctionFlaggedAt: new Date(),
        },
      },
    );
    throw error;
  }
  const l1Max = await getSettingValue(companyId, "approval.purchase.L1_MAX", 100000);
  const isAboveL1 = totalExpected > l1Max;
  return { totalExpected, l1Max, isAboveL1, companyId };
};

const assertPurchaseRequestApprovalRole = async (approval, purchaseRequest, actor) => {
  const role = normalizeRole(actor.role);
  if (String(purchaseRequest.requestedBy) === String(actor._id)) {
    throw new AppError("A purchase request cannot be approved by its requester", 403);
  }
  if (role === "admin") return;
  const requester = await User.findById(purchaseRequest.requestedBy).select("role").lean();
  if (
    normalizeRole(requester?.role) === "branch-manager" &&
    !approval.isAboveL1 &&
    await isPurchaseFallbackApprover(actor, purchaseRequest, approval.companyId)
  ) return;
  if (approval.isAboveL1 && await isBusinessOwnerForPurchaseRequest(
    actor,
    approval.companyId,
    purchaseRequest.targetWarehouse
  )) return;
  if (approval.isAboveL1 && await isPurchaseRequestDelegate(actor, approval.companyId)) return;
  if (!approval.isAboveL1 && role === "branch-manager") {
    await assertWarehouseAccess(actor, purchaseRequest.targetWarehouse);
    return;
  }
  if (!approval.isAboveL1 && normalizeRole(requester?.role) === "branch-manager") {
    throw new AppError("A Branch Manager's purchase request requires an Operations Manager, Procurement Manager, or Business Owner.", 403);
  }
  if (approval.isAboveL1) {
    throw new AppError(`PR total exceeds config.approval.purchase.L1_MAX (${approval.l1Max}). Requires the company Business Owner or a designated delegate.`, 403);
  }
  throw new AppError("Only the assigned Branch Manager can approve this PR.", 403);
};

export const approvePurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (pr.status !== "submitted") throw new AppError(`Cannot approve a request that is ${pr.status}`, 400);
  if (String(getReferenceId(pr.requestedBy)) === String(getReferenceId(actor?._id))) {
    throw new AppError("You cannot approve your own request.", 403);
  }
  const approval = await getApprovalRequirement(pr);
  await assertPurchaseRequestApprovalRole(approval, pr, actor);

  pr.status = "approved";
  pr.approvedBy = actor._id;
  pr.approvedAt = new Date();
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.approve", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "approved", totalExpected: approval.totalExpected, thresholdCheck: { l1Max: approval.l1Max, isAboveL1: approval.isAboveL1 } }, req }); } catch { /* ignore */ }
  return pr;
};

export const rejectPurchaseRequest = async (id, { reason }, actor, req = null) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  if (pr.status !== "submitted") throw new AppError(`Cannot reject a request that is ${pr.status}`, 400);
  await assertPurchaseRequestApprovalRole(await getApprovalRequirement(pr), pr, actor);
  const rejectionReason = String(reason || "").trim();
  if (!rejectionReason) throw new AppError("A rejection reason is required", 400);
  if (rejectionReason.length > 1000) throw new AppError("Rejection reason cannot exceed 1000 characters", 400);
  pr.status = "rejected";
  pr.rejectionReason = rejectionReason;
  await pr.save();
  try { await auditLog({ user: actor, action: "purchase-request.reject", entity: "PurchaseRequest", entityId: pr._id, changes: { requestNumber: pr.requestNumber, status: "rejected", reason: rejectionReason }, req }); } catch { /* ignore */ }
  return pr;
};

export const deletePurchaseRequest = async (id, actor, req = null) => {
  const pr = await PurchaseRequest.findByIdAndDelete(id);
  if (!pr) throw new AppError("Purchase request not found", 404);
  try { await auditLog({ user: actor, action: "purchase-request.delete", entity: "PurchaseRequest", entityId: id, changes: { requestNumber: pr.requestNumber }, req }); } catch { /* ignore */ }
  return pr;
};
