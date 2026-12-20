import Expense from "../model/Expense.js";
import User from "../model/User.js";
import ExpenseCategory from "../model/ExpenseCategory.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import Branch from "../model/Branch.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";
import {
  assertRegionalScope,
  getActiveEmployeeAssignments,
} from "../utils/employeeRegionAccess.js";
import { getSettingValue } from "../utils/systemSettings.js";
import { normalizeRole } from "../utils/employeeRoles.js";

const EXPENSE_L1_MAX_KEY = "approval.expense.L1_MAX";
const expenseRegionFields = ["division", "district", "upazila", "warehouse", "branch"];

const employeeExpenseFilter = async (user) => {
  const assignments = await getActiveEmployeeAssignments(user);
  if (!assignments.length) return { _id: { $in: [] } };
  const scopes = assignments.map((assignment) => Object.fromEntries(
    expenseRegionFields
      .filter((field) => assignment[field])
      .map((field) => [field, assignment[field]])
  ));
  return { $or: scopes };
};

const companyExpenseFilter = async (user) => {
  if (!user.company) return { _id: { $in: [] } };
  const [branches, warehouses] = await Promise.all([
    Branch.find({ company: user.company }).distinct("_id"),
    Warehouse.find({ company: user.company }).distinct("_id"),
  ]);
  const companyEmployees = await User.find({
    $or: [
      { company: user.company },
      ...(branches.length ? [{ branch: { $in: branches } }] : []),
      ...(warehouses.length ? [{ assignedWarehouse: { $in: warehouses } }] : []),
    ],
  }).distinct("_id");
  return {
    $or: [
      { company: user.company },
      ...(branches.length ? [{ branch: { $in: branches } }] : []),
      ...(warehouses.length ? [{ warehouse: { $in: warehouses } }] : []),
      ...(companyEmployees.length ? [{ authorizedBy: { $in: companyEmployees } }] : []),
    ],
  };
};

const applyExpenseAccessFilter = async (filter, user) => {
  if (!user?.isEmployee?.()) return;
  const role = normalizeRole(user.role) || String(user.role || "").toLowerCase();
  if (role === "admin") return;
  if (role === "business-owner" || role === "accountant") {
    if (role === "business-owner" && !user.company) {
      throw new AppError("Business owner account is not associated with a company", 403);
    }
    const companyFilter = await companyExpenseFilter(user);
    if (Object.keys(companyFilter).length) Object.assign(filter, companyFilter);
    return;
  }
  Object.assign(filter, await employeeExpenseFilter(user));
};

const resolveExpenseCompany = async (expense, session) => {
  if (expense.company) return expense.company;
  if (expense.branch) {
    let query = Branch.findById(expense.branch).select("company");
    if (session) query = query.session(session);
    const branch = await query.lean();
    if (branch?.company) return branch.company;
  }
  if (expense.warehouse) {
    let query = Warehouse.findById(expense.warehouse).select("company");
    if (session) query = query.session(session);
    const warehouse = await query.lean();
    if (warehouse?.company) return warehouse.company;
  }
  const requester = await User.findById(expense.authorizedBy).select("company").session(session || null).lean();
  return requester?.company || null;
};

const resolveExpenseScope = async (body, actor) => {
  const requested = Object.fromEntries(
    expenseRegionFields.filter((field) => body[field]).map((field) => [field, body[field]])
  );
  if (!actor?.isEmployee?.() || String(actor.role).toLowerCase() === "admin") return requested;

  if (Object.keys(requested).length) {
    await assertRegionalScope(actor, requested);
    return requested;
  }

  const assignments = await getActiveEmployeeAssignments(actor);
  if (assignments.length !== 1) {
    throw new AppError(
      assignments.length
        ? "Select one assigned region before creating an expense"
        : "Your employee profile has no active branch assignment. Ask an administrator to assign your branch before creating an expense.",
      assignments.length ? 400 : 403,
    );
  }
  const assignedScope = Object.fromEntries(
    expenseRegionFields
      .filter((field) => assignments[0][field])
      .map((field) => [field, assignments[0][field]])
  );
  if (!Object.keys(assignedScope).length) {
    throw new AppError(
      "Your employee profile has no supported branch or regional assignment. Ask an administrator to assign your branch before creating an expense.",
      403,
    );
  }
  return assignedScope;
};

export const listExpenses = async (q = {}, user = null) => {
  const filter = {};
  if (q.category) filter.category = q.category;
  if (q.status) filter.status = q.status;
  if (q.from || q.to) {
    filter.date = {};
    if (q.from) filter.date.$gte = new Date(q.from);
    if (q.to) filter.date.$lte = new Date(q.to);
  }
  await applyExpenseAccessFilter(filter, user);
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
  const categoryName = category?.name || String(body.category || "").trim();
  if (!categoryName) throw new AppError("Expense category is required", 400);
  const scope = await resolveExpenseScope(body, actor);
  const expense = await Expense.create([{
    company: actor.company,
    amount: body.amount,
    date: body.date,
    description: body.description,
    reference: body.reference,
    referenceModel: body.referenceModel,
    referenceId: body.referenceId,
    category: categoryName,
    categoryId: category?._id,
    ...scope,
    authorizedBy: actor._id,
    authorizedByName: actor.name,
    status: "pending-approval",
  }]);
  const item = expense[0];
  try { await auditLog({ user: actor, action: "expense.create", entity: "Expense", entityId: item._id, changes: body, req }); } catch { /* ignore */ }
  return item;
};

export const updateExpense = async (id, body, actor, req = null) => {
  if (["amount", "date", "division", "district", "upazila", "warehouse", "branch"].some((key) => body[key] !== undefined)) {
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
      company: current.company,
      sourceType: "expense_void",
      sourceId: current._id,
      expense: current._id,
      division: current.division,
      district: current.district,
      upazila: current.upazila,
      warehouse: current.warehouse,
      branch: current.branch,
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
 *   BRANCH_MANAGER / ACCOUNTANT ≤ approval.expense.L1_MAX
 *   BUSINESS_OWNER             > approval.expense.L1_MAX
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
    const company = await resolveExpenseCompany(expense, session) || actor.company;
    const role = normalizeRole(actor.role) || String(actor.role || "").toLowerCase();
    if (role !== "admin" && String(company || "") !== String(actor.company || "")) {
      throw new AppError("Not authorized to approve expenses for another company", 403);
    }
    if (role === "branch-manager") {
      const requestedScope = Object.fromEntries(
        expenseRegionFields.filter((field) => expense[field]).map((field) => [field, expense[field]])
      );
      await assertRegionalScope(actor, requestedScope, session);
    }
    const l1Max = await getSettingValue(company, EXPENSE_L1_MAX_KEY, 25000, session);

    let allowed = false;
    if (["branch-manager", "accountant"].includes(role) && amount <= l1Max) allowed = true;
    else if (role === "business-owner" && amount > l1Max) allowed = true;

    if (!allowed) {
      throw new AppError(
        `${role || "this role"} cannot approve expense of ${amount} (L1_MAX=${l1Max})`,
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
        company,
        currency: "BDT",
        sourceType: "expense",
        sourceId: expense._id,
        expense: expense._id,
        division: expense.division,
        district: expense.district,
        upazila: expense.upazila,
        warehouse: expense.warehouse,
        branch: expense.branch,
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
  await applyExpenseAccessFilter(filter, user);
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
