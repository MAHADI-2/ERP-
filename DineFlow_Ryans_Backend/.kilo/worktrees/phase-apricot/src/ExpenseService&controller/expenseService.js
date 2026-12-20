import Expense from "../model/Expense.js";
import User from "../model/User.js";
import ExpenseCategory from "../model/ExpenseCategory.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";
import { employeeRegionFilter } from "../utils/employeeRegionAccess.js";
import { getSettingValue } from "../utils/systemSettings.js";

const EXPENSE_L1_MAX_KEY = "approval.expense.L1_MAX";
const EXPENSE_L2_MAX_KEY = "approval.expense.L2_MAX";

export const listExpenses = async (q = {}, user = null) => {
  const filter = {};
  if (q.category) filter.category = q.category;
  if (q.from || q.to) {
    filter.date = {};
    if (q.from) filter.date.$gte = new Date(q.from);
    if (q.to) filter.date.$lte = new Date(q.to);
  }
  if (user && user.isEmployee() && user.role !== "admin") {
    Object.assign(filter, await employeeRegionFilter(user));
  }
  filter.isVoided = { $ne: true };
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 200);
  const [items, total] = await Promise.all([
    Expense.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("authorizedBy", "name role employeeId"),
    Expense.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createExpense = async (body, actor, req = null) => {
  let category = null;
  if (body.categoryId) {
    category = await ExpenseCategory.findOne({ _id: body.categoryId, isActive: true });
    if (!category) throw new AppError("Active expense category not found", 400);
  }
  const categoryName = category?.name || body.category;
  if (!categoryName) throw new AppError("Expense category is required", 400);
  const expense = await Expense.create([{
    ...body,
    category: categoryName,
    categoryId: category?._id,
    authorizedBy: actor._id,
    authorizedByName: actor.name,
    status: "pending-approval",
  }]);
  const item = expense[0];
  try { await auditLog({ user: actor, action: "expense.create", entity: "Expense", entityId: item._id, changes: body, req }); } catch { /* ignore */ }
  return item;
};

export const updateExpense = async (id, body, actor, req = null) => {
  if (["amount", "date", "division", "district", "upazila", "warehouse"].some((key) => body[key] !== undefined)) {
    throw new AppError("Posted expense amount, date, and region are immutable; void and re-enter the expense", 409);
  }
  const updates = {};
  for (const key of ["description", "reference", "category"]) {
    if (body[key] !== undefined) updates[key] = body[key];
  }
  const expense = await Expense.findOneAndUpdate(
    { _id: id, isVoided: { $ne: true } },
    updates,
{ returnDocument: "after", runValidators: true }
  );
  if (!expense) throw new AppError("Active expense not found", 404);
  try { await auditLog({ user: actor, action: "expense.update", entity: "Expense", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return expense;
};

export const deleteExpense = async (id, actor, req = null) => {
  const expense = await withTransaction(async (session) => {
    const current = await Expense.findOne({ _id: id, isVoided: { $ne: true } }).session(session);
    if (!current) throw new AppError("Active expense not found", 404);
    const voidedAt = new Date();
    current.isVoided = true;
    current.voidedAt = voidedAt;
    current.voidedBy = actor._id;
    await current.save({ session });
    await FinancialTransaction.create([{
      type: "expense_reversal",
      amount: current.amount,
      sourceType: "expense_void",
      sourceId: current._id,
      expense: current._id,
      division: current.division,
      district: current.district,
      upazila: current.upazila,
      warehouse: current.warehouse,
      occurredAt: voidedAt,
      idempotencyKey: `expense-reversal:${current._id}`,
      description: `Void expense ${current._id}`,
    }], { session });
    return current;
  });
  try { await auditLog({ user: actor, action: "expense.void", entity: "Expense", entityId: id, changes: { category: expense.category, amount: expense.amount }, req }); } catch { /* ignore */ }
  return expense;
};

/**
 * Approve an expense. Config-based thresholds (no hardcoded numbers):
 *   BRANCH_MANAGER  ≤ approval.expense.L1_MAX
 *   ACCOUNTANT      L1_MAX < amount ≤ approval.expense.L2_MAX
 *   BUSINESS_OWNER  > approval.expense.L2_MAX
 * On approval, creates the FinancialTransaction ledger entry exactly once.
 */
export const approveExpense = async (id, actor, req = null) => {
  return withTransaction(async (session) => {
    const expense = await Expense.findOne({ _id: id, isVoided: { $ne: true } }).session(session);
    if (!expense) throw new AppError("Active expense not found", 404);
    if (expense.status !== "pending-approval") {
      throw new AppError(`Cannot approve an expense that is ${expense.status}`, 400);
    }

    const amount = Number(expense.amount || 0);
    const company = expense.company;
    const l1Max = await getSettingValue(company, EXPENSE_L1_MAX_KEY, 25000, session);
    const l2Max = await getSettingValue(company, EXPENSE_L2_MAX_KEY, 100000, session);
    const role = String(actor.role || "").toLowerCase();

    let allowed = false;
    if (role === "branch-manager" && amount <= l1Max) allowed = true;
    else if (role === "accountant" && amount > l1Max && amount <= l2Max) allowed = true;
    else if (role === "business-owner" && amount > l2Max) allowed = true;
    else if (actor.role === "admin") allowed = true;

    if (!allowed) {
      throw new AppError(
        `${role || "this role"} cannot approve expense of ${amount} (L1_MAX=${l1Max}, L2_MAX=${l2Max})`,
        403,
      );
    }

    expense.status = "approved";
    expense.approvedBy = actor._id;
    expense.approvedByName = actor.name;
    expense.approvedAt = new Date();
    await expense.save({ session });

    // Create the ledger entry exactly once (idempotent).
    const idempotencyKey = `expense:${expense._id}`;
    const existing = await FinancialTransaction.findOne({ idempotencyKey }).session(session);
    if (!existing) {
      await FinancialTransaction.create([{
        type: "expense",
        amount: expense.amount,
        currency: "BDT",
        sourceType: "expense",
        sourceId: expense._id,
        expense: expense._id,
        division: expense.division,
        district: expense.district,
        upazila: expense.upazila,
        warehouse: expense.warehouse,
        occurredAt: expense.date,
        idempotencyKey,
        description: expense.description || expense.category,
      }], { session });
    }

    try { await auditLog({ user: actor, action: "expense.approve", entity: "Expense", entityId: expense._id, changes: { status: "approved", amount: expense.amount }, req }); } catch { /* ignore */ }
    return expense;
  });
};

/**
 * Reject an expense (only pending-approval expenses can be rejected).
 */
export const rejectExpense = async (id, actor, { reason } = {}, req = null) => {
  const expense = await Expense.findOne({ _id: id, isVoided: { $ne: true } });
  if (!expense) throw new AppError("Active expense not found", 404);
  if (expense.status !== "pending-approval") {
    throw new AppError(`Cannot reject an expense that is ${expense.status}`, 400);
  }
  expense.status = "rejected";
  expense.rejectedBy = actor._id;
  expense.rejectedByName = actor.name;
  expense.rejectedAt = new Date();
  expense.rejectionReason = reason || null;
  await expense.save();
  try { await auditLog({ user: actor, action: "expense.reject", entity: "Expense", entityId: expense._id, changes: { status: "rejected", reason }, req }); } catch { /* ignore */ }
  return expense;
};

export const expenseSummary = async (q = {}, user = null) => {
  const filter = {};
  if (q.from || q.to) {
    filter.date = {};
    if (q.from) filter.date.$gte = new Date(q.from);
    if (q.to) filter.date.$lte = new Date(q.to);
  }
  if (user && user.isEmployee() && user.role !== "admin") {
    Object.assign(filter, await employeeRegionFilter(user));
  }
  filter.isVoided = { $ne: true };
  const summary = await Expense.aggregate([
    { $match: filter },
    { $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);
  const grandTotal = await Expense.aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: "$amount" } } }]);
  return { summary, grandTotal: grandTotal[0]?.total || 0 };
};

export const listExpenseCategories = () => ExpenseCategory.find().sort({ name: 1 });

export const createExpenseCategory = async (body, actor, req = null) => {
  const category = await ExpenseCategory.create(body);
  await auditLog({ user: actor, action: "expense-category.create", entity: "ExpenseCategory", entityId: category._id, changes: body, req });
  return category;
};

export const updateExpenseCategory = async (id, body, actor, req = null) => {
  const category = await ExpenseCategory.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!category) throw new AppError("Expense category not found", 404);
  await auditLog({ user: actor, action: "expense-category.update", entity: "ExpenseCategory", entityId: id, changes: body, req });
  return category;
};

export const deactivateExpenseCategory = async (id, actor, req = null) => {
  const category = await ExpenseCategory.findByIdAndUpdate(id, { isActive: false }, { returnDocument: "after" });
  if (!category) throw new AppError("Expense category not found", 404);
  await auditLog({ user: actor, action: "expense-category.deactivate", entity: "ExpenseCategory", entityId: id, req });
  return category;
};
