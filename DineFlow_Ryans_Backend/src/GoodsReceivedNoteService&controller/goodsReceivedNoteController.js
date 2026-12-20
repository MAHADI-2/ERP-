import catchAsync from "../utils/catchAsync.js";
import * as s from "./goodsReceivedNoteService.js";

export const listGRNs = catchAsync(async (req, res) => {
  const result = await s.listGRNs(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const listReceivablePurchaseOrders = catchAsync(async (req, res) => {
  const items = await s.listReceivablePurchaseOrders(req.user);
  res.json({ status: "success", data: { items, total: items.length } });
});
export const getGRN = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getGRN(req.params.id) });
});
export const createGRN = catchAsync(async (req, res) => {
  const data = await s.createGRN(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateGRNQualityInspection = catchAsync(async (req, res) => {
  const data = await s.updateGRNQualityInspection(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const cancelGRN = catchAsync(async (req, res) => {
  const data = await s.cancelGRN(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteGRN = catchAsync(async (req, res) => {
  await s.deleteGRN(req.params.id, req.user, req);
  res.json({ status: "success", message: "GRN deleted" });
});
export const grnAnalytics = catchAsync(async (req, res) => {
  const data = await s.grnAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
