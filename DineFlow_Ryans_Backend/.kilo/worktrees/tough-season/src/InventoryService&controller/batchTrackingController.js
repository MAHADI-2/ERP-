import * as s from "./batchTrackingService.js";
import catchAsync from "../../src/utils/catchAsync.js";

export const expiryReport = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.expiryReport(req.user, req.query),
}));
export const allocateFefo = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.allocateFefo(req.body),
}));
export const disposeBatch = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.disposeBatch(req.user, req.body),
}));
