import catchAsync from "../utils/catchAsync.js";
import * as s from "./inventoryService.js";

export const listInventory = catchAsync(async (req, res) => {
  const result = await s.listInventory(req.query, req.user);
  if (!req.userPermissions?.has("finance.view")) {
    delete result.summary.inventoryValueAtCost;
    delete result.summary.inventoryValueAtRetail;
    delete result.summary.stockCostMissingCount;
  }
  res.json({ status: "success", data: result });
});
export const stockIn = catchAsync(async (req, res) => {
  const data = await s.stockIn(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const stockOut = catchAsync(async (req, res) => {
  const data = await s.stockOut(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const stockTransfer = catchAsync(async (req, res) => {
  const data = await s.stockTransfer(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const stockAdjustment = catchAsync(async (req, res) => {
  const data = await s.stockAdjustment(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const reserveInventory = catchAsync(async (req, res) => {
  const data = await s.reserveInventory(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const releaseInventory = catchAsync(async (req, res) => {
  const data = await s.releaseInventory(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const markDamaged = catchAsync(async (req, res) => {
  const data = await s.markDamaged(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const markReturned = catchAsync(async (req, res) => {
  const data = await s.markReturned(req.body, req.user, req);
  res.status(200).json({ status: "success", data });
});
export const listMovements = catchAsync(async (req, res) => {
  const result = await s.listMovements(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const approveStockTransfer = catchAsync(async (req, res) => {
  const data = await s.approveStockTransfer(req.params.id, req.user, req.body, req);
  res.json({ status: "success", data });
});
export const dispatchStockTransfer = catchAsync(async (req, res) => {
  const data = await s.dispatchStockTransfer(req.params.id, req.user, req.body, req);
  res.json({ status: "success", data });
});
export const receiveStockTransfer = catchAsync(async (req, res) => {
  const data = await s.receiveStockTransfer(req.params.id, req.user, req.body, req);
  res.json({ status: "success", data });
});
export const completeStockTransfer = catchAsync(async (req, res) => {
  const data = await s.completeStockTransfer(req.params.id, req.user, req.body, req);
  res.json({ status: "success", data });
});
export const lowStockAlerts = catchAsync(async (req, res) => {
  const result = await s.lowStockAlerts(req.query, req.user);
  res.json({ status: "success", data: result });
});