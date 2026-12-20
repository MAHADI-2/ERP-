import catchAsync from "../utils/catchAsync.js";
import * as s from "./purchaseOrderService.js";

export const listPurchaseOrders = catchAsync(async (req, res) => {
  const result = await s.listPurchaseOrders(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const getPurchaseOrder = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getPurchaseOrder(req.params.id) });
});
export const createPurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.createPurchaseOrder(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const submitPurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.submitPurchaseOrder(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const approvePurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.approvePurchaseOrder(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const rejectPurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.rejectPurchaseOrder(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const sendPurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.sendPurchaseOrder(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const cancelPurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.cancelPurchaseOrder(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const receivePurchaseOrder = catchAsync(async (req, res) => {
  const data = await s.receivePurchaseOrder(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deletePurchaseOrder = catchAsync(async (req, res) => {
  await s.deletePurchaseOrder(req.params.id, req.user, req);
  res.json({ status: "success", message: "Purchase order deleted" });
});
export const purchaseOrderAnalytics = catchAsync(async (req, res) => {
  const data = await s.purchaseOrderAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
