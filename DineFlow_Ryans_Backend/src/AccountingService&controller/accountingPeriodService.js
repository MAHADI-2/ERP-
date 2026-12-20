import mongoose from "mongoose";
import AccountingPeriod from "../model/AccountingPeriod.js";
import Company from "../model/Company.js";
import JournalEntry from "../model/JournalEntry.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { auditLog } from "../utils/auditLogger.js";

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const assertCompanyAccess = (company, actor) => {
  if (!actor || actor.role === "admin") return;
  if (!actor.company || String(actor.company) !== String(company)) {
    throw new AppError("Not authorized for this company", 403);
  }
};

const periodDateRange = (period) => {
  const start = new Date(period.startDate);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(period.endDate);
  end.setUTCHours(23, 59, 59, 999);
  return { start, end };
};

const isDateWithin = (date, period) => {
  const d = new Date(date);
  const { start, end } = periodDateRange(period);
  return d >= start && d <= end;
};

export const listAccountingPeriods = async (q = {}, actor) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.status) filter.status = q.status;
  return AccountingPeriod.find(filter).populate("company", "name code").populate("closedBy", "name employeeId").populate("reopenedBy", "name employeeId").populate("createdBy", "name employeeId").sort({ startDate: -1 }).lean();
};

export const getAccountingPeriod = async (id) => {
  const period = await AccountingPeriod.findById(id).populate("company", "name code").lean();
  if (!period) throw new AppError("Accounting period not found", 404);
  return period;
};

export const createAccountingPeriod = async (body, actor, req) => {
  const { company, name, startDate, endDate } = body;
  if (!company || !name || !startDate || !endDate) throw new AppError("Company, name, start date, and end date are required", 400);
  if (!mongoose.isValidObjectId(company) || !await Company.exists({ _id: company })) throw new AppError("Company not found", 404);
  assertCompanyAccess(company, actor);
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) throw new AppError("Invalid dates", 400);
  if (end < start) throw new AppError("End date must be on or after start date", 400);

  const existing = await AccountingPeriod.findOne({
    company,
    $or: [
      { startDate: { $lte: end }, endDate: { $gte: start } },
    ],
  }).lean();
  if (existing) throw new AppError("An accounting period already exists for this date range", 409);

  const period = await withTransaction(async (session) => {
    const [created] = await AccountingPeriod.create([{
      company,
      name: String(name).trim(),
      startDate: start,
      endDate: end,
      status: "open",
      createdBy: actor._id,
      createdByName: actor.name,
    }], { session });
    return created;
  });

  await auditLog({ user: actor, action: "accounting-period.create", entity: "AccountingPeriod", entityId: period._id, changes: { company, name: period.name, status: "open" }, req });
  return period;
};

export const closeAccountingPeriod = async (id, body, actor, req) => {
  const { closureNote } = body;
  const period = await AccountingPeriod.findById(id);
  if (!period) throw new AppError("Accounting period not found", 404);
  assertCompanyAccess(period.company, { ...actor, company: period.company });
  if (period.status !== "open") throw new AppError(`Cannot close a period that is ${period.status}`, 409);

  const closed = await withTransaction(async (session) => {
    period.status = "closed";
    period.closedAt = new Date();
    period.closedBy = actor._id;
    period.closedByName = actor.name;
    period.closureNote = closureNote || null;
    await period.save({ session });
    return period;
  });

  await auditLog({ user: actor, action: "accounting-period.close", entity: "AccountingPeriod", entityId: period._id, changes: { status: "closed", closedAt: period.closedAt }, req });
  return closed;
};

export const reopenAccountingPeriod = async (id, actor, req) => {
  const period = await AccountingPeriod.findById(id);
  if (!period) throw new AppError("Accounting period not found", 404);
  assertCompanyAccess(period.company, { ...actor, company: period.company });
  if (period.status !== "closed") throw new AppError(`Cannot reopen a period that is ${period.status}`, 409);

  const reopened = await withTransaction(async (session) => {
    period.status = "reopened";
    period.reopenedAt = new Date();
    period.reopenedBy = actor._id;
    period.reopenedByName = actor.name;
    period.closedAt = null;
    period.closedBy = null;
    period.closedByName = null;
    period.closureNote = null;
    await period.save({ session });
    return period;
  });

  await auditLog({ user: actor, action: "accounting-period.reopen", entity: "AccountingPeriod", entityId: period._id, changes: { status: "reopened", reopenedAt: period.reopenedAt }, req });
  return reopened;
};

/**
 * Returns the open period containing the given date for a company, or null if
 * no open period covers the date (i.e. the period is closed or missing).
 */
export const getOpenPeriodForDate = async (companyId, date) => {
  const d = new Date(date);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  return AccountingPeriod.findOne({
    company: companyId,
    status: "open",
    startDate: { $lte: endOfDay },
    endDate: { $gte: startOfDay },
  }).lean();
};

/**
 * Throws if the given date falls within a closed accounting period for the
 * company. When no accounting period covers the date, posting is allowed
 * (backward compatible with companies that do not use period closing).
 */
export const assertPostablePeriod = async (companyId, entryDate, actor) => {
  const d = new Date(entryDate);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  const covering = await AccountingPeriod.findOne({
    company: companyId,
    startDate: { $lte: endOfDay },
    endDate: { $gte: startOfDay },
  }).lean();
  if (covering && covering.status !== "open") {
    throw new AppError(`The accounting period "${covering.name}" is closed. Reopen it before posting.`, 409);
  }
  return covering || null;
};

/**
 * Posting guard for journal entries. Rejects posting when the entry date is not
 * within an open accounting period for the entry's company.
 */
export const guardJournalEntryPost = async (entry, actor) => {
  if (!entry || !entry.company || !entry.entryDate) return;
  await assertPostablePeriod(entry.company, entry.entryDate, actor);
};

export const accountingPeriodAnalytics = async (q = {}, actor) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.status) filter.status = q.status;
  const periods = await AccountingPeriod.find(filter).sort({ startDate: -1 }).lean();
  const openCount = periods.filter((p) => p.status === "open").length;
  const closedCount = periods.filter((p) => p.status === "closed").length;
  const reopenedCount = periods.filter((p) => p.status === "reopened").length;
  return { total: periods.length, open: openCount, closed: closedCount, reopened: reopenedCount, periods };
};
