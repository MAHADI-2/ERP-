import catchAsync from "../utils/catchAsync.js";
import * as s from "./accountingPeriodService.js";

export const listAccountingPeriods = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.listAccountingPeriods(req.query, req.user) });
});
export const getAccountingPeriod = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getAccountingPeriod(req.params.id) });
});
export const createAccountingPeriod = catchAsync(async (req, res) => {
  const data = await s.createAccountingPeriod(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const closeAccountingPeriod = catchAsync(async (req, res) => {
  const data = await s.closeAccountingPeriod(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const reopenAccountingPeriod = catchAsync(async (req, res) => {
  const data = await s.reopenAccountingPeriod(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const accountingPeriodAnalytics = catchAsync(async (req, res) => {
  const data = await s.accountingPeriodAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
