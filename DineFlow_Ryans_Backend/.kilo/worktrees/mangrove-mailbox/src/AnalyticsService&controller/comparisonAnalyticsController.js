import catchAsync from "../utils/catchAsync.js";
import * as s from "./comparisonAnalyticsService.js";

export const getComparisonAnalytics = catchAsync(async (req, res) => {
  const data = await s.getComparisonAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});

export const getMultipleComparisonAnalytics = catchAsync(async (req, res) => {
  const data = await s.getMultipleComparisonAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
