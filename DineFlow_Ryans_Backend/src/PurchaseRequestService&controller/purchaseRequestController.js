import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import PurchaseRequest from "../model/PurchaseRequest.js";
import * as s from "./purchaseRequestService.js";

export const listPurchaseRequests = catchAsync(async (req, res) => {
  const result = await s.listPurchaseRequests(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const getPurchaseApprovalDelegates = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getPurchaseApprovalDelegates(req.user) });
});
export const setPurchaseApprovalDelegates = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.setPurchaseApprovalDelegates(req.body.delegateIds, req.user, req) });
});
export const getPurchaseRequest = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getPurchaseRequest(req.params.id, req.user) });
});
export const createPurchaseRequest = catchAsync(async (req, res) => {
  const data = await s.createPurchaseRequest(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updatePurchaseRequest = catchAsync(async (req, res) => {
  const data = await s.updatePurchaseRequest(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const flagInvalidPurchaseRequests = catchAsync(async (req, res) => {
  const apply = req.body?.apply === true;
  const data = await s.runPurchaseRequestCorrectionAudit(req.user, apply);
  res.json({ status: "success", data });
});
export const submitPurchaseRequest = catchAsync(async (req, res) => {
  const data = await s.submitPurchaseRequest(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const approvePurchaseRequest = catchAsync(async (req, res) => {
  const purchaseRequest = await PurchaseRequest.findById(req.params.id).select("requestedBy");
  if (purchaseRequest && String(purchaseRequest.requestedBy) === String(req.user._id)) {
    throw new AppError("You cannot approve your own purchase request.", 403);
  }
  const data = await s.approvePurchaseRequest(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const rejectPurchaseRequest = catchAsync(async (req, res) => {
  const data = await s.rejectPurchaseRequest(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deletePurchaseRequest = catchAsync(async (req, res) => {
  await s.deletePurchaseRequest(req.params.id, req.user, req);
  res.json({ status: "success", message: "Purchase request deleted" });
});
