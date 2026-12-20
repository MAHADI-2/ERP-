import catchAsync from "../utils/catchAsync.js";
import * as s from "./dashboardService.js";

export const getDashboard = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getDashboard() }));

export const getStaffDashboard = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getStaffDashboard(req.user) }));

export const getStaffReports = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getStaffReports(req.query, req.user) }));

export const getPeriodCloseStatus = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getPeriodCloseStatus(req.user) }));

export const getPaymentVerificationList = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getPaymentVerificationList(req.query, req.user) }));

export const getCustomerVisits = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getCustomerVisits(req.query, req.user) }));

export const getSalesTargets = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getSalesTargets(req.query, req.user) }));

export const getComprehensiveDashboard = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getComprehensiveDashboard(req.query, req.user) }));

export const getAdminStats = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getAdminStats() }));

export const getRevenueReport = catchAsync(async (req, res) => {
  const data = await s.getRevenueReport(req.query.range, req.query.from, req.query.to);
  res.json({ status: "success", data });
});

export const getFinancialReport = catchAsync(async (req, res) => {
  const data = await s.getFinancialReport(req.query.from, req.query.to);
  res.json({ status: "success", data });
});

export const getRegionalAnalytics = catchAsync(async (req, res) => {
  const data = await s.getRegionalAnalytics(req.query, req.user, req.query.range, req.query.from, req.query.to);
  res.json({ status: "success", data });
});

export const getRegionalInventory = catchAsync(async (req, res) => {
  const data = await s.getRegionalInventory(req.query, req.user);
  res.json({ status: "success", data });
});

export const getRegionalTeam = catchAsync(async (req, res) => {
  const data = await s.getRegionalTeam(req.query, req.user);
  res.json({ status: "success", data });
});

export const getOrdersByMetric = catchAsync(async (req, res) => {
  const data = await s.getOrdersByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getInventoryByMetric = catchAsync(async (req, res) => {
  const data = await s.getInventoryByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getCustomersByMetric = catchAsync(async (req, res) => {
  const data = await s.getCustomersByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getTimeseries = catchAsync(async (req, res) => {
  const data = await s.getTimeseries(req.query.range, req.query, req.user);
  res.json({ status: "success", data });
});

export const getRegionalDashboard = catchAsync(async (req, res) => {
  const data = await s.getRegionalDashboard(req.params.regionType, req.params.regionId, req.user, req.query.range, req.query.from, req.query.to);
  res.json({ status: "success", data });
});
