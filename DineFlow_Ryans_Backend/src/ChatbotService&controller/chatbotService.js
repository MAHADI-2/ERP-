import Order from "../model/Order.js";
import Product from "../model/Product.js";
import Inventory from "../model/Inventory.js";
import Warehouse from "../model/Warehouse.js";
import Shipment from "../model/Shipment.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import Expense from "../model/Expense.js";
import Company from "../model/Company.js";
import AppError from "../utils/AppError.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import { employeeWarehouseFilter } from "../utils/employeeRegionAccess.js";
import { getFinancialMetrics } from "../AnalyticsService&controller/metricsService.js";
import { numericExpression, dhakaPeriodStart } from "../utils/dateHelpers.js";
import { getOperationsControlTowerForUser } from "../DashboardService&controller/dashboardService.js";

const ASSISTANT_ROLES = new Set(["admin", "business-owner", "operations-manager", "accountant"]);
const BACKLOG_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "picking",
  "packed",
  "ready-for-dispatch",
  "shipped",
  "out-for-delivery",
];

const DAY_MS = 24 * 60 * 60 * 1000;

/* ──────────────────────────────────────────────────────────────────────────
   Dhaka date range helpers
   ────────────────────────────────────────────────────────────────────────── */
const dhakaNow = () => new Date();

const dhakaDayBounds = (localDate) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(localDate);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const start = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) - 6 * 60 * 60 * 1000);
  return { date: `${values.year}-${values.month}-${values.day}`, start, end: new Date(start.getTime() + DAY_MS) };
};

const getDateRange = (question) => {
  const q = question.toLowerCase();
  const now = dhakaNow();
  if (/(গতকাল|yesterday)/.test(q)) {
    const yesterday = new Date(now.getTime() - DAY_MS);
    const bounds = dhakaDayBounds(yesterday);
    return { ...bounds, label: "yesterday", rangeType: "single-day" };
  }
  if (/(এই মাস|মাসিক|this month|current month|বর্তমান মাস)/.test(q)) {
    const bounds = dhakaDayBounds(now);
    const monthStart = new Date(Date.UTC(bounds.start.getUTCFullYear(), bounds.start.getUTCMonth(), 1) - 6 * 60 * 60 * 1000);
    return { date: `${bounds.start.getUTCFullYear()}-${String(bounds.start.getUTCMonth() + 1).padStart(2, "0")}`, start: monthStart, end: bounds.end, label: "this month", rangeType: "month" };
  }
  const bounds = dhakaDayBounds(now);
  return { ...bounds, label: "today", rangeType: "single-day" };
};

const formatAmount = (currency, amount) => {
  const formatted = new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(amount || 0);
  return `${currency || "BDT"} ${formatted}`;
};

const aggregateCurrencyTotals = async (match, amountExpression) => Order.aggregate([
  { $match: match },
  {
    $group: {
      _id: "$currency",
      orderCount: { $sum: 1 },
      amount: { $sum: amountExpression },
    },
  },
  { $sort: { _id: 1 } },
]);

const assertAssistantAccess = (actor) => {
  const role = normalizeRole(actor?.role);
  if (!ASSISTANT_ROLES.has(role)) {
    throw new AppError("Priority & Recovery Assistant is available only to Admin, Business Owner, Operations Manager, and Accountant roles", 403);
  }
  if (role !== "admin" && !actor.company) {
    throw new AppError("Your employee account is not assigned to a company", 403);
  }
  return role;
};

const getIntent = (prompt) => {
  const question = prompt.toLowerCase();
  if (/(what should i (do|handle|prioriti[sz]e)|what to do next|priority actions?|business priorities|কোন কাজ আগে|আগে কোনটা|কি আগে করব|কী আগে করব|কোনটা আগে করব)/.test(question)) return "priority-actions";
  if (/\b(profit|margin|labh|lav)\b|প্রফিট|লাভ/.test(question)) return "profit";
  if (/(cash.{0,15}(collected|received|collection)|money.{0,15}(collected|received)|taka.{0,15}(collect|received|aday|joma)|collection|টাকা আদায়|ক্যাশ কালেকশন)/.test(question)) return "cash-collected";
  if (/(pending cod|cod pending|cod বাকি|cod由于|cod বকি|cod বাজি|অপরিশোধিত কোড|কোড বাকি|কোড বাজি|কোডDue|কোড বকি)/.test(question)) return "pending-cod";
  if (/(low stock|stock low|out of stock|stock kom|kom stock|stock sesh|reorder|restock|স্টক কম|স্টক শেষ)/.test(question)) return "low-stock";
  if (/(unpaid|payment due|outstanding|pending payment|baki payment|payment baki|taka baki|বাকি পেমেন্ট|পেমেন্ট বাকি)/.test(question)) return "unpaid";
  if (/(failed deliver(y|ies)|failed shipments?|delivery fail|fail delivery|delivery failure|ব্যর্থ ডেলিভারি|ডেলিভারি ব্যর্থ)/.test(question)) return "failed-delivery";
  if (/(backlog|pending orders?|orders? pending|open orders|order baki|অপেন অর্ডার|পেন্ডিং অর্ডার|অর্ডার কত)/.test(question)) return "order-backlog";
  if (/(top selling|best sell(ing|ers)|most sold|beshi sell|beshi bikri|সবচেয়ে বেশি বিক্রি|বেস্ট সেলিং)/.test(question)) return "top-products";
  if (/(sales|sale|sell|sold|revenue|bikri|bikroy|বিক্রি|বিক্রয়|সেলস)/.test(question)) return "daily-sales";
  if (/(expense|expenses|খরচ|খরচের|খরচা|স্পেন্ডিং|স্পেন্ড)/.test(question)) return "expenses";
  if (/(dues|due|বাকি দেনা|দেনা|দೇনা|supplier due|ভেন্ডর দেনা|বাকি দেনা|দেনা বাকি)/.test(question)) return "supplier-dues";
  return "help";
};

export const answerBusinessQuestion = async (prompt, actor) => {
  const role = assertAssistantAccess(actor);
  if (typeof prompt !== "string" || !prompt.trim() || prompt.trim().length > 500) {
    throw new AppError("Question must contain 1 to 500 characters", 400);
  }

  const companyId = actor.company?._id || actor.company;
  const companyFilter = role === "admin" && !companyId ? {} : { company: companyId };
  const warehouseFilter = role === "operations-manager" ? await employeeWarehouseFilter(actor) : {};
  const financialScope = { ...companyFilter, ...warehouseFilter };
  let authorizedWarehouseIds;
  const loadAuthorizedWarehouseIds = async () => {
    if (!authorizedWarehouseIds) {
      authorizedWarehouseIds = await Warehouse.find({
        ...(companyId ? { company: companyId } : {}),
        ...(warehouseFilter.warehouse ? { _id: warehouseFilter.warehouse } : {}),
      }).distinct("_id");
    }
    return authorizedWarehouseIds;
  };
const scopeDescription = role === "operations-manager" ? "in your assigned warehouse scope" : "for your company";
  const question = prompt.trim();
  const intent = getIntent(question);
  const range = getDateRange(question);

  /* ───────────── priority-actions ───────────── */
  if (intent === "priority-actions") {
    const warehouseIds = await loadAuthorizedWarehouseIds();
    const [failedShipments, unsettledCodShipments] = warehouseIds.length
      ? await Promise.all([
          Shipment.find({
            status: "failed-delivery",
            warehouse: { $in: warehouseIds },
          })
            .sort({ failedAt: 1, createdAt: 1 })
            .limit(5)
            .populate("order", "orderNumber total currency")
            .select("shipmentNumber orderNumber failedAt failureReason createdAt order")
            .lean(),
          Shipment.find({
            warehouse: { $in: warehouseIds },
            status: "delivered",
            codAmountExpected: { $gt: 0 },
            codSettlementStatus: { $in: ["pending", "partial", "failed", "disputed"] },
          })
            .sort({ createdAt: 1 })
            .limit(5)
            .populate("order", "orderNumber total currency")
            .select("shipmentNumber orderNumber codAmountExpected codAmountCollected courierCost codSettlementStatus createdAt")
            .lean(),
        ])
      : [[], []];

    const priorities = [];
    for (const shipment of unsettledCodShipments) {
      const amountDue = Math.max(
        0,
        Number(shipment.codAmountExpected || 0) -
          Number(shipment.codAmountCollected || 0) -
          Number(shipment.courierCost || 0)
      );
      if (amountDue > 0) {
        priorities.push({
          kind: "cod-settlement",
          title: `Verify courier settlement · ${shipment.order?.orderNumber || shipment.orderNumber || shipment.shipmentNumber}`,
          detail: `${formatAmount(shipment.order?.currency || "BDT", amountDue)} estimated net COD still outstanding (${shipment.codSettlementStatus}).`,
          to: "/staff/cod-settlements",
          rank: 1,
          age: shipment.createdAt ? new Date(shipment.createdAt).getTime() : 0,
        });
      }
    }

    for (const shipment of failedShipments) {
      const order = shipment.order || {};
      const failedAt = shipment.failedAt || shipment.createdAt;
      const ageHours = failedAt
        ? Math.max(0, Math.floor((Date.now() - new Date(failedAt).getTime()) / 3600000))
        : null;
      const orderValue = Number(order.total || 0);
      priorities.push({
        kind: "failed-delivery",
        title: `Recover failed delivery · ${order.orderNumber || shipment.orderNumber || shipment.shipmentNumber}`,
        detail: `${formatAmount(order.currency || "BDT", orderValue)} order value${ageHours === null ? "" : ` · failed ${ageHours}h ago`}${shipment.failureReason ? ` · ${shipment.failureReason}` : ""}. Review the contact history and decide whether to retry or return.`,
        to: "/staff/shipments",
        rank: 2,
        age: failedAt ? new Date(failedAt).getTime() : 0,
      });
    }

    if (role === "operations-manager") {
      const tower = await getOperationsControlTowerForUser(actor);
      for (const order of [...tower.delayedOrders].sort((a, b) => (b.ageHours / b.thresholdHours) - (a.ageHours / a.thresholdHours)).slice(0, 5)) {
        const overdueHours = Math.max(0, Math.round(order.ageHours - order.thresholdHours));
        priorities.push({
          kind: "sla-delay",
          title: `Resolve SLA delay · ${order.orderNumber}`,
          detail: `${order.orderStatus} for ${Math.round(order.ageHours)}h, ${overdueHours}h beyond its ${order.thresholdHours}h SLA. Order value ${formatAmount(order.currency || "BDT", order.total)}.`,
          to: "/staff/orders",
          rank: 3,
          age: order.ageHours,
        });
      }
      for (const order of tower.unassignedOrders.slice(0, 5)) {
        priorities.push({
          kind: "unassigned-order",
          title: `Assign an owner and warehouse · ${order.orderNumber}`,
          detail: `${formatAmount(order.currency || "BDT", order.total)} order is waiting for assignment.`,
          to: "/staff/orders",
          rank: 4,
          age: order.createdAt ? new Date(order.createdAt).getTime() : 0,
        });
      }
      for (const shipment of tower.shipmentsToDispatch.slice(0, 5)) {
        priorities.push({
          kind: "dispatch",
          title: `Assign a delivery coordinator · ${shipment.shipmentNumber}`,
          detail: `Shipment for ${shipment.order?.orderNumber || "an order"} is waiting for dispatch assignment.`,
          to: "/staff/shipments",
          rank: 5,
          age: shipment.createdAt ? new Date(shipment.createdAt).getTime() : 0,
        });
      }
      for (const task of tower.escalatedItems.slice(0, 5)) {
        priorities.push({
          kind: "escalated-work",
          title: `Review escalated work · ${task.taskNumber || task.title}`,
          detail: `${task.title}${task.assignedTo?.name ? ` · assigned to ${task.assignedTo.name}` : ""}.`,
          to: "/staff/team?tab=stuck",
          rank: 6,
          age: task.updatedAt ? new Date(task.updatedAt).getTime() : 0,
        });
      }
    }

    priorities.sort((a, b) => a.rank - b.rank || a.age - b.age);
    const topPriorities = priorities.slice(0, 7).map(({ rank, age, ...priority }) => priority);
    return {
      answer: topPriorities.length
        ? `Priority brief ${scopeDescription}:\n${topPriorities.map((item, index) => `${index + 1}. ${item.title} — ${item.detail}`).join("\n")}\n\nOrder value is not guaranteed recovery or profit; verify each case before acting.`
        : `No urgent recovery, COD settlement, SLA, or dispatch actions were found ${scopeDescription}.`,
      facts: { metric: "priority-actions", scope: scopeDescription, priorities: topPriorities },
      actions: [...new Map(topPriorities.map(({ to }) => [to, { label: to.includes("cod-settlements") ? "Review COD settlements" : to.includes("shipments") ? "Open shipments" : to.includes("team") ? "Review team work" : "Open orders", to }])).values()],
    };
  }

  /* ───────────── profit ───────────── */
  if (intent === "profit") {
    if (!companyId) {
      return {
        answer: "Select a company before asking for profit. Combining multiple companies or currencies would produce an unreliable figure.",
        facts: { metric: "net-profit", available: false, reason: "company-scope-required", dateRange: range.label },
      };
    }
    const company = await Company.findById(companyId).select("defaultCurrency").lean();
    if (!company) throw new AppError("Company not found for this account", 403);
    const currency = String(company.defaultCurrency || "BDT").toUpperCase();
    const paidOrdersMatch = {
      ...financialScope,
      orderStatus: "delivered",
      paymentStatus: { $in: ["paid", "collected"] },
      createdAt: { $gte: range.start, $lt: range.end },
    };
    const [orderCurrencies, refundCurrencies] = await Promise.all([
      Order.distinct("currency", paidOrdersMatch),
      FinancialTransaction.distinct("currency", {
        ...financialScope,
        type: "refund",
        occurredAt: { $gte: range.start, $lt: range.end },
      }),
    ]);
    const currencies = [...new Set([...orderCurrencies, ...refundCurrencies].filter(Boolean).map((value) => String(value).toUpperCase()))];
    if (currencies.some((value) => value !== currency)) {
      return {
        answer: `I can't safely calculate profit for ${range.label} because the period's paid sales or refunds include currencies other than the company's base currency (${currency}). Use the Finance report with the required currency conversion.`,
        facts: { metric: "net-profit", available: false, baseCurrency: currency, currencies, dateRange: range.label },
      };
    }
    const metrics = await getFinancialMetrics({
      warehouseFilter: financialScope,
      from: range.start,
      to: new Date(range.end.getTime() - 1),
    });
    if (metrics.grossProfit === null || metrics.netProfit === null) {
      return {
        answer: `Profit for ${range.label} is unavailable: purchase cost is missing for ${metrics.costMissingCount} delivered item(s). Net sales were ${formatAmount(currency, metrics.netSales)} and operating expenses were ${formatAmount(currency, metrics.operatingExpenses)}. Fix the missing cost records before relying on profit.`,
        facts: { metric: "net-profit", available: false, dateRange: range.label, currency, ...metrics },
      };
    }
    return {
      answer: `Finance result for ${range.label} (Dhaka time): net sales ${formatAmount(currency, metrics.netSales)}; COGS ${formatAmount(currency, metrics.cogs)}; gross profit ${formatAmount(currency, metrics.grossProfit)}; operating expenses ${formatAmount(currency, metrics.operatingExpenses)}; net profit ${formatAmount(currency, metrics.netProfit)}.${metrics.costWarning ? ` ${metrics.costWarning}` : ""}`,
      facts: { metric: "net-profit", available: true, dateRange: range.label, currency, ...metrics },
    };
  }

  /* ───────────── daily-sales ───────────── */
  if (intent === "daily-sales") {
    const totals = await Order.aggregate([
      {
        $match: {
          ...companyFilter,
          ...warehouseFilter,
          createdAt: { $gte: range.start, $lt: range.end },
          orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
        },
      },
      {
        $group: {
          _id: "$currency",
          orderCount: { $sum: 1 },
          sales: { $sum: "$total" },
          paidOrderCount: { $sum: { $cond: [{ $in: ["$paymentStatus", ["paid", "collected"]] }, 1, 0] } },
          paidSales: { $sum: { $cond: [{ $in: ["$paymentStatus", ["paid", "collected"]] }, "$total", 0] } },
          amountDue: {
            $sum: {
              $cond: [
                { $in: ["$paymentStatus", ["pending", "failed"]] },
                { $max: [{ $subtract: ["$total", { $ifNull: ["$paidAmount", 0] }] }, 0] },
                0,
              ],
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const dailySalesByCurrency = totals.map((item) => ({
      currency: item._id || "BDT",
      orderCount: item.orderCount,
      sales: Math.round(item.sales * 100) / 100,
      paidOrderCount: item.paidOrderCount,
      paidSales: Math.round(item.paidSales * 100) / 100,
      amountDue: Math.round(item.amountDue * 100) / 100,
    }));
    const answer = dailySalesByCurrency.length
      ? `Orders for ${range.label} (Dhaka time) ${scopeDescription}: ${dailySalesByCurrency.map((item) => `${item.orderCount} orders worth ${formatAmount(item.currency, item.sales)}; ${item.paidOrderCount} paid/collected (${formatAmount(item.currency, item.paidSales)}); outstanding ${formatAmount(item.currency, item.amountDue)}`).join("; ")}. Sales here means order value created in the period, not cash received in the period.`
      : `No non-cancelled orders were created in ${range.label} ${scopeDescription}.`;
    return { answer, facts: { metric: "daily-sales", dateRange: range.label, timezone: "Asia/Dhaka", scope: scopeDescription, dailySalesByCurrency } };
  }

  /* ───────────── cash-collected ───────────── */
  if (intent === "cash-collected") {
    const collections = await FinancialTransaction.aggregate([
      {
        $match: {
          ...financialScope,
          occurredAt: { $gte: range.start, $lt: range.end },
          type: { $in: ["payment_collection", "cod_collection"] },
          paymentStatus: "verified",
        },
      },
      {
        $group: {
          _id: "$currency",
          amount: { $sum: "$amount" },
          transactionCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const collectionsByCurrency = collections.map((item) => ({
      currency: item._id || "BDT",
      amount: Math.round(item.amount * 100) / 100,
      transactionCount: item.transactionCount,
    }));
    return {
      answer: collectionsByCurrency.length
        ? `Verified money collected in ${range.label} (Dhaka time) ${scopeDescription}: ${collectionsByCurrency.map((item) => `${formatAmount(item.currency, item.amount)} in ${item.transactionCount} collection transaction(s)`).join("; ")}.`
        : `No verified customer or COD collection transactions were recorded in ${range.label} ${scopeDescription}.`,
      facts: { metric: "cash-collected", dateRange: range.label, timezone: "Asia/Dhaka", scope: scopeDescription, collectionsByCurrency },
    };
  }

  /* ───────────── pending-cod ───────────── */
  if (intent === "pending-cod") {
    const warehouseIds = await loadAuthorizedWarehouseIds();
    const pendingCOD = warehouseIds.length
      ? await Shipment.aggregate([
          {
            $match: {
              warehouse: { $in: warehouseIds },
              status: "delivered",
              codAmountExpected: { $gt: 0 },
              codSettlementStatus: { $in: ["pending", "partial", "failed", "disputed"] },
            },
          },
          {
            $group: {
              _id: "$currency",
              shipmentCount: { $sum: 1 },
              expectedAmount: { $sum: { $convert: { input: "$codAmountExpected", to: "double", onError: 0, onNull: 0 } } },
              collectedAmount: { $sum: { $convert: { input: "$codAmountCollected", to: "double", onError: 0, onNull: 0 } } },
            },
          },
          { $sort: { _id: 1 } },
        ])
      : [];
    const pendingByCurrency = pendingCOD.map((item) => ({
      currency: item._id || "BDT",
      shipmentCount: item.shipmentCount,
      expected: Math.round(item.expectedAmount * 100) / 100,
      collected: Math.round(item.collectedAmount * 100) / 100,
      outstanding: Math.round((item.expectedAmount - item.collectedAmount) * 100) / 100,
    }));
    const totalOutstanding = pendingByCurrency.reduce((sum, item) => sum + item.outstanding, 0);
    return {
      answer: pendingByCurrency.length
        ? `Pending COD shipments ${scopeDescription}: ${pendingByCurrency.map((item) => `${item.shipmentCount} shipment(s), expected ${formatAmount(item.currency, item.expected)}, collected ${formatAmount(item.currency, item.collected)}, outstanding ${formatAmount(item.currency, item.outstanding)}`).join("; ")}. Total outstanding across currencies: ${formatAmount("BDT", totalOutstanding)}.`
        : `There are no pending COD shipments awaiting settlement ${scopeDescription}.`,
      facts: { metric: "pending-cod", scope: scopeDescription, pendingByCurrency, totalOutstanding },
    };
  }

  /* ───────────── top-products ───────────── */
  if (intent === "top-products") {
    const products = await Order.aggregate([
      {
        $match: {
          ...companyFilter,
          ...warehouseFilter,
          createdAt: { $gte: range.start, $lt: range.end },
          paymentStatus: { $in: ["paid", "collected"] },
          orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
        },
      },
      { $unwind: "$items" },
      {
        $group: {
          _id: {
            product: { $ifNull: ["$items.product", "$items.name"] },
            currency: { $ifNull: ["$items.currency", "$currency"] },
          },
          name: { $first: { $ifNull: ["$items.name", "Unidentified product"] } },
          sku: { $first: "$items.sku" },
          units: { $sum: numericExpression("$items.qty") },
          sales: { $sum: { $multiply: [numericExpression("$items.price"), numericExpression("$items.qty")] } },
        },
      },
      { $sort: { units: -1, sales: -1 } },
      { $limit: 5 },
    ]);
    const topProducts = products.map((item) => ({
      name: item.name,
      sku: item.sku,
      currency: item._id.currency || "BDT",
      units: item.units,
      sales: Math.round(item.sales * 100) / 100,
    }));
    return {
      answer: topProducts.length
        ? `Best sellers from paid/collected orders in ${range.label} ${scopeDescription}: ${topProducts.map((item) => `${item.name} (${item.units} units, ${formatAmount(item.currency, item.sales)})`).join("; ")}.`
        : `There are no paid/collected product sales in ${range.label} ${scopeDescription}.`,
      facts: { metric: "top-products", dateRange: range.label, scope: scopeDescription, topProducts },
    };
  }

  /* ───────────── unpaid ───────────── */
  if (intent === "unpaid") {
    const totals = await aggregateCurrencyTotals(
      {
        ...companyFilter,
        ...warehouseFilter,
        paymentStatus: { $in: ["pending", "failed"] },
        orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
      },
      { $max: [{ $subtract: ["$total", { $ifNull: ["$paidAmount", 0] }] }, 0] }
    );
    const unpaidByCurrency = totals.map((item) => ({
      currency: item._id || "BDT",
      orderCount: item.orderCount,
      amountDue: Math.round(item.amount * 100) / 100,
    }));
    const answer = unpaidByCurrency.length
      ? `Outstanding customer payments ${scopeDescription}: ${unpaidByCurrency.map((item) => `${formatAmount(item.currency, item.amountDue)} across ${item.orderCount} orders`).join("; ")}. Cancelled, returned, and refunded orders are excluded.`
      : `There are no outstanding customer payments in pending or failed status ${scopeDescription}.`;
    return { answer, facts: { metric: "unpaid-orders", scope: scopeDescription, unpaidByCurrency } };
  }

  /* ───────────── expenses ───────────── */
  if (intent === "expenses") {
    const expenseTotals = await Expense.aggregate([
      {
        $match: {
          ...financialScope,
          occurredAt: { $gte: range.start, $lt: range.end },
        },
      },
      {
        $group: {
          _id: "$currency",
          amount: { $sum: { $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 } } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const expensesByCurrency = expenseTotals.map((item) => ({
      currency: item._id || "BDT",
      amount: Math.round(item.amount * 100) / 100,
      count: item.count,
    }));
    const totalAmount = expensesByCurrency.reduce((sum, item) => sum + item.amount, 0);
    return {
      answer: expensesByCurrency.length
        ? `Expenses in ${range.label} (Dhaka time) ${scopeDescription}: ${expensesByCurrency.map((item) => `${formatAmount(item.currency, item.amount)} across ${item.count} expense(s)`).join("; ")}. Total: ${formatAmount("BDT", totalAmount)}.`
        : `No expenses were recorded in ${range.label} ${scopeDescription}.`,
      facts: { metric: "expenses", dateRange: range.label, scope: scopeDescription, expensesByCurrency, totalAmount },
    };
  }

  /* ───────────── supplier-dues ───────────── */
  if (intent === "supplier-dues") {
    const warehouseIds = await loadAuthorizedWarehouseIds();
    const purchaseOrders = warehouseIds.length
      ? await Order.aggregate([
          {
            $match: {
              ...companyFilter,
              ...warehouseFilter,
              orderType: { $in: ["purchase", "grn", "procurement"] },
              paymentStatus: { $in: ["pending", "failed", "partial"] },
            },
          },
          {
            $group: {
              _id: "$currency",
              orderCount: { $sum: 1 },
              amountDue: { $sum: { $max: [{ $subtract: ["$total", { $ifNull: ["$paidAmount", 0] }] }, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ])
      : [];
    const duesByCurrency = purchaseOrders.map((item) => ({
      currency: item._id || "BDT",
      orderCount: item.orderCount,
      amountDue: Math.round(item.amountDue * 100) / 100,
    }));
    const totalDues = duesByCurrency.reduce((sum, item) => sum + item.amountDue, 0);
    return {
      answer: duesByCurrency.length
        ? `Supplier/outstanding dues ${scopeDescription}: ${duesByCurrency.map((item) => `${formatAmount(item.currency, item.amountDue)} across ${item.orderCount} purchase order(s)`).join("; ")}. Total: ${formatAmount("BDT", totalDues)}.`
        : `There are no outstanding supplier/outstanding dues in pending or failed status ${scopeDescription}.`,
      facts: { metric: "supplier-dues", scope: scopeDescription, duesByCurrency, totalDues },
    };
  }

  /* ───────────── low-stock ───────────── */
  if (intent === "low-stock") {
    const warehouseIds = await loadAuthorizedWarehouseIds();
    const [inventorySummary] = warehouseIds.length
      ? await Inventory.aggregate([
          {
            $match: {
              warehouse: { $in: warehouseIds },
              $expr: {
                $lte: [
                  { $max: [0, { $subtract: [{ $subtract: ["$physicalStock", { $ifNull: ["$reservedStock", 0] }] }, { $ifNull: ["$inTransitStock", 0] }] }] },
                  "$reorderLevel",
                ],
              },
            },
          },
          {
            $addFields: {
              availableStock: {
                $max: [0, { $subtract: [{ $subtract: ["$physicalStock", { $ifNull: ["$reservedStock", 0] }] }, { $ifNull: ["$inTransitStock", 0] }] }],
              },
            },
          },
          { $lookup: { from: Product.collection.name, localField: "product", foreignField: "_id", as: "product" } },
          { $unwind: "$product" },
          { $match: { "product.isActive": true } },
          { $lookup: { from: Warehouse.collection.name, localField: "warehouse", foreignField: "_id", as: "warehouse" } },
          { $unwind: "$warehouse" },
          {
            $project: {
              _id: 0,
              productName: "$product.name",
              sku: "$product.sku",
              warehouseName: "$warehouse.name",
              availableStock: 1,
              reorderLevel: 1,
            },
          },
          { $sort: { availableStock: 1, productName: 1 } },
          { $facet: { positions: [{ $limit: 10 }], count: [{ $count: "total" }] } },
        ])
      : [{ positions: [], count: [] }];
    const positions = inventorySummary.positions;
    const count = inventorySummary.count[0]?.total || 0;
    const answer = count
      ? `${count} warehouse stock position(s) are at or below their reorder level ${scopeDescription}. ${positions.map((item) => `${item.productName} at ${item.warehouseName}: ${item.availableStock} available (reorder at ${item.reorderLevel})`).join("; ")}${count > positions.length ? "; showing the first 10." : ""}`
      : `No warehouse inventory records are at or below their reorder level ${scopeDescription}. This checks Inventory records, not just the product catalog; if you expected an item here, verify its warehouse inventory record and reorder level.`;
    return {
      answer,
      facts: {
        metric: "low-stock",
        scope: scopeDescription,
        lowStockPositionCount: count,
        positions,
        note: "Available stock is physical stock minus reserved and in-transit units, checked per warehouse.",
      },
    };
  }

  /* ───────────── failed-delivery ───────────── */
  if (intent === "failed-delivery") {
    const warehouseIds = await loadAuthorizedWarehouseIds();
    const count = await Shipment.countDocuments({
      status: "failed-delivery",
      warehouse: { $in: warehouseIds },
    });
    return {
      answer: count
        ? `${count} shipment(s) are currently marked failed-delivery ${scopeDescription}. Review the failed-delivery queue and record a retry or return decision.`
        : `There are no shipments currently marked failed-delivery ${scopeDescription}.`,
      facts: { metric: "failed-delivery-shipments", scope: scopeDescription, count },
    };
  }

  /* ───────────── order-backlog ───────────── */
  if (intent === "order-backlog") {
    const rows = await Order.aggregate([
      { $match: { ...companyFilter, ...warehouseFilter, orderStatus: { $in: BACKLOG_STATUSES } } },
      { $group: { _id: "$orderStatus", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const answer = total
      ? `${total} order(s) are still in the active fulfilment backlog: ${rows.map((row) => `${row._id}: ${row.count}`).join(", ")}. Prioritize the oldest orders in each queue.`
      : `There are no orders in the active fulfilment backlog ${scopeDescription}.`;
    return { answer, facts: { metric: "order-backlog", scope: scopeDescription, total, byStatus: rows.map(({ _id, count }) => ({ status: _id, count })) } };
  }

  return {
    answer: "I can identify priority actions that may protect order value or recover COD cash, and report sales, verified collections, profit when cost data is complete, outstanding payments, stock risks, failed deliveries, order backlog, pending COD, expenses, and supplier dues.",
    facts: { supportedMetrics: ["priority-actions", "daily-sales", "cash-collected", "net-profit", "top-products", "unpaid-orders", "low-stock", "failed-delivery-shipments", "order-backlog", "pending-cod", "expenses", "supplier-dues"] },
  };
};

export default { answerBusinessQuestion };
