import catchAsync from "../utils/catchAsync.js";
import * as s from "./stockValuationService.js";

export const getInventoryValuation = catchAsync(async (req, res) => {
  const data = await s.getInventoryValuation(req.params.productId, req.params.warehouseId, req.query.method);
  res.json({ status: "success", data });
});
export const getWarehouseValuation = catchAsync(async (req, res) => {
  const data = await s.getWarehouseValuation(req.params.warehouseId, req.query.method);
  res.json({ status: "success", data });
});
export const getCompanyValuation = catchAsync(async (req, res) => {
  const data = await s.getCompanyValuation(req.query.method);
  res.json({ status: "success", data });
});
export const getLowStockValuation = catchAsync(async (req, res) => {
  const data = await s.getLowStockValuation(req.params.warehouseId, req.query.method);
  res.json({ status: "success", data });
});
