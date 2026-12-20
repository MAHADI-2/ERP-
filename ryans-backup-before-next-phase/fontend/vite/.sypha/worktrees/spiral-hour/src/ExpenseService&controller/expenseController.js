import catchAsync from "../utils/catchAsync.js";
import * as s from "./expenseService.js";

export const listExpenses = catchAsync(async (req, res) => {
  const result = await s.listExpenses(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createExpense = catchAsync(async (req, res) => {
  const data = await s.createExpense(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateExpense = catchAsync(async (req, res) => {
  const data = await s.updateExpense(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteExpense = catchAsync(async (req, res) => {
  await s.deleteExpense(req.params.id, req.user, req);
  res.json({ status: "success", message: "Expense deleted" });
});
export const approveExpense = catchAsync(async (req, res) => {
  const data = await s.approveExpense(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const rejectExpense = catchAsync(async (req, res) => {
  const data = await s.rejectExpense(req.params.id, req.user, req.body, req);
  res.json({ status: "success", data });
});
export const expenseSummary = catchAsync(async (req, res) => {
  const data = await s.expenseSummary(req.query, req.user);
  res.json({ status: "success", data });
});
export const listExpenseCategories = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.listExpenseCategories() });
});
export const createExpenseCategory = catchAsync(async (req, res) => {
  const data = await s.createExpenseCategory(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateExpenseCategory = catchAsync(async (req, res) => {
  const data = await s.updateExpenseCategory(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deactivateExpenseCategory = catchAsync(async (req, res) => {
  const data = await s.deactivateExpenseCategory(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
