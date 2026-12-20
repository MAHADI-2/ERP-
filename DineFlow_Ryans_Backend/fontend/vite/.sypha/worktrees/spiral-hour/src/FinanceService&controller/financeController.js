import catchAsync from "../utils/catchAsync.js";
import * as s from "./financeService.js";

export const getComprehensiveFinancialReport = catchAsync(async (req, res) => {
  const data = await s.getComprehensiveFinancialReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getSalesReport = catchAsync(async (req, res) => {
  const data = await s.getSalesReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getOutstandingBalances = catchAsync(async (req, res) => {
  const data = await s.getOutstandingBalances(req.query, req.user);
  res.json({ status: "success", data });
});

export const getWarehousePerformance = catchAsync(async (req, res) => {
  const data = await s.getWarehousePerformance(req.query, req.user);
  res.json({ status: "success", data });
});

export const getInventoryValuationReport = catchAsync(async (req, res) => {
  const data = await s.getInventoryValuationReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getStockMovementReport = catchAsync(async (req, res) => {
  const data = await s.getStockMovementReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getCustomerLTVReport = catchAsync(async (req, res) => {
  const data = await s.getCustomerLTVReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getRefundReturnRateReport = catchAsync(async (req, res) => {
  const data = await s.getRefundReturnRateReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const getTaxReport = catchAsync(async (req, res) => {
  const data = await s.getTaxReport(req.query, req.user);
  res.json({ status: "success", data });
});

export const verifyFinancialTransaction = catchAsync(async (req, res) => {
  const data = await s.verifyFinancialTransaction(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
