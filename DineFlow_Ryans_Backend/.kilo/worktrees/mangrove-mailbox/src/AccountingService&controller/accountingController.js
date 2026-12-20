import catchAsync from "../utils/catchAsync.js";
import * as s from "./accountingService.js";

export const listChartOfAccounts = catchAsync(async (req, res) => {
  const result = await s.listChartOfAccounts(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createChartOfAccount = catchAsync(async (req, res) => {
  const data = await s.createChartOfAccount(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateChartOfAccount = catchAsync(async (req, res) => {
  const data = await s.updateChartOfAccount(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteChartOfAccount = catchAsync(async (req, res) => {
  await s.deleteChartOfAccount(req.params.id, req.user, req);
  res.json({ status: "success", message: "Chart of account deleted" });
});
export const listJournalEntries = catchAsync(async (req, res) => {
  const result = await s.listJournalEntries(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createJournalEntry = catchAsync(async (req, res) => {
  const data = await s.createJournalEntry(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const submitJournalEntry = catchAsync(async (req, res) => {
  const data = await s.submitJournalEntry(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const approveJournalEntry = catchAsync(async (req, res) => {
  const data = await s.approveJournalEntry(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const postJournalEntry = catchAsync(async (req, res) => {
  const data = await s.postJournalEntry(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const getGeneralLedger = catchAsync(async (req, res) => {
  const data = await s.getGeneralLedger(req.query, req.user);
  res.json({ status: "success", data });
});
export const getProfitAndLoss = catchAsync(async (req, res) => {
  const data = await s.getProfitAndLoss(req.query, req.user);
  res.json({ status: "success", data });
});
export const getBalanceSheet = catchAsync(async (req, res) => {
  const data = await s.getBalanceSheet(req.query, req.user);
  res.json({ status: "success", data });
});
