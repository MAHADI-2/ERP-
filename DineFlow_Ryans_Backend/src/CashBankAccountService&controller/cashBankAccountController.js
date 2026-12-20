import catchAsync from "../utils/catchAsync.js";
import * as s from "./cashBankAccountService.js";

export const listCashBankAccounts = catchAsync(async (req, res) => {
  const result = await s.listCashBankAccounts(req.query);
  res.json({ status: "success", data: result });
});
export const createCashBankAccount = catchAsync(async (req, res) => {
  const data = await s.createCashBankAccount(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCashBankAccount = catchAsync(async (req, res) => {
  const data = await s.updateCashBankAccount(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCashBankAccount = catchAsync(async (req, res) => {
  await s.deleteCashBankAccount(req.params.id, req.user, req);
  res.json({ status: "success", message: "Cash/bank account deleted" });
});
