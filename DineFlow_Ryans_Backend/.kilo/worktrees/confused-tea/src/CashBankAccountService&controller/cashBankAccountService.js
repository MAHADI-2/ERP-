import CashBankAccount from "../model/CashBankAccount.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listCashBankAccounts = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.type) filter.type = q.type;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { accountNumber: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CashBankAccount.find(filter).populate("company", "name code").populate("chartOfAccount", "name code").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    CashBankAccount.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCashBankAccount = async (body, actor, req = null) => {
  const { company, name, type } = body;
  if (!company || !name || !type) throw new AppError("Company, name, and type are required", 400);
  const account = await CashBankAccount.create(body);
  try { await auditLog({ user: actor, action: "cash-bank-account.create", entity: "CashBankAccount", entityId: account._id, changes: body, req }); } catch { /* ignore */ }
  return account;
};

export const updateCashBankAccount = async (id, body, actor, req = null) => {
  const account = await CashBankAccount.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!account) throw new AppError("Cash/bank account not found", 404);
  try { await auditLog({ user: actor, action: "cash-bank-account.update", entity: "CashBankAccount", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return account;
};

export const deleteCashBankAccount = async (id, actor, req = null) => {
  const account = await CashBankAccount.findByIdAndDelete(id);
  if (!account) throw new AppError("Cash/bank account not found", 404);
  try { await auditLog({ user: actor, action: "cash-bank-account.delete", entity: "CashBankAccount", entityId: id, changes: { name: account.name }, req }); } catch { /* ignore */ }
  return account;
};
