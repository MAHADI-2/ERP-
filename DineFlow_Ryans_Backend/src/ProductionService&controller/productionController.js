import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as s from "./productionService.js";

export const createBom = catchAsync(async (req, res) => {
  const data = await s.createBom(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const listBoms = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.listBoms(req.query, req.user) });
});
export const getBom = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getBom(req.params.id) });
});
export const createProductionOrder = catchAsync(async (req, res) => {
  const data = await s.createProductionOrder(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const listProductionOrders = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.listProductionOrders(req.query, req.user) });
});
export const getProductionOrder = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getProductionOrder(req.params.id) });
});
export const reserveMaterials = catchAsync(async (req, res) => {
  const data = await s.reserveMaterials(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const consumeMaterials = catchAsync(async (req, res) => {
  const data = await s.consumeMaterials(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const completeProduction = catchAsync(async (req, res) => {
  const data = await s.completeProduction(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const cancelProductionOrder = catchAsync(async (req, res) => {
  const data = await s.cancelProductionOrder(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const productionAnalytics = catchAsync(async (req, res) => {
  const data = await s.productionAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
