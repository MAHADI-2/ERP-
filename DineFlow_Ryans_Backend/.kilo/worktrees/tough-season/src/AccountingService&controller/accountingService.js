import mongoose from "mongoose";
import ChartOfAccount from "../model/ChartOfAccount.js";
import Company from "../model/Company.js";
import JournalEntry from "../model/JournalEntry.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";
import { assertPostablePeriod } from "./accountingPeriodService.js";

const ACCOUNT_TYPES = new Set(["asset", "liability", "equity", "revenue", "expense"]);
const DEBIT_NORMAL_TYPES = new Set(["asset", "expense"]);
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const isValidDate = (value) => !value || Number.isFinite(new Date(value).getTime());

const assertCompanyAccess = (company, actor) => {
  if (!actor || actor.role === "admin") return;
  if (!actor.company || String(actor.company) !== String(company)) {
    throw new AppError("Not authorized for this company", 403);
  }
};

const scopedFilter = (q, actor) => {
  const filter = {};
  if (actor && actor.role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    if (q.company && String(q.company) !== String(actor.company)) throw new AppError("Not authorized for this company", 403);
    filter.company = actor.company;
  } else if (q.company) {
    filter.company = q.company;
  }
  return filter;
};

const validateParentAccount = async (parentAccount, company, session, { excludedId = null, type, currency } = {}) => {
  if (!parentAccount) return;
  if (excludedId && String(parentAccount) === String(excludedId)) {
    throw new AppError("An account cannot be its own parent", 400);
  }
  let query = ChartOfAccount.findOne({ _id: parentAccount, company, isActive: true });
  if (session) query = query.session(session);
  const parent = await query;
  if (!parent) throw new AppError("Parent account must be active and belong to the same company", 400);
  if (type && parent.type !== type) throw new AppError("Parent and child accounts must have the same account type", 400);
  if (currency && parent.currency !== String(currency).toUpperCase()) {
    throw new AppError("Parent and child accounts must use the same currency", 400);
  }
};

const normalizeAccountInput = (body) => {
  const allowed = ["code", "name", "type", "subtype", "currency", "parentAccount", "description", "isActive"];
  return Object.fromEntries(allowed.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
};

export const listChartOfAccounts = async (q = {}, actor = null) => {
  const filter = scopedFilter(q, actor);
  if (q.type) filter.type = q.type;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    const escaped = String(q.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { code: { $regex: escaped, $options: "i" } },
    ];
  }
  return ChartOfAccount.find(filter).populate("parentAccount", "name code").sort({ code: 1 });
};

export const createChartOfAccount = async (body, actor, req = null) => {
  const { company, code, name, type, parentAccount } = body;
  if (!company || !code || !name || !type) throw new AppError("Company, code, name, and type are required", 400);
  assertCompanyAccess(company, actor);
  if (!mongoose.isValidObjectId(company) || !await Company.exists({ _id: company })) {
    throw new AppError("Company not found", 404);
  }
  if (!ACCOUNT_TYPES.has(type)) throw new AppError("Invalid account type", 400);

  const account = await withTransaction(async (session) => {
    await validateParentAccount(parentAccount, company, session, { type, currency: body.currency || "BDT" });
    try {
      const [created] = await ChartOfAccount.create([{
        ...normalizeAccountInput(body),
        company,
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        currency: String(body.currency || "BDT").toUpperCase(),
      }], { session });
      return created;
    } catch (error) {
      if (error?.code === 11000) throw new AppError("Chart of account with this code already exists", 409);
      throw error;
    }
  });
  await auditLog({ user: actor, action: "chart-of-account.create", entity: "ChartOfAccount", entityId: account._id, changes: { code: account.code, name: account.name, type: account.type }, req });
  return account;
};

export const updateChartOfAccount = async (id, body, actor, req = null) => {
  const account = await withTransaction(async (session) => {
    const current = await ChartOfAccount.findById(id).session(session);
    if (!current) throw new AppError("Chart of account not found", 404);
    assertCompanyAccess(current.company, actor);
    if (current.isSystem && (body.type !== undefined || body.code !== undefined)) {
      throw new AppError("System account code and type cannot be changed", 409);
    }
    if (body.type !== undefined && !ACCOUNT_TYPES.has(body.type)) throw new AppError("Invalid account type", 400);
    if (body.parentAccount !== undefined) {
      await validateParentAccount(body.parentAccount, current.company, session, {
        excludedId: current._id,
        type: body.type || current.type,
        currency: body.currency || current.currency,
      });
    }
    const used = await JournalEntry.exists({
      company: current.company,
      "lines.account": current._id,
    }).session(session);
    if (used && (body.code !== undefined || body.type !== undefined || body.parentAccount !== undefined || body.currency !== undefined)) {
      throw new AppError("An account referenced by a journal entry cannot change code, type, parent, or currency", 409);
    }
    Object.assign(current, normalizeAccountInput(body));
    try {
      await current.save({ session });
    } catch (error) {
      if (error?.code === 11000) throw new AppError("Chart of account with this code already exists", 409);
      throw error;
    }
    return current;
  });
  await auditLog({ user: actor, action: "chart-of-account.update", entity: "ChartOfAccount", entityId: id, changes: normalizeAccountInput(body), req });
  return account;
};

export const deleteChartOfAccount = async (id, actor, req = null) => {
  const account = await withTransaction(async (session) => {
    const current = await ChartOfAccount.findById(id).session(session);
    if (!current) throw new AppError("Chart of account not found", 404);
    assertCompanyAccess(current.company, actor);
    if (current.isSystem) throw new AppError("System accounts cannot be deleted", 409);
    const [referenced, hasChildren] = await Promise.all([
      JournalEntry.exists({ company: current.company, "lines.account": current._id }).session(session),
      ChartOfAccount.exists({ company: current.company, parentAccount: current._id }).session(session),
    ]);
    if (referenced || hasChildren) throw new AppError("An account with journal history or child accounts cannot be deleted", 409);
    await current.deleteOne({ session });
    return current;
  });
  await auditLog({ user: actor, action: "chart-of-account.delete", entity: "ChartOfAccount", entityId: id, changes: { name: account.name, code: account.code }, req });
  return account;
};

export const listJournalEntries = async (q = {}, actor = null) => {
  const filter = scopedFilter(q, actor);
  if (q.status) filter.status = q.status;
  if (q.sourceType) filter.sourceType = q.sourceType;
  if (q.sourceId) filter.sourceId = q.sourceId;
  if (q.sourceEvent) filter.sourceEvent = q.sourceEvent;
  if (q.from || q.to) {
    if (!isValidDate(q.from) || !isValidDate(q.to)) throw new AppError("Invalid journal date range", 400);
    filter.entryDate = {};
    if (q.from) filter.entryDate.$gte = new Date(q.from);
    if (q.to) filter.entryDate.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(parseInt(q.limit, 10) || 20, 100);
  const [items, total] = await Promise.all([
    JournalEntry.find(filter).populate("company", "name code").populate("lines.account", "name code type").populate("createdBy", "name email employeeId").populate("approvedBy", "name email employeeId").populate("postedBy", "name email employeeId").sort({ entryDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    JournalEntry.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

const validateJournalLines = async ({ company, lines, session, currency = "BDT" }) => {
  if (!Array.isArray(lines) || lines.length < 2) throw new AppError("A journal entry requires at least two lines", 400);
  const accountIds = new Set();
  let debitCents = 0;
  let creditCents = 0;
  const normalized = lines.map((line) => {
    const debit = Number(line.debit || 0);
    const credit = Number(line.credit || 0);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) {
      throw new AppError("Each journal line must have exactly one positive debit or credit amount", 400);
    }
    const debitValue = roundMoney(debit);
    const creditValue = roundMoney(credit);
    debitCents += Math.round(debitValue * 100);
    creditCents += Math.round(creditValue * 100);
    accountIds.add(String(line.account));
    return { ...line, debit: debitValue, credit: creditValue };
  });
  if (debitCents <= 0 || debitCents !== creditCents) {
    throw new AppError("Journal entry debits and credits must balance to the cent", 400);
  }
  let query = ChartOfAccount.find({
    _id: { $in: [...accountIds] },
    company,
    isActive: true,
    type: { $in: [...ACCOUNT_TYPES] },
    currency: currency.toUpperCase(),
  }).select("_id parentAccount");
  if (session) query = query.session(session);
  const accounts = await query;
  if (accounts.length !== accountIds.size) {
    throw new AppError("Every journal line must reference an active account in the same company and currency", 400);
  }
  if (accounts.some((account) => account.parentAccount)) {
    throw new AppError("Journal entries must post to detail accounts, not parent accounts", 400);
  }
  return { lines: normalized, total: debitCents / 100 };
};

export const createJournalEntry = async (body, actor, req = null) => {
  const { company, entryNumber, entryDate, description, lines } = body;
  if (!company || !entryNumber || !description || !Array.isArray(lines) || !lines.length) {
    throw new AppError("Company, entry number, description, and lines are required", 400);
  }
  assertCompanyAccess(company, actor);
  if (entryDate && !isValidDate(entryDate)) throw new AppError("Invalid journal entry date", 400);
  const currency = String(body.currency || "BDT").toUpperCase();
  const entry = await withTransaction(async (session) => {
    const validated = await validateJournalLines({ company, lines, session, currency });
    try {
      const [created] = await JournalEntry.create([{
        company,
        entryNumber: String(entryNumber).trim(),
        entryDate: entryDate || new Date(),
        currency,
        description: String(description).trim(),
        lines: validated.lines,
        totalDebit: validated.total,
        totalCredit: validated.total,
        status: "draft",
        sourceType: body.sourceType,
        sourceId: body.sourceId,
        createdBy: actor._id,
        createdByName: actor.name,
      }], { session });
      return created;
    } catch (error) {
      if (error?.code === 11000) throw new AppError("Journal entry number already exists", 409);
      throw error;
    }
  });
  await auditLog({ user: actor, action: "journal-entry.create", entity: "JournalEntry", entityId: entry._id, changes: { entryNumber, totalDebit: entry.totalDebit, totalCredit: entry.totalCredit }, req });
  return entry;
};

export const submitJournalEntry = async (id, actor, req = null) => {
  const entry = await withTransaction(async (session) => {
    const current = await JournalEntry.findById(id).session(session);
    if (!current) throw new AppError("Journal entry not found", 404);
    assertCompanyAccess(current.company, actor);
    const updated = await JournalEntry.findOneAndUpdate(
      { _id: id, status: "draft" },
      { $set: { status: "pending-approval" } },
      { returnDocument: "after", session },
    );
    if (!updated) {
      throw new AppError("Only draft journal entries can be submitted", 409);
    }
    return updated;
  });
  await auditLog({ user: actor, action: "journal-entry.submit", entity: "JournalEntry", entityId: id, changes: { status: entry.status }, req });
  return entry;
};

export const approveJournalEntry = async (id, actor, req = null) => {
  const entry = await withTransaction(async (session) => {
    const current = await JournalEntry.findById(id).session(session);
    if (!current) throw new AppError("Journal entry not found", 404);
    assertCompanyAccess(current.company, actor);
    if (current.status !== "pending-approval") throw new AppError(`Cannot approve a journal entry that is ${current.status}`, 409);
    if (String(current.createdBy) === String(actor._id)) throw new AppError("The journal entry creator cannot approve their own entry", 403);
    current.status = "approved";
    current.approvedBy = actor._id;
    current.approvedAt = new Date();
    await current.save({ session });
    return current;
  });
  await auditLog({ user: actor, action: "journal-entry.approve", entity: "JournalEntry", entityId: id, changes: { status: entry.status }, req });
  return entry;
};

export const postJournalEntry = async (id, actor, req = null) => {
  const entry = await withTransaction(async (session) => {
    const current = await JournalEntry.findById(id).session(session);
    if (!current) throw new AppError("Journal entry not found", 404);
    assertCompanyAccess(current.company, actor);
    if (current.status !== "approved") throw new AppError(`Cannot post a journal entry that is ${current.status}`, 409);
    await validateJournalLines({
      company: current.company,
      lines: current.lines,
      session,
      currency: current.currency,
    });
    await assertPostablePeriod(current.company, current.entryDate, actor);
    current.status = "posted";
    current.postedBy = actor._id;
    current.postedAt = new Date();
    await current.save({ session });
    return current;
  });
  await auditLog({ user: actor, action: "journal-entry.post", entity: "JournalEntry", entityId: id, changes: { status: entry.status }, req });
  return entry;
};

export const getGeneralLedger = async (q = {}, actor = null) => {
  const account = await ChartOfAccount.findById(q.account);
  if (!account) throw new AppError("Chart of account not found", 404);
  assertCompanyAccess(account.company, actor);
  if (q.company && String(q.company) !== String(account.company)) throw new AppError("Account does not belong to the requested company", 400);
  if (!isValidDate(q.from) || !isValidDate(q.to)) throw new AppError("Invalid report date range", 400);
  if (q.from && q.to && new Date(q.from) > new Date(q.to)) throw new AppError("Report start date must be on or before end date", 400);
  const entries = await JournalEntry.find({
    company: account.company,
    status: "posted",
    currency: String(q.currency || "BDT").toUpperCase(),
    ...(q.to ? { entryDate: { $lte: new Date(q.to) } } : {}),
    "lines.account": account._id,
  }).select("entryNumber entryDate description lines").sort({ entryDate: 1, _id: 1 }).lean();
  const debitNormal = DEBIT_NORMAL_TYPES.has(account.type);
  let balance = roundMoney(account.openingBalance || 0);
  let openingBalanceAtStart = balance;
  const transactions = [];
  for (const entry of entries) {
    const line = entry.lines.find((candidate) => String(candidate.account) === String(account._id));
    if (!line) continue;
    const debit = Number(line.debit) || 0;
    const credit = Number(line.credit) || 0;
    if (q.from && new Date(entry.entryDate) < new Date(q.from)) {
      balance = roundMoney(balance + (debitNormal ? debit - credit : credit - debit));
      openingBalanceAtStart = balance;
      continue;
    }
    balance = roundMoney(balance + (debitNormal ? debit - credit : credit - debit));
    transactions.push({
      entryNumber: entry.entryNumber,
      entryDate: entry.entryDate,
      description: entry.description,
      debit,
      credit,
      balance,
    });
  }
  return { account, currency: String(q.currency || "BDT").toUpperCase(), openingBalance: roundMoney(account.openingBalance || 0), openingBalanceAtStart, transactions, closingBalance: balance };
};

export const getProfitAndLoss = async (q = {}, actor = null) => {
  if (!q.company || !q.from || !q.to) throw new AppError("Company, from, and to dates are required", 400);
  const filter = { ...scopedFilter(q, actor), status: "posted", entryDate: { $gte: new Date(q.from), $lte: new Date(q.to) }, currency: String(q.currency || "BDT").toUpperCase() };
  if (!isValidDate(q.from) || !isValidDate(q.to) || new Date(q.from) > new Date(q.to)) throw new AppError("Invalid report date range", 400);
  const entries = await JournalEntry.find(filter).select("lines").lean();
  const accountIds = [...new Set(entries.flatMap((entry) => entry.lines.map((line) => String(line.account))))];
  const accounts = await ChartOfAccount.find({ _id: { $in: accountIds }, company: q.company, currency: String(q.currency || "BDT").toUpperCase(), type: { $in: ["revenue", "expense"] } }).select("name code type");
  const accountById = new Map(accounts.map((item) => [String(item._id), item]));
  const totals = new Map(accounts.map((item) => [String(item._id), 0]));
  for (const entry of entries) for (const line of entry.lines) {
    const account = accountById.get(String(line.account));
    if (!account) continue;
    const amount = account.type === "revenue" ? (Number(line.credit) || 0) - (Number(line.debit) || 0) : (Number(line.debit) || 0) - (Number(line.credit) || 0);
    totals.set(String(line.account), roundMoney((totals.get(String(line.account)) || 0) + amount));
  }
  const revenue = accounts.filter((item) => item.type === "revenue").map((item) => ({ account: item, amount: totals.get(String(item._id)) || 0 }));
  const expenses = accounts.filter((item) => item.type === "expense").map((item) => ({ account: item, amount: totals.get(String(item._id)) || 0 }));
  const totalRevenue = roundMoney(revenue.reduce((sum, item) => sum + item.amount, 0));
  const totalExpenses = roundMoney(expenses.reduce((sum, item) => sum + item.amount, 0));
  return { company: q.company, currency: String(q.currency || "BDT").toUpperCase(), from: new Date(q.from), to: new Date(q.to), revenue, expenses, totalRevenue, totalExpenses, netProfit: roundMoney(totalRevenue - totalExpenses) };
};

export const getBalanceSheet = async (q = {}, actor = null) => {
  if (!q.company || !q.asOf) throw new AppError("Company and asOf date are required", 400);
  assertCompanyAccess(q.company, actor);
  if (!isValidDate(q.asOf)) throw new AppError("Invalid balance sheet date", 400);
  const currency = String(q.currency || "BDT").toUpperCase();
  const asOf = new Date(q.asOf);
  const [accounts, entries] = await Promise.all([
    ChartOfAccount.find({ ...scopedFilter(q, actor), currency, type: { $in: ["asset", "liability", "equity", "revenue", "expense"] } }).sort({ code: 1 }).lean(),
    JournalEntry.find({ ...scopedFilter(q, actor), status: "posted", currency, entryDate: { $lte: asOf } }).select("lines").lean(),
  ]);
  const balances = new Map(accounts.map((account) => [String(account._id), roundMoney(account.openingBalance || 0)]));
  for (const entry of entries) for (const line of entry.lines) {
    const account = accounts.find((item) => String(item._id) === String(line.account));
    if (!account) continue;
    const signed = DEBIT_NORMAL_TYPES.has(account.type)
      ? (Number(line.debit) || 0) - (Number(line.credit) || 0)
      : (Number(line.credit) || 0) - (Number(line.debit) || 0);
    balances.set(String(account._id), roundMoney((balances.get(String(account._id)) || 0) + signed));
  }
  const section = (type) => accounts.filter((account) => account.type === type).map((account) => ({ account, balance: balances.get(String(account._id)) || 0 }));
  const assets = section("asset");
  const liabilities = section("liability");
  const equity = section("equity");
  const totalRevenue = accounts.filter((account) => account.type === "revenue").reduce((sum, account) => sum + (balances.get(String(account._id)) || 0), 0);
  const totalExpenses = accounts.filter((account) => account.type === "expense").reduce((sum, account) => sum + (balances.get(String(account._id)) || 0), 0);
  const currentEarnings = roundMoney(totalRevenue - totalExpenses);
  const totalAssets = roundMoney(assets.reduce((sum, item) => sum + item.balance, 0));
  const totalLiabilities = roundMoney(liabilities.reduce((sum, item) => sum + item.balance, 0));
  const totalEquity = roundMoney(equity.reduce((sum, item) => sum + item.balance, 0) + currentEarnings);
  return {
    company: q.company,
    asOf,
    currency,
    assets,
    liabilities,
    equity,
    currentEarnings,
    totalAssets,
    totalLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity: roundMoney(totalLiabilities + totalEquity),
    balanced: Math.abs(totalAssets - totalLiabilities - totalEquity) <= 0.01,
  };
};
