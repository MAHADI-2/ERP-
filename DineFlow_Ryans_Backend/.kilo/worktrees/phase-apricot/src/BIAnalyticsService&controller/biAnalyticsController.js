import catchAsync from "../utils/catchAsync.js";
import { biAnalyticsService } from "./biAnalyticsService.js";

export const getCustomerRetention = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getCustomerRetentionRate(req.query, req.user);
  res.json({ status: "success", data });
});

export const getCustomerRetentionRate = getCustomerRetention;

export const getRepeatPurchaseRate = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getRepeatPurchaseRate(req.query, req.user);
  res.json({ status: "success", data });
});

export const getInventoryTurnover = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getInventoryTurnover(req.query, req.user);
  res.json({ status: "success", data });
});

export const getStockAging = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getStockAging(req.query, req.user);
  res.json({ status: "success", data });
});

export const getSupplierPerformance = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getSupplierPerformance(req.query, req.user);
  res.json({ status: "success", data });
});

export const getDeliveryPerformance = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getDeliveryPerformance(req.query, req.user);
  res.json({ status: "success", data });
});

export const getBranchPerformance = catchAsync(async (req, res) => {
  const data = await biAnalyticsService.getBranchPerformance(req.query, req.user);
  res.json({ status: "success", data });
});

export const getReturnRate = catchAsync(async (req, res) => {
  const { from, to } = req.query;
  const Return = (await import("../model/Return.js")).default;
  const match = { createdAt: {} };
  if (req.query.from) match.createdAt.$gte = new Date(req.query.from);
  if (req.query.to) match.createdAt.$lte = new Date(req.query.to);
  
  const [totalDelivered, totalReturned] = await Promise.all([
    Return.countDocuments({ orderStatus: "delivered" }),
    Return.countDocuments({ status: { $in: ["approved", "resolved"] } })
  ]);
  
  const returnRate = totalDelivered > 0 ? (totalReturned / totalDelivered) * 100 : 0;
  res.json({ status: "success", data: { returnRate: Math.round(returnRate * 100) / 100, totalDelivered, totalReturned } });
});

