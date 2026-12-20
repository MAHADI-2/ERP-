import ChartOfAccount from "../model/ChartOfAccount.js";
import JournalEntry from "../model/JournalEntry.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listChartOfAccounts = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.type) filter.type = q.type;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { code: { $regex: q.search, $options: "i" } },
    ];
  }
  return ChartOfAccount.find(filter).populate("parentAccount", "name code").sort({ code: 1 });
};

export const createChartOfAccount = async (body, actor, req = null) => {
  const { company, code } = body;
  if (!company || !code) throw new AppError("Company and code are required", 400);
  const existing = await ChartOfAccount.findOne({ company, code });
  if (existing) throw new AppError("Chart of account with this code already exists", 409);
  const account = await ChartOfAccount.create(body);
  try { await auditLog({ user: actor, action: "chart-of-account.create", entity: "ChartOfAccount", entityId: account._id, changes: body, req }); } catch { /* ignore */ }
  return account;
};

export const updateChartOfAccount = async (id, body, actor, req = null) => {
  const account = await ChartOfAccount.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!account) throw new AppError("Chart of account not found", 404);
  try { await auditLog({ user: actor, action: "chart-of-account.update", entity: "ChartOfAccount", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return account;
};

export const deleteChartOfAccount = async (id, actor, req = null) => {
  const account = await ChartOfAccount.findByIdAndDelete(id);
  if (!account) throw new AppError("Chart of account not found", 404);
  try { await auditLog({ user: actor, action: "chart-of-account.delete", entity: "ChartOfAccount", entityId: id, changes: { name: account.name, code: account.code }, req }); } catch { /* ignore */ }
  return account;
};

export const listJournalEntries = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.status) filter.status = q.status;
  if (q.sourceType) filter.sourceType = q.sourceType;
  if (q.sourceId) filter.sourceId = q.sourceId;
  if (q.from || q.to) {
    filter.entryDate = {};
    if (q.from) filter.entryDate.$gte = new Date(q.from);
    if (q.to) filter.entryDate.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    JournalEntry.find(filter).populate("company", "name code").populate("createdBy", "name email employeeId").populate("approvedBy", "name email employeeId").populate("postedBy", "name email employeeId").sort({ entryDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    JournalEntry.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createJournalEntry = async (body, actor, req = null) => {
  const { company, entryNumber, entryDate, description, lines, status } = body;
  if (!company || !entryNumber || !description || !lines || !lines.length) {
    throw new AppError("Company, entry number, description, and lines are required", 400);
  }
  const existing = await JournalEntry.findOne({ company, entryNumber });
  if (existing) throw new AppError("Journal entry with this number already exists", 409);

  let totalDebit = 0, totalCredit = 0;
  for (const line of lines) {
    totalDebit += line.debit || 0;
    totalCredit += line.credit || 0;
  }
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new AppError("Journal entry must balance: total debit must equal total credit", 400);
  }

  const entry = await JournalEntry.create({
    company, entryNumber, entryDate, description, lines,
    totalDebit, totalCredit, status: status || "draft",
    createdBy: actor._id, createdByName: actor.name,
  });
  try { await auditLog({ user: actor, action: "journal-entry.create", entity: "JournalEntry", entityId: entry._id, changes: { entryNumber, totalDebit, totalCredit }, req }); } catch { /* ignore */ }
  return entry;
};

export const approveJournalEntry = async (id, actor, req = null) => {
  const entry = await JournalEntry.findById(id);
  if (!entry) throw new AppError("Journal entry not found", 404);
  if (entry.status !== "pending-approval") throw new AppError(`Cannot approve a journal entry that is ${entry.status}`, 400);
  entry.status = "approved";
  entry.approvedBy = actor._id;
  entry.approvedAt = new Date();
  await entry.save();
  try { await auditLog({ user: actor, action: "journal-entry.approve", entity: "JournalEntry", entityId: id, changes: { status: "approved" }, req }); } catch { /* ignore */ }
  return entry;
};

export const postJournalEntry = async (id, actor, req = null) => {
  const entry = await JournalEntry.findById(id);
  if (!entry) throw new AppError("Journal entry not found", 404);
  if (entry.status !== "approved") throw new AppError(`Cannot post a journal entry that is ${entry.status}`, 400);
  entry.status = "posted";
  entry.postedBy = actor._id;
  entry.postedAt = new Date();
  await entry.save();
  try { await auditLog({ user: actor, action: "journal-entry.post", entity: "JournalEntry", entityId: id, changes: { status: "posted" }, req }); } catch { /* ignore */ }
  return entry;
};
