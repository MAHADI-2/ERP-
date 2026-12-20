import mongoose from "mongoose";
import Order from "../model/Order.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import Expense from "../model/Expense.js";
import { toStartOfDay, toEndOfDay, dhakaPeriodStart, BUSINESS_TIMEZONE, DAY_MS } from "../utils/dateHelpers.js";
import { employeeWarehouseFilter } from "../utils/employeeRegionAccess.js";
import { isStaffRole, normalizeRole } from "../utils/employeeRoles.js";
import { getFinancialMetrics } from "../AnalyticsService&controller/metricsService.js";

const PAID_STATUSES = { $in: ["paid", "collected"] };

const parseDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
};

const periodBounds = (type, now = new Date()) => {
  const local = new Date(now.getTime() + (6 * 60 * 60 * 1000));
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const date = local.getUTCDate();
  const day = local.getUTCDay();

  switch (type) {
    case "today": {
      const start = toStartOfDay(now);
      const end = toEndOfDay(now);
      const prevStart = new Date(start.getTime() - DAY_MS);
      const prevEnd = new Date(end.getTime() - DAY_MS);
      return { current: { start, end }, previous: { start: prevStart, end: prevEnd }, label: "Today vs Yesterday" };
    }
    case "week": {
      const start = new Date(dhakaPeriodStart("weekly", now));
      const end = toEndOfDay(now);
      const prevStart = new Date(start.getTime() - 7 * DAY_MS);
      const prevEnd = new Date(end.getTime() - 7 * DAY_MS);
      return { current: { start, end }, previous: { start: prevStart, end: prevEnd }, label: "This Week vs Last Week" };
    }
    case "month": {
      const start = new Date(Date.UTC(year, month, 1) - (6 * 60 * 60 * 1000));
      const end = toEndOfDay(now);
      const prevStart = new Date(Date.UTC(year, month - 1, 1) - (6 * 60 * 60 * 1000));
      const prevEnd = new Date(Date.UTC(year, month, 0) - (6 * 60 * 60 * 1000));
      prevEnd.setUTCHours(23, 59, 59, 999);
      return { current: { start, end }, previous: { start: prevStart, end: prevEnd }, label: "This Month vs Last Month" };
    }
    case "quarter": {
      const q = Math.floor(month / 3);
      const start = new Date(Date.UTC(year, q * 3, 1) - (6 * 60 * 60 * 1000));
      const end = toEndOfDay(now);
      const prevQ = q === 0 ? 3 : q - 1;
      const prevYear = q === 0 ? year - 1 : year;
      const prevStart = new Date(Date.UTC(prevYear, prevQ * 3, 1) - (6 * 60 * 60 * 1000));
      const prevEnd = new Date(Date.UTC(prevYear, (prevQ + 1) * 3, 0) - (6 * 60 * 60 * 1000));
      prevEnd.setUTCHours(23, 59, 59, 999);
      return { current: { start, end }, previous: { start: prevStart, end: prevEnd }, label: "This Quarter vs Previous Quarter" };
    }
    case "year": {
      const start = new Date(Date.UTC(year, 0, 1) - (6 * 60 * 60 * 1000));
      const end = toEndOfDay(now);
      const prevStart = new Date(Date.UTC(year - 1, 0, 1) - (6 * 60 * 60 * 1000));
      const prevEnd = new Date(Date.UTC(year, 0, 0) - (6 * 60 * 60 * 1000));
      prevEnd.setUTCHours(23, 59, 59, 999);
      return { current: { start, end }, previous: { start: prevStart, end: prevEnd }, label: "This Year vs Previous Year" };
    }
    case "custom": {
      return { current: { start: null, end: null }, previous: { start: null, end: null }, label: "Custom Date Range" };
    }
    default:
      return periodBounds("month", now);
  }
};

const dateRangeMatch = (start, end) => {
  const match = {};
  if (start) match.$gte = toStartOfDay(start);
  if (end) match.$lte = toEndOfDay(end);
  return Object.keys(match).length ? match : {};
};

const safeNumber = (v) => Number.isFinite(v) ? v : 0;
const pctChange = (current, previous) => {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current > 0 ? 100 : current < 0 ? -100 : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
};

const buildComparison = (currentValue, previousValue) => {
  const diff = safeNumber(currentValue) - safeNumber(previousValue);
  return {
    current: safeNumber(currentValue),
    previous: safeNumber(previousValue),
    difference: roundMoney(diff),
    percentageChange: roundMoney(pctChange(currentValue, previousValue)),
    trend: diff > 0 ? "up" : diff < 0 ? "down" : "neutral",
  };
};

export const getComparisonAnalytics = async (q = {}, user = null) => {
  const type = q.type || "month";
  const bounds = periodBounds(type, new Date());
  const from = parseDate(q.from);
  const to = parseDate(q.to);

  let warehouseFilter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    warehouseFilter = await employeeWarehouseFilter(user);
  }

  const currentMatch = { ...warehouseFilter, orderStatus: "delivered", paymentStatus: PAID_STATUSES };
  const previousMatch = { ...warehouseFilter, orderStatus: "delivered", paymentStatus: PAID_STATUSES };

  if (type === "custom" && (from || to)) {
    currentMatch.createdAt = dateRangeMatch(from, to);
    // Previous period = same duration shifted back
    if (from && to) {
      const duration = to.getTime() - from.getTime();
      const prevStart = new Date(from.getTime() - duration - DAY_MS);
      const prevEnd = new Date(to.getTime() - DAY_MS);
      previousMatch.createdAt = dateRangeMatch(prevStart, prevEnd);
    }
  } else {
    currentMatch.createdAt = dateRangeMatch(bounds.current.start, bounds.current.end);
    previousMatch.createdAt = dateRangeMatch(bounds.previous.start, bounds.previous.end);
  }

  const [
    currentAgg,
    previousAgg,
    currentFinancial,
    previousFinancial,
  ] = await Promise.all([
    Order.aggregate([
      { $match: currentMatch },
      { $group: { _id: null, revenue: { $sum: "$total" }, orders: { $sum: 1 }, cogs: { $sum: { $sum: { $map: { input: { $ifNull: ["$items", []] }, as: "item", in: { $multiply: [{ $convert: { input: "$$item.purchaseCost", to: "double", onError: 0, onNull: 0 } }, { $convert: { input: "$$item.qty", to: "double", onError: 0, onNull: 0 } }] } } } } } } },
    ]),
    Order.aggregate([
      { $match: previousMatch },
      { $group: { _id: null, revenue: { $sum: "$total" }, orders: { $sum: 1 }, cogs: { $sum: { $sum: { $map: { input: { $ifNull: ["$items", []] }, as: "item", in: { $multiply: [{ $convert: { input: "$$item.purchaseCost", to: "double", onError: 0, onNull: 0 } }, { $convert: { input: "$$item.qty", to: "double", onError: 0, onNull: 0 } }] } } } } } } },
    ]),
    getFinancialMetrics({ warehouseFilter, from: bounds.current.start, to: bounds.current.end }),
    getFinancialMetrics({ warehouseFilter, from: bounds.previous.start, to: bounds.previous.end }),
  ]);

  const currentRevenue = safeNumber(currentAgg[0]?.revenue || currentFinancial.netSales);
  const previousRevenue = safeNumber(previousAgg[0]?.revenue || previousFinancial.netSales);
  const currentOrders = safeNumber(currentAgg[0]?.orders || currentFinancial.orderCount);
  const previousOrders = safeNumber(previousAgg[0]?.orders || previousFinancial.orderCount);
  const currentCogs = safeNumber(currentAgg[0]?.cogs || currentFinancial.cogs);
  const previousCogs = safeNumber(previousAgg[0]?.cogs || previousFinancial.cogs);
  const currentGrossProfit = currentFinancial.grossProfit != null ? currentFinancial.grossProfit : currentRevenue - currentCogs;
  const previousGrossProfit = previousFinancial.grossProfit != null ? previousFinancial.grossProfit : previousRevenue - previousCogs;

  return {
    type,
    label: bounds.label,
    timezone: BUSINESS_TIMEZONE,
    currentPeriod: { start: bounds.current.start, end: bounds.current.end },
    previousPeriod: { start: bounds.previous.start, end: bounds.previous.end },
    metrics: {
      revenue: buildComparison(currentRevenue, previousRevenue),
      orders: buildComparison(currentOrders, previousOrders),
      cogs: buildComparison(currentCogs, previousCogs),
      grossProfit: buildComparison(currentGrossProfit, previousGrossProfit),
      netProfit: buildComparison(
        currentFinancial.netProfit != null ? currentFinancial.netProfit : currentGrossProfit - currentFinancial.operatingExpenses,
        previousFinancial.netProfit != null ? previousFinancial.netProfit : previousGrossProfit - previousFinancial.operatingExpenses
      ),
      collectedPayments: buildComparison(currentFinancial.collectedPayments, previousFinancial.collectedPayments),
      pendingCOD: buildComparison(currentFinancial.pendingCODCollection, previousFinancial.pendingCODCollection),
      expenses: buildComparison(currentFinancial.operatingExpenses, previousFinancial.operatingExpenses),
    },
  };
};

export const getMultipleComparisonAnalytics = async (q = {}, user = null) => {
  const types = ["today", "week", "month", "quarter", "year"];
  const results = [];
  for (const type of types) {
    results.push(await getComparisonAnalytics({ ...q, type }, user));
  }
  return results;
};
