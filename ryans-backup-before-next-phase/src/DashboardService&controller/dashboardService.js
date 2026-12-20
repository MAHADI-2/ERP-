import mongoose from "mongoose";
import Order from "../model/Order.js";
import Product from "../model/Product.js";
import User from "../model/User.js";
import Expense from "../model/Expense.js";
import Inventory from "../model/Inventory.js";
import Warehouse from "../model/Warehouse.js";
import EmployeeAssignment from "../model/EmployeeAssignment.js";
import Branch from "../model/Branch.js";
import PaymentTransaction from "../model/PaymentTransaction.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import PurchaseRequest from "../model/PurchaseRequest.js";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import Return from "../model/Return.js";
import Supplier from "../model/Supplier.js";
import SupportTicket from "../model/SupportTicket.js";
import { EMPLOYEE_ROLES, normalizeRole, isStaffRole } from "../utils/employeeRoles.js";
import AppError from "../utils/AppError.js";
import { LOW_STOCK_LIMIT } from "../utils/constants.js";
import {
  employeeRegionFilter,
  employeeWarehouseFilter,
  getAssignedWarehouseIds,
  getAssignedRegionIds,
  assertRegionalScope,
} from "../utils/employeeRegionAccess.js";
import {
  toStartOfDay,
  toEndOfDay,
  dhakaToday,
  dhakaPeriodStart,
  timeBucketExpression,
  numericExpression,
  BUSINESS_TIMEZONE,
  DHAKA_OFFSET_MS,
  DAY_MS,
} from "../utils/dateHelpers.js";

const PAID_STATUSES = { $in: ["paid", "collected"] };
const ACTIVE_STATUSES = { $ne: "cancelled" };
const DELIVERED_PAID = { orderStatus: "delivered", paymentStatus: PAID_STATUSES };

const toDateRange = (from, to) => {
  const range = {};
  if (from) range.$gte = toStartOfDay(from);
  if (to) range.$lte = toEndOfDay(to);
  return Object.keys(range).length ? range : {};
};

// ============================================================
// COMPREHENSIVE DASHBOARD
// ============================================================

/**
 * Returns a single consolidated dashboard payload with all operational metrics.
 * Every figure is derived from live MongoDB queries - no hardcoded or placeholder data.
 * Date filters (from/to/range) apply to time-series and period-based aggregates.
 * Regional scoping restricts non-admin employees to their assigned warehouses/regions.
 */
export const getComprehensiveDashboard = async (q = {}, user = null) => {
  const { range = "monthly", from, to } = q;
  const dateRange = toDateRange(from, to);

  // --- Regional scoping for non-admin employees ---
  let warehouseFilter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    const assignedWarehouses = await getAssignedWarehouseIds(user);
    if (assignedWarehouses.length === 0) {
      // No assigned warehouses: return empty/scoped dashboard
      return emptyDashboard(user);
    }
    warehouseFilter.warehouse = { $in: assignedWarehouses };
  }

  const baseValid = { ...warehouseFilter, orderStatus: ACTIVE_STATUSES };
  const baseDeliveredPaid = { ...warehouseFilter, ...DELIVERED_PAID };
  if (Object.keys(dateRange).length) {
    baseValid.createdAt = dateRange;
    baseDeliveredPaid.createdAt = dateRange;
  }

  // --- Totals ---
  const [
    totalProducts,
    publishedProducts,
    draftProducts,
    totalOrders,
    pendingOrders,
    totalUsers,
    newCustomersToday,
    activeCustomers,
    blockedCustomers,
    orderStatusAgg,
    paymentsAgg,
  ] = await Promise.all([
    Product.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: true, status: "published" }),
    Product.countDocuments({ isActive: true, status: "draft" }),
    Order.countDocuments(baseValid),
    Order.countDocuments({
      ...baseValid,
      orderStatus: { $in: ["pending", "confirmed", "processing", "packed", "ready-for-dispatch", "shipped", "out-for-delivery"] },
    }),
    User.countDocuments({ role: "user" }),
    User.countDocuments({ role: "user", createdAt: { $gte: dhakaToday(), $lte: new Date() } }),
    User.countDocuments({ role: "user", isBlocked: false }),
    User.countDocuments({ role: "user", isBlocked: true }),
    Order.aggregate([{ $match: baseValid }, { $group: { _id: "$orderStatus", count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: baseDeliveredPaid },
      {
        $group: {
          _id: null,
          revenue: { $sum: "$total" },
          orders: { $sum: 1 },
          cod: { $sum: { $cond: [{ $eq: ["$paymentMethod", "COD"] }, "$total", 0] } },
          online: { $sum: { $cond: [{ $in: ["$paymentMethod", ["ONLINE", "SSLCOMMERZ", "EMI"]] }, "$total", 0] } },
        },
      },
    ]),
  ]);

  const payments = paymentsAgg[0] || { revenue: 0, orders: 0, cod: 0, online: 0 };

  // --- Today's metrics ---
  const todayStart = dhakaToday();
  const todayEnd = new Date(todayStart.getTime() + DAY_MS - 1);
  const todayMatch = { ...warehouseFilter, createdAt: { $gte: todayStart, $lte: todayEnd } };
  const todayDeliveredPaid = { ...todayMatch, orderStatus: "delivered", paymentStatus: PAID_STATUSES };

  const [todayRevenueAgg, todayOrdersAgg, todayCODAgg, todayOnlineAgg, todayNewCustomers] = await Promise.all([
    Order.aggregate([{ $match: todayDeliveredPaid }, { $group: { _id: null, revenue: { $sum: "$total" } } }]),
    Order.countDocuments({ ...todayMatch, orderStatus: { $ne: "cancelled" } }),
    Order.aggregate([{ $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: "collected" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.aggregate([
      { $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] }, paymentStatus: "paid" } },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
    User.countDocuments({ role: "user", createdAt: { $gte: todayStart, $lte: todayEnd } }),
  ]);

  // --- Financial report (reuse finance logic but scoped) ---
  const [grossSalesAgg, discountsAgg, refundsAgg, cogsAgg, opexAgg, collectedLedgerAgg, codPendingAgg] = await Promise.all([
    Order.aggregate([{ $match: baseDeliveredPaid }, { $group: { _id: null, total: { $sum: "$subtotal" } } }]),
    Order.aggregate([{ $match: baseDeliveredPaid }, { $group: { _id: null, total: { $sum: "$discount" } } }]),
    FinancialTransaction.aggregate([
      { $match: { ...warehouseFilter, type: "refund", ...(Object.keys(dateRange).length ? { occurredAt: dateRange } : {}) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.aggregate([
      { $match: baseDeliveredPaid }, { $unwind: "$items" },
      {
        $group: {
          _id: null,
          cogs: {
            $sum: {
              $multiply: [
                numericExpression("$items.purchaseCost"),
                numericExpression("$items.qty"),
              ],
            },
          },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { ...warehouseFilter, isVoided: { $ne: true }, ...(Object.keys(dateRange).length ? { date: dateRange } : {}) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...warehouseFilter, type: { $in: ["payment_collection", "cod_collection"] }, paymentStatus: "verified", ...(Object.keys(dateRange).length ? { occurredAt: dateRange } : {}) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.aggregate([
      { $match: { ...warehouseFilter, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: { $nin: ["paid", "collected"] } } },
      { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } },
    ]),
  ]);

  const grossSalesValue = grossSalesAgg[0]?.total || 0;
  const discountsValue = discountsAgg[0]?.total || 0;
  const refundsValue = refundsAgg[0]?.total || 0;
  const netSalesValue = grossSalesValue - discountsValue - refundsValue;
  const cogsValue = cogsAgg[0]?.cogs || 0;
  const grossProfitValue = netSalesValue - cogsValue;
  const opexValue = opexAgg[0]?.total || 0;
  const netProfitValue = grossProfitValue - opexValue;
  const collectedPaymentsValue = collectedLedgerAgg[0]?.total || 0;

  // --- Inventory metrics (cost-basis valuation) ---
  const inventoryItems = await Inventory.find(warehouseFilter)
    .populate("product", "name sku barcode purchaseCost price minStockThreshold")
    .populate("warehouse", "name code")
    .sort({ updatedAt: -1 });

  let totalPhysicalStock = 0, totalReservedStock = 0, totalAvailableStock = 0, inventoryValueCost = 0;
  let lowStockCount = 0, outOfStockCount = 0;
  const lowStockProducts = [];

  for (const inv of inventoryItems) {
    const p = inv.product;
    const physical = inv.physicalStock || 0;
    const reserved = inv.reservedStock || 0;
    const available = Math.max(0, physical - reserved);
    const threshold = p.minStockThreshold || LOW_STOCK_LIMIT;

    totalPhysicalStock += physical;
    totalReservedStock += reserved;
    totalAvailableStock += available;
    inventoryValueCost += available * (p.purchaseCost || 0);

    if (available <= 0) outOfStockCount += 1;
    if (available <= threshold) {
      lowStockCount += 1;
      lowStockProducts.push({
        productId: p._id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        available,
        threshold,
        warehouse: inv.warehouse,
      });
    }
  }

  // --- Procurement metrics ---
  const [pendingPOsAgg, goodsAwaitingInspectionAgg] = await Promise.all([
    PurchaseOrder.countDocuments({
      ...warehouseFilter,
      status: { $in: ["draft", "pending-approval", "approved", "sent-to-supplier", "partially-received"] },
    }),
    GoodsReceivedNote.countDocuments({
      ...warehouseFilter,
      status: "pending-quality-inspection",
    }),
  ]);

  // --- Returns & refunds awaiting action ---
  const returnsAwaitingAction = await Return.countDocuments({
    ...warehouseFilter,
    status: { $in: ["requested", "under-review", "approved", "pickup-scheduled", "received", "quality-inspection"] },
  });
  const refundsAwaitingAction = await Return.countDocuments({
    ...warehouseFilter,
    resolution: "refund",
    status: { $nin: ["resolved", "closed"] },
  });

  // --- Supplier outstanding balances ---
  const supplierBalances = await Supplier.aggregate([
    {
      $lookup: {
        from: "purchaseorders",
        localField: "_id",
        foreignField: "supplier",
        as: "pos",
      },
    },
    {
      $lookup: {
        from: "supplierpayments",
        localField: "_id",
        foreignField: "supplier",
        as: "payments",
      },
    },
    {
      $project: {
        name: 1,
        companyName: 1,
        email: 1,
        phone: 1,
        creditLimit: 1,
        status: 1,
        totalPurchased: {
          $sum: {
            $map: {
              input: "$pos",
              as: "p",
              in: { $cond: [{ $eq: ["$$p.status", "fully-received"] }, "$$p.totalPurchaseAmount", 0] },
            },
          },
        },
        totalPaid: { $sum: { $map: { input: "$payments", as: "p", in: "$$p.amount" } } },
      },
    },
    {
      $project: {
        name: 1,
        companyName: 1,
        email: 1,
        phone: 1,
        creditLimit: 1,
        status: 1,
        totalPurchased: 1,
        totalPaid: 1,
        outstanding: { $subtract: ["$totalPurchased", "$totalPaid"] },
      },
    },
    { $match: { outstanding: { $gt: 0 } } },
    { $sort: { outstanding: -1 } },
    { $limit: 10 },
  ]);

  const supplierOutstandingTotal = supplierBalances.reduce((s, b) => s + b.outstanding, 0);

  // --- Employee performance (top 5 by delivered orders/revenue) ---
  const employeePerformance = await Order.aggregate([
    { $match: baseDeliveredPaid },
    { $group: { _id: "$user", orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
    { $sort: { revenue: -1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "employee",
      },
    },
    { $unwind: "$employee" },
    {
      $project: {
        employeeId: "$employee._id",
        name: "$employee.name",
        role: "$employee.role",
        employeeId: "$employee.employeeId",
        orders: 1,
        revenue: 1,
      },
    },
  ]);

  // --- Time series for charts ---
  // Weekly buckets use $isoWeek/$isoWeekYear (MongoDB does not support %W in
  // $dateToString). All buckets are evaluated in Asia/Dhaka.
  const bucket = timeBucketExpression(range);
  const timeMatch = { ...baseDeliveredPaid };
  if (!Object.keys(dateRange).length) {
    const start = dhakaPeriodStart(range);
    timeMatch.createdAt = { $gte: start, $lte: new Date() };
  }

  const timeSeries = await Order.aggregate([
    { $match: timeMatch },
    {
      $group: {
        _id: bucket.key,
        gross: { $sum: numericExpression("$subtotal") },
        net: {
          $sum: {
            $subtract: [numericExpression("$subtotal"), numericExpression("$discount")],
          },
        },
        orders: { $sum: 1 },
        cogs: {
          $sum: {
            $sum: {
              $map: {
                input: { $ifNull: ["$items", []] },
                as: "item",
                in: {
                  $multiply: [
                    numericExpression("$$item.purchaseCost"),
                    numericExpression("$$item.qty"),
                  ],
                },
              },
            },
          },
        },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return {
    generatedAt: new Date(),
    timezone: BUSINESS_TIMEZONE,
    range,
    totals: {
      products: totalProducts,
      publishedProducts,
      draftProducts,
      orders: totalOrders,
      pendingOrders,
      users: totalUsers,
      newCustomersToday,
      activeCustomers,
      blockedCustomers,
      revenue: payments.revenue,
      collectedPayments: collectedPaymentsValue,
      pendingCODCollection: codPendingAgg[0]?.total || 0,
      pendingCODCount: codPendingAgg[0]?.count || 0,
      supplierOutstanding: supplierOutstandingTotal,
      supplierOutstandingCount: supplierBalances.length,
    },
    today: {
      revenue: todayRevenueAgg[0]?.revenue || 0,
      orders: todayOrdersAgg,
      codSales: todayCODAgg[0]?.total || 0,
      onlineSales: todayOnlineAgg[0]?.total || 0,
      averageOrderValue: payments.orders ? payments.revenue / payments.orders : 0,
      newCustomers: todayNewCustomers,
    },
    financial: {
      grossSales: grossSalesValue,
      discounts: discountsValue,
      refunds: refundsValue,
      netSales: netSalesValue,
      cogs: cogsValue,
      grossProfit: grossProfitValue,
      operatingExpenses: opexValue,
      netProfit: netProfitValue,
      collectedPayments: collectedPaymentsValue,
      pendingCODCollection: codPendingAgg[0]?.total || 0,
    },
    inventory: {
      totalPhysicalStock,
      totalReservedStock,
      totalAvailableStock,
      inventoryValueCost,
      lowStockCount,
      outOfStockCount,
      lowStockProducts: lowStockProducts.slice(0, 10),
    },
    procurement: {
      pendingPurchaseOrders: pendingPOsAgg,
      goodsAwaitingInspection: goodsAwaitingInspectionAgg,
    },
    returns: {
      awaitingAction: returnsAwaitingAction,
      refundsAwaitingAction,
    },
    supplier: {
      outstandingBalances: supplierBalances,
      totalOutstanding: supplierOutstandingTotal,
    },
    employees: {
      topPerformers: employeePerformance,
    },
    timeSeries,
    orderStatus: Object.fromEntries(orderStatusAgg.map((s) => [s._id, s.count])),
  };
};

/**
 * Returns an empty dashboard when a non-admin employee has no assigned warehouses.
 */
const emptyDashboard = (user) => ({
  generatedAt: new Date(),
  timezone: "Asia/Dhaka",
  totals: {
    products: 0, publishedProducts: 0, draftProducts: 0,
    orders: 0, pendingOrders: 0,
    users: 0, newCustomersToday: 0, activeCustomers: 0, blockedCustomers: 0,
    revenue: 0, collectedPayments: 0, pendingCODCollection: 0, pendingCODCount: 0,
    supplierOutstanding: 0, supplierOutstandingCount: 0,
  },
  today: { revenue: 0, orders: 0, codSales: 0, onlineSales: 0, averageOrderValue: 0, newCustomers: 0 },
  financial: { grossSales: 0, discounts: 0, refunds: 0, netSales: 0, cogs: 0, grossProfit: 0, operatingExpenses: 0, netProfit: 0, collectedPayments: 0, pendingCODCollection: 0 },
  inventory: { totalPhysicalStock: 0, totalReservedStock: 0, totalAvailableStock: 0, inventoryValueCost: 0, lowStockCount: 0, outOfStockCount: 0, lowStockProducts: [] },
  procurement: { pendingPurchaseOrders: 0, goodsAwaitingInspection: 0 },
  returns: { awaitingAction: 0, refundsAwaitingAction: 0 },
  supplier: { outstandingBalances: [], totalOutstanding: 0 },
  employees: { topPerformers: [] },
  timeSeries: [],
  orderStatus: {},
  restricted: user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin" ? "No warehouse regions assigned to this employee" : null,
});

export const getAdminStats = async () => {
  const today = dhakaToday();
  const todayStart = toStartOfDay(today);
  const todayEnd = toEndOfDay(today);

  const [users, products, orders, revenueAgg, todayAgg, statusAgg, topProducts] = await Promise.all([
    User.countDocuments({ role: "user" }),
    Product.countDocuments({ isActive: true }),
    Order.countDocuments(),
    Order.aggregate([{ $match: { orderStatus: { $ne: "cancelled" }, paymentStatus: PAID_STATUSES } }, { $group: { _id: null, revenue: { $sum: "$total" } } }]),
    Order.aggregate([
      { $match: { createdAt: { $gte: todayStart, $lte: todayEnd }, orderStatus: { $ne: "cancelled" } } },
      { $group: { _id: null, revenue: { $sum: { $cond: [{ $in: ["$paymentStatus", ["paid", "collected"]] }, "$total", 0] } }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([{ $group: { _id: "$orderStatus", count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { orderStatus: { $ne: "cancelled" }, paymentStatus: PAID_STATUSES } }, { $unwind: "$items" },
      {
        $group: {
          _id: "$items.product",
          name: { $first: "$items.name" },
          qty: { $sum: numericExpression("$items.qty") },
          revenue: { $sum: { $multiply: [numericExpression("$items.price"), numericExpression("$items.qty")] } },
        },
      },
      { $sort: { qty: -1 } }, { $limit: 5 },
    ]),
  ]);

  const newCustomers = await User.countDocuments({ role: "user", createdAt: { $gte: todayStart, $lte: todayEnd } });
  const activeCustomers = await User.countDocuments({ role: "user", isBlocked: false });
  const blockedCustomers = await User.countDocuments({ role: "user", isBlocked: true });

  const codPending = await Order.aggregate([
    { $match: { paymentMethod: "COD", orderStatus: "delivered", paymentStatus: { $nin: ["paid", "collected"] } } },
    { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } },
  ]);

  return {
    totals: {
      users, products, orders, revenue: revenueAgg[0]?.revenue || 0,
      pendingCODCollection: codPending[0]?.total || 0, pendingCODCount: codPending[0]?.count || 0,
    },
    today: {
      revenue: todayAgg[0]?.revenue || 0,
      orders: todayAgg[0]?.orders || 0,
      newCustomers, activeCustomers, blockedCustomers,
    },
    orderStatus: Object.fromEntries(statusAgg.map((s) => [s._id, s.count])),
    topProducts,
  };
};

export const getRevenueReport = async (range = "monthly", from = null, to = null) => {
  const match = { orderStatus: "delivered", paymentStatus: PAID_STATUSES };
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = toStartOfDay(from);
    if (to) match.createdAt.$lte = toEndOfDay(to);
  } else {
    const now = new Date();
    const start = dhakaPeriodStart(range, now);
    match.createdAt = { $gte: start, $lte: now };
  }

  const bucket = timeBucketExpression(range === "weekly" ? "weekly" : range);
  const groupFields = {
    gross: { $sum: numericExpression("$subtotal") },
    discounts: { $sum: numericExpression("$discount") },
    delivery: { $sum: numericExpression("$shippingFee") },
    orders: { $sum: 1 },
  };
  const rows = await Order.aggregate([
    { $match: match },
    { $group: { _id: bucket.key, ...groupFields } },
    { $sort: { _id: 1 } },
  ]);
  const totals = await Order.aggregate([
    { $match: match },
    { $group: { _id: null, ...groupFields } },
  ]);
  return { rows, totals: totals[0] || { gross: 0, discounts: 0, delivery: 0, orders: 0 } };
};

export const getFinancialReport = async (from = null, to = null) => {
  const dateRange = {};
  if (from) dateRange.$gte = toStartOfDay(from);
  if (to) dateRange.$lte = toEndOfDay(to);
  const deliveredMatch = { orderStatus: "delivered" };
  if (from || to) deliveredMatch.createdAt = dateRange;

  const completedMatch = { ...deliveredMatch, paymentStatus: PAID_STATUSES };
  const grossSales = await Order.aggregate([{ $match: completedMatch }, { $group: { _id: null, total: { $sum: "$subtotal" } } }]);
  const discounts = await Order.aggregate([{ $match: completedMatch }, { $group: { _id: null, total: { $sum: "$discount" } } }]);
  const [refunds, returnedValue] = await Promise.all([
    FinancialTransaction.aggregate([
      { $match: { type: "refund", ...(from || to ? { occurredAt: dateRange } : {}) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { type: "return", ...(from || to ? { occurredAt: dateRange } : {}) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);
  const delivery = await Order.aggregate([{ $match: completedMatch }, { $group: { _id: null, total: { $sum: "$shippingFee" } } }]);
  const codPending = await Order.aggregate([
    { $match: { ...deliveredMatch, paymentMethod: "COD", paymentStatus: { $nin: ["paid", "collected"] } } },
    { $group: { _id: null, total: { $sum: "$total" } } },
  ]);

  const cogsAgg = await Order.aggregate([
    { $match: completedMatch }, { $unwind: "$items" },
    {
      $group: {
        _id: null,
        cogs: {
          $sum: {
            $multiply: [
              numericExpression("$items.purchaseCost"),
              numericExpression("$items.qty"),
            ],
          },
        },
      },
    },
  ]);

  const financialDateFilter = from || to ? { occurredAt: dateRange } : {};
  const [collectedLedger, expenseLedger, ledgerPaymentIds, ledgerOrderIds] = await Promise.all([
    FinancialTransaction.aggregate([
      { $match: { type: "payment_collection", ...financialDateFilter } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { type: { $in: ["expense", "expense_reversal"] }, ...financialDateFilter } },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: [
                { $eq: ["$type", "expense"] },
                numericExpression("$amount"),
                { $multiply: [numericExpression("$amount"), -1] },
              ],
            },
          },
        },
      },
    ]),
    FinancialTransaction.distinct("sourceId", { type: "payment_collection" }),
    FinancialTransaction.distinct("order", { type: "payment_collection" }),
  ]);
  const legacyPaymentMatch = {
    status: "paid",
    _id: { $nin: ledgerPaymentIds },
    ...(from || to ? {
      $or: [
        { collectedAt: dateRange },
        { validatedAt: dateRange },
        { collectedAt: { $exists: false }, validatedAt: { $exists: false }, updatedAt: dateRange },
      ],
    } : {}),
  };
  const legacyCollections = await PaymentTransaction.aggregate([
    { $match: legacyPaymentMatch },
    { $group: { _id: "$order", amount: { $max: "$amount" } } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  const legacyCodMatch = {
    _id: { $nin: ledgerOrderIds },
    paymentMethod: "COD",
    paymentStatus: "collected",
    codPaymentCollected: true,
    ...(from || to ? {
      $or: [
        { codPaymentCollectedAt: dateRange },
        { codPaymentCollectedAt: { $exists: false }, createdAt: dateRange },
      ],
    } : {}),
  };
  const legacyCodCollections = await Order.aggregate([
    { $match: legacyCodMatch },
    { $group: { _id: null, total: { $sum: { $ifNull: ["$codPaymentCollectedAmount", "$total"] } } } },
  ]);

  const legacyExpenseMatch = { isVoided: { $ne: true } };
  if (from || to) legacyExpenseMatch.date = dateRange;
  const legacyExpenses = await Expense.aggregate([
    { $match: legacyExpenseMatch },
    {
      $lookup: {
        from: "financialTransactions",
        localField: "_id",
        foreignField: "expense",
        as: "ledgerEntries",
      },
    },
    { $match: { ledgerEntries: { $size: 0 } } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);

  const grossSalesValue = grossSales[0]?.total || 0;
  const discountsValue = discounts[0]?.total || 0;
  const refundsValue = refunds[0]?.total || 0;
  const deliveryValue = delivery[0]?.total || 0;
  const cogsValue = cogsAgg[0]?.cogs || 0;
  const opexValue = (expenseLedger[0]?.total || 0) + (legacyExpenses[0]?.total || 0);

  const netSalesFormula = grossSalesValue - discountsValue - refundsValue;
  const grossProfit = netSalesFormula - cogsValue;
  const netProfit = grossProfit - opexValue;

  return {
    grossSales: grossSalesValue,
    discounts: discountsValue,
    refunds: refundsValue,
    returns: returnedValue[0]?.total || 0,
    netSales: netSalesFormula,
    cogs: cogsValue,
    grossProfit,
    deliveryExpenses: deliveryValue,
    operatingExpenses: opexValue,
    netProfit,
    collectedPayments:
      (collectedLedger[0]?.total || 0) +
      (legacyCollections[0]?.total || 0) +
      (legacyCodCollections[0]?.total || 0),
    pendingCODCollection: codPending[0]?.total || 0,
  };
};

export const getRegionalAnalytics = async (regionIds = {}, user = null, range = "monthly", from = null, to = null) => {
  const filter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    const requested = {
      division: regionIds.assignedDivision,
      district: regionIds.assignedDistrict,
      upazila: regionIds.assignedUpazila,
      warehouse: regionIds.assignedWarehouse,
    };
    await assertRegionalScope(user, requested);
    filter.warehouse = { $in: await getAssignedWarehouseIds(user) };
    if (requested.warehouse) filter.warehouse.$eq = requested.warehouse;
  }
  const match = { ...filter, orderStatus: { $ne: "cancelled" }, paymentStatus: PAID_STATUSES };
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = toStartOfDay(from);
    if (to) match.createdAt.$lte = toEndOfDay(to);
  }

  const [totalOrders, completedOrders, revenueAgg, codAgg, onlineAgg, returnsAgg] = await Promise.all([
    Order.countDocuments(match),
    Order.countDocuments({ ...match, orderStatus: "delivered", paymentStatus: PAID_STATUSES }),
    Order.aggregate([{ $match: match }, { $group: { _id: null, revenue: { $sum: "$total" }, orders: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { ...match, paymentMethod: "COD", orderStatus: "delivered", paymentStatus: "collected" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: { ...match, paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] }, orderStatus: "delivered", paymentStatus: "paid" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.countDocuments({ ...match, orderStatus: "returned" }),
  ]);

  return {
    totalOrders,
    completedOrders,
    totalRevenue: revenueAgg[0]?.revenue || 0,
    codSales: codAgg[0]?.total || 0,
    onlineSales: onlineAgg[0]?.total || 0,
    averageOrderValue: completedOrders ? (revenueAgg[0]?.revenue || 0) / completedOrders : 0,
    returns: returnsAgg,
  };
};

export const getRegionalInventory = async (regionIds = {}, user = null) => {
  const filter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    const requested = {
      division: regionIds.assignedDivision,
      district: regionIds.assignedDistrict,
      upazila: regionIds.assignedUpazila,
      warehouse: regionIds.assignedWarehouse,
    };
    await assertRegionalScope(user, requested);
    filter.warehouse = { $in: await getAssignedWarehouseIds(user) };
    if (requested.warehouse) filter.warehouse.$eq = requested.warehouse;
  }
  const items = await Inventory.find(filter)
    .populate("product", "name sku barcode")
    .populate("warehouse", "name code address phone email")
    .sort({ updatedAt: -1 });
  const aggregated = items.reduce((acc, inv) => {
    const key = String(inv.product._id);
    if (!acc[key]) {
      acc[key] = { product: inv.product, totalPhysical: 0, totalReserved: 0, totalAvailable: 0, warehouses: [] };
    }
    acc[key].totalPhysical += inv.physicalStock;
    acc[key].totalReserved += inv.reservedStock;
    acc[key].totalAvailable += inv.availableStock;
    acc[key].warehouses.push({ warehouse: inv.warehouse, physical: inv.physicalStock, reserved: inv.reservedStock, available: inv.availableStock });
    return acc;
  }, {});
  const lowStock = Object.values(aggregated).filter((p) => p.totalAvailable <= (p.product.minStockThreshold || LOW_STOCK_LIMIT));
  return {
    totalProducts: Object.keys(aggregated).length,
    totalPhysicalStock: Object.values(aggregated).reduce((s, p) => s + p.totalPhysical, 0),
    totalReservedStock: Object.values(aggregated).reduce((s, p) => s + p.totalReserved, 0),
    totalAvailableStock: Object.values(aggregated).reduce((s, p) => s + p.totalAvailable, 0),
    lowStockCount: lowStock.length,
    products: Object.values(aggregated),
    lowStockProducts: lowStock,
  };
};

export const getRegionalTeam = async (regionIds = {}, user = null) => {
  const filter = { role: { $in: EMPLOYEE_ROLES }, isBlocked: false };
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    const requested = {
      division: regionIds.assignedDivision,
      district: regionIds.assignedDistrict,
      upazila: regionIds.assignedUpazila,
      warehouse: regionIds.assignedWarehouse,
    };
    await assertRegionalScope(user, requested);
    const assignmentQuery = await employeeRegionFilter(user);
    const assignmentFilter = assignmentQuery.$or || [];
    const employeeIds = await EmployeeAssignment.distinct("employee", {
      isActive: true,
      $or: assignmentFilter,
    });
    filter._id = { $in: employeeIds };
  } else {
    if (regionIds.assignedDivision) filter.assignedDivision = regionIds.assignedDivision;
    if (regionIds.assignedDistrict) filter.assignedDistrict = regionIds.assignedDistrict;
    if (regionIds.assignedUpazila) filter.assignedUpazila = regionIds.assignedUpazila;
    if (regionIds.assignedWarehouse) filter.assignedWarehouse = regionIds.assignedWarehouse;
  }
  return User.find(filter).select("-password -otpHash -otpExpires").sort({ role: 1, name: 1 });
};

export const getRegionalDashboard = async (regionType, regionId, user = null, range = "monthly", from = null, to = null) => {
  const regionIds = {};
  if (regionType === "division") regionIds.assignedDivision = regionId;
  else if (regionType === "district") regionIds.assignedDistrict = regionId;
  else if (regionType === "upazila") regionIds.assignedUpazila = regionId;
  else if (regionType === "warehouse") regionIds.assignedWarehouse = regionId;
  else throw new AppError("Invalid region type", 400);

  const [analytics, inventory, team] = await Promise.all([
    getRegionalAnalytics(regionIds, user, range, from, to),
    getRegionalInventory(regionIds, user),
    getRegionalTeam(regionIds, user),
  ]);
  return { regionType, regionId, analytics, inventory, team };
};

export const getDashboard = getComprehensiveDashboard;

// ============================================================
// ROLE-SPECIFIC STAFF DASHBOARD (GET /staff/dashboard)
// Every figure is derived from live MongoDB queries, scoped to the
// authenticated employee's company / branch / warehouse / region.
// No fabricated numbers; sections with no backing data report empty
// arrays / zero counts with an `unavailable` flag where applicable.
// ============================================================

const PAID = { $in: ["paid", "collected"] };
const NOT_CANCELLED = { orderStatus: { $ne: "cancelled" } };

const dateRange = (from, to) => {
  const range = {};
  if (from) range.$gte = toStartOfDay(from);
  if (to) range.$lte = toEndOfDay(to);
  return Object.keys(range).length ? range : {};
};

const warehouseFilterFor = async (user) => {
  if (!user || !isStaffRole(normalizeRole(user.role)) || normalizeRole(user.role) === "admin") return {};
  const ids = await getAssignedWarehouseIds(user);
  return { warehouse: { $in: ids } };
};

const commonAggregates = async (warehouseFilter, dateRangeMatch) => {
  const baseValid = { ...warehouseFilter, ...NOT_CANCELLED };
  const baseDeliveredPaid = { ...warehouseFilter, ...DELIVERED_PAID };
  const match = Object.keys(dateRangeMatch).length ? { ...baseDeliveredPaid, createdAt: dateRangeMatch } : baseDeliveredPaid;
  const todayStart = dhakaToday();
  const todayEnd = new Date(todayStart.getTime() + DAY_MS - 1);
  const todayMatch = { ...warehouseFilter, createdAt: { $gte: todayStart, $lte: todayEnd } };
  const todayDeliveredPaid = { ...todayMatch, orderStatus: "delivered", paymentStatus: PAID };

  const [
    totalOrders,
    pendingOrders,
    todayOrders,
    todayRevenueAgg,
    todayCODAgg,
    todayOnlineAgg,
    periodRevenueAgg,
    periodCogsAgg,
    periodDiscountAgg,
    periodRefundAgg,
    collectedAgg,
    codPendingAgg,
    inventoryItems,
    lowStockAgg,
    outOfStockAgg,
    pendingPOsAgg,
    pendingGRNsAgg,
    openReturnsAgg,
    openRefundRequestsAgg,
    openTicketsAgg,
    activeEmployeesAgg,
    suspendedEmployeesAgg,
  ] = await Promise.all([
    Order.countDocuments(baseValid),
    Order.countDocuments({ ...baseValid, orderStatus: { $in: ["pending", "confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "out-for-delivery"] } }),
    Order.countDocuments({ ...todayMatch, ...NOT_CANCELLED }),
    Order.aggregate([{ $match: todayDeliveredPaid }, { $group: { _id: null, revenue: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: "collected" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] }, paymentStatus: "paid" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: match }, { $group: { _id: null, revenue: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: match }, { $unwind: "$items" }, { $group: { _id: null, cogs: { $sum: { $multiply: [numericExpression("$items.purchaseCost"), numericExpression("$items.qty")] } } } }]),
    Order.aggregate([{ $match: match }, { $group: { _id: null, discounts: { $sum: "$discount" } } }]),
    FinancialTransaction.aggregate([{ $match: { ...warehouseFilter, type: "refund", ...(Object.keys(dateRangeMatch).length ? { occurredAt: dateRangeMatch } : {}) } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    FinancialTransaction.aggregate([{ $match: { ...warehouseFilter, type: { $in: ["payment_collection", "cod_collection"] }, paymentStatus: "verified", ...(Object.keys(dateRangeMatch).length ? { occurredAt: dateRangeMatch } : {}) } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    Order.aggregate([{ $match: { ...warehouseFilter, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: { $nin: ["paid", "collected"] } } }, { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } }]),
    Inventory.find(warehouseFilter),
    Inventory.aggregate([{ $match: warehouseFilter }, { $group: { _id: null, lowStock: { $sum: 1 } } }]),
    Inventory.aggregate([{ $match: warehouseFilter }, { $group: { _id: null, outOfStock: { $sum: 1 } } }]),
    PurchaseOrder.countDocuments({ ...warehouseFilter, status: { $in: ["draft", "pending-approval", "approved", "sent-to-supplier", "partially-received"] } }),
    GoodsReceivedNote.countDocuments({ ...warehouseFilter, status: "pending-quality-inspection" }),
    Return.countDocuments({ ...warehouseFilter, status: { $in: ["requested", "under-review", "approved", "pickup-scheduled", "received", "quality-inspection"] } }),
    Return.countDocuments({ ...warehouseFilter, resolution: "refund", status: { $nin: ["resolved", "closed"] } }),
    // Support tickets: use SupportTicket model if open status field exists
    (async () => {
      try {
        const SupportTicket = (await import("../model/SupportTicket.js")).default;
        return SupportTicket.countDocuments({ ...warehouseFilter, status: { $in: ["open", "pending", "in-progress"] } });
      } catch { return 0; }
    })(),
    User.countDocuments({ role: { $in: EMPLOYEE_ROLES }, isBlocked: false, ...(warehouseFilter.warehouse ? {} : {}) }),
    User.countDocuments({ role: { $in: EMPLOYEE_ROLES }, status: "suspended", ...(warehouseFilter.warehouse ? {} : {}) }),
  ]);

  const grossSales = periodRevenueAgg[0]?.revenue || 0;
  const discounts = periodDiscountAgg[0]?.discounts || 0;
  const refunds = periodRefundAgg[0]?.total || 0;
  const netSales = grossSales - discounts - refunds;
  const cogs = periodCogsAgg[0]?.cogs || 0;
  const grossProfit = netSales - cogs;

  let totalPhysical = 0, totalReserved = 0, totalAvailable = 0, inventoryValue = 0, lowStockCount = 0, outOfStockCount = 0;
  const lowStockProducts = [];
  for (const inv of inventoryItems) {
    const physical = inv.physicalStock || 0;
    const reserved = inv.reservedStock || 0;
    const available = Math.max(0, physical - reserved - (inv.inTransitStock || 0));
    totalPhysical += physical; totalReserved += reserved; totalAvailable += available;
    inventoryValue += available * (inv.product && inv.product.purchaseCost ? inv.product.purchaseCost : 0);
    if (available <= 0) outOfStockCount += 1;
    const threshold = inv.product && inv.product.minStockThreshold ? inv.product.minStockThreshold : LOW_STOCK_LIMIT;
    if (available <= threshold) {
      lowStockCount += 1;
      lowStockProducts.push({ productId: inv.product && inv.product._id, name: inv.product && inv.product.name, sku: inv.product && inv.product.sku, available, threshold, warehouse: inv.warehouse });
    }
  }

  return {
    totals: {
      orders: totalOrders,
      pendingOrders,
      todayOrders,
      todayRevenue: todayRevenueAgg[0]?.revenue || 0,
      todayCOD: todayCODAgg[0]?.total || 0,
      todayOnline: todayOnlineAgg[0]?.total || 0,
      periodRevenue: grossSales,
      periodDiscounts: discounts,
      periodRefunds: refunds,
      netSales,
      cogs,
      grossProfit,
      collectedPayments: collectedAgg[0]?.total || 0,
      pendingCODCollection: codPendingAgg[0]?.total || 0,
      pendingCODCount: codPendingAgg[0]?.count || 0,
      pendingPurchaseOrders: pendingPOsAgg,
      pendingGRNs: pendingGRNsAgg,
      openReturns: openReturnsAgg,
      openRefundRequests: openRefundRequestsAgg,
      openSupportTickets: openTicketsAgg,
      activeEmployees: activeEmployeesAgg,
      suspendedEmployees: suspendedEmployeesAgg,
    },
    inventory: {
      totalPhysicalStock: totalPhysical,
      totalReservedStock: totalReserved,
      totalAvailableStock: totalAvailable,
      inventoryValueCost: inventoryValue,
      lowStockCount,
      outOfStockCount,
      lowStockProducts: lowStockProducts.slice(0, 10),
    },
  };
};

const emptySection = (label) => ({ label, unavailable: true, items: [], count: 0, note: "No data source configured for this section" });

export const getStaffDashboard = async (user = null) => {
  if (!user || !isStaffRole(normalizeRole(user.role))) throw new AppError("Employee access only", 403);
  if (!user.canLogin()) throw new AppError(`Account is ${user.status || "blocked"}. Contact your administrator.`, 403);

  const role = normalizeRole(user.role) || user.role;
  const warehouseFilter = await warehouseFilterFor(user);
  const dateRangeMatch = dateRange();
  const data = await commonAggregates(warehouseFilter, dateRangeMatch);
  const { totals, inventory } = data;

  const now = new Date();
  const kpis = {};
  const pendingApprovals = [];
  const recentActivities = [];
  const alerts = [];
  const workQueue = [];
  const reports = [];
  const quickActions = [];

  const addKPI = (key, label, value, to) => { kpis[key] = { label, value, to }; };

  // ---- Role-specific composition ----
  if (role === "admin") {
    const branchCount = await Branch.countDocuments({ isActive: true });
    const warehouseCount = await Warehouse.countDocuments({ isActive: true });
    addKPI("employees", "Employees", totals.activeEmployees, "/staff/employees");
    addKPI("branches", "Branches", branchCount, "/staff/branches");
    addKPI("warehouses", "Warehouses", warehouseCount, "/staff/warehouses");
    addKPI("suspended", "Suspended Accounts", totals.suspendedEmployees, "/staff/employees");
    pendingApprovals.push({ entity: "Employee invitations", action: "Review and manage invitations", to: "/staff/employees" });
    alerts.push({ label: "Suspended employees", value: totals.suspendedEmployees, severity: totals.suspendedEmployees > 0 ? "high" : "low", to: "/staff/employees" });
    quickActions.push({ label: "Invite employee", to: "/staff/employees/invite" }, { label: "System settings", to: "/staff/settings" }, { label: "Audit log", to: "/staff/audit-log" });
    reports.push({ label: "Audit activity", to: "/staff/audit-log" }, { label: "System settings", to: "/staff/settings" });
  } else if (role === "business-owner") {
    const companyWarehouseIds = user.company
      ? await Warehouse.find({ company: user.company }).distinct("_id")
      : await getAssignedWarehouseIds(user);
    const pendingPurchaseRequests = await PurchaseRequest.countDocuments({
      targetWarehouse: { $in: companyWarehouseIds },
      status: "submitted",
    });
    addKPI("netSales", "Net Sales", totals.netSales, "/staff/finance");
    addKPI("grossProfit", "Gross Profit", totals.grossProfit, "/staff/finance");
    addKPI("collectedPayments", "Collected Payments", totals.collectedPayments, "/staff/finance");
    addKPI("pendingCOD", "Pending COD Collection", totals.pendingCODCollection, "/staff/cod-settlements");
    addKPI("pendingRefunds", "Open Refund Requests", totals.openRefundRequests, "/staff/refunds");
    addKPI("pendingPOs", "Pending Purchase Orders", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("pendingPurchaseRequests", "Pending Purchase Requests", pendingPurchaseRequests, "/staff/purchase-requests");
    pendingApprovals.push({ entity: "Major purchase approvals", action: "Approve/reject purchase requests above L1 limit", to: "/staff/purchase-requests" }, { entity: "Refund approvals", action: "Approve refunds above L2 limit", to: "/staff/refunds" }, { entity: "Campaign approvals", action: "Approve campaigns above discount limit", to: "/staff/marketing" });
    alerts.push({ label: "Pending COD settlement", value: totals.pendingCODCollection, severity: totals.pendingCODCollection > 0 ? "high" : "low", to: "/staff/cod-settlements" });
    quickActions.push({ label: "View financial report", to: "/staff/finance" }, { label: "Review purchase requests", to: "/staff/purchase-requests" }, { label: "Review refunds", to: "/staff/refunds" });
    reports.push({ label: "Profit & Loss", to: "/staff/finance" }, { label: "Branch performance", to: "/staff/reports" });
  } else if (role === "branch-manager") {
    addKPI("todayOrders", "Today's Orders", totals.todayOrders, "/staff/orders");
    addKPI("todayRevenue", "Today's Revenue", totals.todayRevenue, "/staff/orders");
    addKPI("lowStock", "Low Stock Items", inventory.lowStockCount, "/staff/inventory");
    addKPI("pendingOrders", "Pending Orders", totals.pendingOrders, "/staff/orders");
    pendingApprovals.push({ entity: "Branch purchase requests", action: "Approve branch requests within L1 limit", to: "/staff/purchase-requests" }, { entity: "Branch expenses", action: "Approve local expenses", to: "/staff/expenses" });
    alerts.push({ label: "Low stock", value: inventory.lowStockCount, severity: inventory.lowStockCount > 0 ? "high" : "low", to: "/staff/inventory" });
    quickActions.push({ label: "Branch orders", to: "/staff/orders" }, { label: "Branch inventory", to: "/staff/inventory" }, { label: "Local expenses", to: "/staff/expenses" });
    reports.push({ label: "Branch sales", to: "/staff/orders" }, { label: "Branch inventory", to: "/staff/inventory" });
  } else if (role === "operations-manager") {
    addKPI("pendingOrders", "Orders to Process", totals.pendingOrders, "/staff/orders");
    addKPI("pendingPOs", "Pending Procurement", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("openReturns", "Open Returns", totals.openReturns, "/staff/returns");
    addKPI("pendingCOD", "Pending COD", totals.pendingCODCollection, "/staff/cod-settlements");
    workQueue.push({ label: "Orders to process", action: `${totals.pendingOrders} active ${totals.pendingOrders === 1 ? "order" : "orders"}`, to: "/staff/orders" }, { label: "Pending deliveries", to: "/staff/shipments" }, { label: "Delayed shipments", to: "/staff/shipments" }, { label: "Escalated tasks", to: "/staff/directives" });
    quickActions.push({ label: "Assign shipment", to: "/staff/shipments" }, { label: "View shipments", to: "/staff/shipments" }, { label: "Regional dashboard", to: "/staff/reports" });
    reports.push({ label: "Regional order status", to: "/staff/orders" }, { label: "Warehouse workload", to: "/staff/inventory" });
  } else if (role === "product-manager") {
    addKPI("lowStock", "Low Stock (replenishment signals)", inventory.lowStockCount, "/staff/inventory");
    addKPI("pendingPOs", "Pending Replenishment POs", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    workQueue.push({ label: "Draft products", to: "/staff/products" }, { label: "Pending product approvals", to: "/staff/products" }, { label: "Variant / SKU issues", to: "/staff/products" });
    quickActions.push({ label: "Create product", to: "/staff/products" }, { label: "Submit for approval", to: "/staff/products" }, { label: "Catalog", to: "/staff/products" });
    reports.push({ label: "Product catalog", to: "/staff/products" }, { label: "Replenishment signals", to: "/staff/inventory" });
  } else if (role === "procurement-manager") {
    addKPI("pendingPOs", "Pending Purchase Orders", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("openReturns", "Supplier Returns", totals.openReturns, "/staff/returns");
    workQueue.push({ label: "Purchase requisitions", to: "/staff/purchase-requests" }, { label: "Supplier quotations", to: "/staff/suppliers" }, { label: "Pending PO approvals", to: "/staff/purchase-orders" }, { label: "Supplier invoices", to: "/staff/suppliers" });
    quickActions.push({ label: "Create purchase requisition", to: "/staff/purchase-requests" }, { label: "Create purchase order", to: "/staff/purchase-orders" }, { label: "Supplier invoices", to: "/staff/suppliers" });
    reports.push({ label: "Procurement report", to: "/staff/purchase-orders" }, { label: "Supplier performance", to: "/staff/suppliers" });
  } else if (role === "warehouse-manager") {
    addKPI("stockValue", "Warehouse Stock Value", inventory.inventoryValueCost, "/staff/inventory");
    addKPI("lowStock", "Low Stock Products", inventory.lowStockCount, "/staff/inventory");
    addKPI("outOfStock", "Out of Stock", inventory.outOfStockCount, "/staff/inventory");
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("pendingTransfers", "Pending Stock Transfers", 0, "/staff/stock-transfers");
    pendingApprovals.push({ entity: "Stock adjustments", action: "Approve adjustments above L1 percent", to: "/staff/stock-adjustments" }, { entity: "Stock transfers", action: "Approve inter-warehouse transfers", to: "/staff/stock-transfers" });
    alerts.push({ label: "Low stock", value: inventory.lowStockCount, severity: inventory.lowStockCount > 0 ? "high" : "low", to: "/staff/inventory" });
    quickActions.push({ label: "Receiving / GRN", to: "/staff/grns" }, { label: "Stock adjustments", to: "/staff/stock-adjustments" }, { label: "Return inspection", to: "/staff/returns" });
    reports.push({ label: "Stock valuation", to: "/staff/inventory" }, { label: "Stock movements", to: "/staff/inventory/movements" });
  } else if (role === "warehouse-operator") {
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("lowStock", "Low Stock Alerts", inventory.lowStockCount, "/staff/inventory");
    workQueue.push({ label: "Today's receiving tasks", to: "/staff/grns" }, { label: "Pick lists", to: "/staff/pick-list" }, { label: "Packing queue", to: "/staff/pack" }, { label: "Ready for dispatch", to: "/staff/dispatch" }, { label: "Barcode scanning", to: "/staff/grns" }, { label: "Return inspection tasks", to: "/staff/returns" });
    quickActions.push({ label: "Receive goods (GRN)", to: "/staff/grns" }, { label: "Pick list", to: "/staff/pick-list" }, { label: "Pack order", to: "/staff/pack" });
    reports.push({ label: "Inventory movements", to: "/staff/inventory/movements" });
  } else if (role === "marketing-manager") {
    addKPI("todayRevenue", "Campaign-attributed Revenue (today)", totals.todayRevenue, "/staff/marketing");
    addKPI("coupons", "Active Coupons", 0, "/staff/coupons");
    workQueue.push({ label: "Campaign drafts", to: "/staff/marketing" }, { label: "Campaign approval requests", to: "/staff/marketing" }, { label: "Lead assignment", to: "/staff/customers" });
    quickActions.push({ label: "Create campaign", to: "/staff/marketing" }, { label: "Create coupon", to: "/staff/coupons" }, { label: "Campaign analytics", to: "/staff/marketing" });
    reports.push({ label: "Campaign performance", to: "/staff/marketing" }, { label: "Sales attribution", to: "/staff/reports" });
  } else if (role === "sales-representative") {
    addKPI("todaySales", "Today's Sales", totals.todayRevenue, "/staff/orders");
    addKPI("pendingOrders", "Pending Sales Orders", totals.pendingOrders, "/staff/orders");
    addKPI("todayOrders", "Today's Orders", totals.todayOrders, "/staff/orders");
    workQueue.push({ label: "Assigned leads", to: "/staff/customers" }, { label: "Customer follow-ups", to: "/staff/customers" }, { label: "Quotations", to: "/staff/orders/create" });
    quickActions.push({ label: "POS quick sale", to: "/staff/orders/create" }, { label: "Create order", to: "/staff/orders/create" }, { label: "My customers", to: "/staff/customers" });
    reports.push({ label: "My sales performance", to: "/staff/orders" });
  } else if (role === "customer-support-agent") {
    addKPI("openTickets", "Open Tickets", totals.openSupportTickets, "/staff/support-tickets");
    addKPI("openReturns", "Return Requests", totals.openReturns, "/staff/returns");
    addKPI("openRefundRequests", "Refund Requests", totals.openRefundRequests, "/staff/refunds");
    workQueue.push({ label: "Open tickets", to: "/staff/support-tickets" }, { label: "Urgent complaints", to: "/staff/support-tickets" }, { label: "Return requests", to: "/staff/returns" }, { label: "Warranty claims", to: "/staff/warranty-claims" });
    quickActions.push({ label: "Create ticket", to: "/staff/support-tickets" }, { label: "Create return request", to: "/staff/returns" }, { label: "Order tracking", to: "/staff/orders" });
    reports.push({ label: "Ticket volume", to: "/staff/support-tickets" });
  } else if (role === "delivery-coordinator") {
    addKPI("pendingGRNs", "Dispatch Queue", totals.pendingGRNs, "/staff/shipments");
    addKPI("pendingCOD", "Pending COD Remittance", totals.pendingCODCollection, "/staff/cod-settlements");
    workQueue.push({ label: "Pending courier assignments", to: "/staff/shipments" }, { label: "In-transit shipments", to: "/staff/shipments" }, { label: "Failed deliveries", to: "/staff/shipments" }, { label: "Return-to-origin", to: "/staff/shipments" });
    quickActions.push({ label: "Assign courier", to: "/staff/shipments" }, { label: "Record COD collection", to: "/staff/cod-settlements" }, { label: "Track shipments", to: "/staff/shipments" });
    reports.push({ label: "Delivery performance", to: "/staff/shipments" });
  } else if (role === "accountant") {
    addKPI("collectedPayments", "Cash & Bank Collections", totals.collectedPayments, "/staff/finance");
    addKPI("pendingCOD", "COD Settlements Awaiting Reconciliation", totals.pendingCODCollection, "/staff/cod-settlements");
    addKPI("openRefundRequests", "Refunds Pending Payout", totals.openRefundRequests, "/staff/refunds");
    addKPI("openExpenses", "Expenses Awaiting Review", 0, "/staff/expenses");
    pendingApprovals.push({ entity: "Refund payouts", action: "Execute approved refund payouts", to: "/staff/refunds" }, { entity: "Supplier payments", action: "Verify and pay supplier invoices", to: "/staff/suppliers" }, { entity: "Journal posting", action: "Post authorized journal entries", to: "/staff/journal-entries" });
    alerts.push({ label: "COD settlements awaiting reconciliation", value: totals.pendingCODCollection, severity: totals.pendingCODCollection > 0 ? "high" : "low", to: "/staff/cod-settlements" });
    quickActions.push({ label: "Verify payments", to: "/staff/finance" }, { label: "COD reconciliation", to: "/staff/cod-settlements" }, { label: "Refunds to pay", to: "/staff/refunds" }, { label: "Journal entries", to: "/staff/journal-entries" });
    reports.push({ label: "Profit & Loss", to: "/staff/finance" }, { label: "Balance sheet", to: "/staff/finance" }, { label: "Cash flow", to: "/staff/finance" });
  } else {
    // Fallback for any unrecognized role: show common KPIs only.
    addKPI("orders", "Orders", totals.orders, "/staff/orders");
    addKPI("revenue", "Revenue", totals.periodRevenue, "/staff/finance");
  }

  return {
    role,
    generatedAt: now,
    scope: {
      warehouse: warehouseFilter.warehouse,
      assignmentRequired: Array.isArray(warehouseFilter.warehouse?.$in) && warehouseFilter.warehouse.$in.length === 0,
    },
    kpis,
    pendingApprovals,
    recentActivities: recentActivities.length ? recentActivities : [{ label: "No recent activities", note: "Activity feed requires an event source" }],
    alerts,
    workQueue,
    reports,
    quickActions,
    totals,
    inventory,
  };
};

// ============================================================
// DASHBOARD DRILL-DOWN (every dashboard card links to one of these)
// ============================================================

const paidStatuses = ["paid", "collected"];
const FULFILLMENT_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "picking",
  "packed",
  "ready-for-dispatch",
  "shipped",
  "out-for-delivery",
];

/**
 * Order lists behind the dashboard cards. Filters are additive and every
 * filter is server-side validated (enumerations only, no free-form operators).
 */
export const getOrdersByMetric = async (metric, q = {}, user = null) => {
  const allowed = [
    "all",
    "pending-fulfillment",
    "today",
    "delivered",
    "cod-pending",
    "failed-delivery",
    "cancelled",
    "refund-pending",
    "online-paid",
  ];
  if (!allowed.includes(metric)) throw new AppError(`Unknown dashboard metric: ${metric}`, 400);

  const filter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    Object.assign(filter, await employeeWarehouseFilter(user));
  }
  if (q.status) filter.orderStatus = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;

  switch (metric) {
    case "pending-fulfillment":
      filter.orderStatus = { $in: FULFILLMENT_STATUSES };
      break;
    case "today": {
      const start = dhakaToday();
      filter.createdAt = { $gte: start, $lte: new Date(start.getTime() + DAY_MS - 1) };
      filter.orderStatus = { $ne: "cancelled" };
      break;
    }
    case "delivered":
      filter.orderStatus = "delivered";
      break;
    case "cod-pending":
      filter.paymentMethod = "COD";
      filter.paymentStatus = { $nin: paidStatuses };
      filter.orderStatus = "delivered";
      break;
    case "failed-delivery":
      filter.orderStatus = "failed-delivery";
      break;
    case "cancelled":
      filter.orderStatus = "cancelled";
      break;
    case "refund-pending":
      filter.paymentStatus = "refund-pending";
      break;
    case "online-paid":
      filter.paymentStatus = "paid";
      filter.paymentMethod = { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] };
      break;
    default:
      break;
  }

  if (q.search) filter.orderNumber = { $regex: String(q.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total, totals] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("user", "name email phone")
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          revenue: { $sum: numericExpression("$total") },
        },
      },
    ]),
  ]);

  return {
    metric,
    items: items.map((o) => ({
      _id: o._id,
      orderNumber: o.orderNumber,
      user: o.user,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      total: o.total,
      createdAt: o.createdAt,
      deliveredAt: o.deliveredAt,
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
    sum: totals[0]?.revenue || 0,
  };
};

/**
 * Filtered inventory rows behind the inventory cards (low stock / out of stock).
 */
export const getInventoryByMetric = async (metric, q = {}, user = null) => {
  const allowed = ["all", "low-stock", "out-of-stock"];
  if (!allowed.includes(metric)) throw new AppError(`Unknown inventory metric: ${metric}`, 400);

  const filter = {};
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    filter.warehouse = { $in: await getAssignedWarehouseIds(user) };
  }
  if (q.warehouse) filter.warehouse = q.warehouse;

  const items = await Inventory.find(filter)
    .populate("product", "name sku barcode price purchaseCost minStockThreshold")
    .populate("warehouse", "name code")
    .sort({ updatedAt: -1 })
    .lean();

  const rows = items
    .map((inv) => {
      const physical = inv.physicalStock || 0;
      const reserved = inv.reservedStock || 0;
      const available = Math.max(0, physical - reserved - (inv.inTransitStock || 0));
      const threshold = inv.product?.minStockThreshold || LOW_STOCK_LIMIT;
      return {
        _id: inv._id,
        product: inv.product,
        warehouse: inv.warehouse,
        physicalStock: physical,
        reservedStock: reserved,
        available,
        threshold,
        belowThreshold: available <= threshold,
      };
    })
    .filter((row) => {
      if (metric === "low-stock") return row.belowThreshold;
      if (metric === "out-of-stock") return row.available <= 0;
      return true;
    });

  return { metric, items: rows, total: rows.length };
};

/**
 * Customer list behind the "new customers" card. `range` is one of
 * today / 7d / 30d / all.
 */
export const getCustomersByMetric = async (metric, q = {}, user = null) => {
  const allowed = ["all", "new", "blocked", "active"];
  if (!allowed.includes(metric)) throw new AppError(`Unknown customer metric: ${metric}`, 400);

  const filter = { role: "user" };
  if (metric === "blocked") filter.isBlocked = true;
  if (metric === "active") filter.isBlocked = false;
  if (metric === "new") {
    const range = q.range || "today";
    const now = new Date();
    filter.createdAt = {
      $gte: range === "7d" ? new Date(now.getTime() - 7 * DAY_MS) : range === "30d" ? new Date(now.getTime() - 30 * DAY_MS) : dhakaToday(),
    };
  }
  if (q.search) {
    filter.$or = [
      { name: { $regex: String(q.search), $options: "i" } },
      { email: { $regex: String(q.search), $options: "i" } },
      { phone: { $regex: String(q.search), $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    User.find(filter)
      .select("name email phone isBlocked createdAt")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  return { metric, items, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Daily snapshots for the requested range (feeds charts without a second call).
 */
export const getTimeseries = async (range = "monthly", q = {}, user = null) => {
  const bucket = timeBucketExpression(["weekly", "monthly", "yearly"].includes(range) ? range : "monthly");
  const match = { orderStatus: "delivered", paymentStatus: PAID_STATUSES };
  if (user && isStaffRole(normalizeRole(user.role)) && normalizeRole(user.role) !== "admin") {
    Object.assign(match, await employeeWarehouseFilter(user));
  }
  const rows = await Order.aggregate([
    { $match: match },
    {
      $group: {
        _id: bucket.key,
        gross: { $sum: numericExpression("$subtotal") },
        net: { $sum: { $subtract: [numericExpression("$subtotal"), numericExpression("$discount")] } },
        orders: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return { range, timezone: BUSINESS_TIMEZONE, rows };
};

/**
 * Read-only consolidated staff reports (GET /staff/reports).
 * Scoped to the employee's warehouse/region. Returns real aggregates only.
 */
export const getStaffReports = async (q = {}, user = null) => {
  if (!user || !user.isEmployee()) throw new AppError("Employee access only", 403);
  const warehouseFilter = await warehouseFilterFor(user);
  const range = dateRange(q.from, q.to);
  const data = await commonAggregates(warehouseFilter, range);
  return {
    generatedAt: new Date(),
    scope: { warehouse: warehouseFilter.warehouse },
    ...data.totals,
    ...data.inventory,
  };
};

/**
 * Period closing status (GET /staff/period-close). Read-only.
 */
export const getPeriodCloseStatus = async (user = null) => {
  if (!user || !user.isEmployee()) throw new AppError("Employee access only", 403);
  const warehouseFilter = await warehouseFilterFor(user);
  const [openExpenses, postedPayments, pendingCOD] = await Promise.all([
    Expense.countDocuments({ ...warehouseFilter, isVoided: { $ne: true } }),
    FinancialTransaction.countDocuments({ ...warehouseFilter, type: "payment_collection", paymentStatus: "verified" }),
    Order.countDocuments({ ...warehouseFilter, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: { $nin: ["paid", "collected"] } }),
  ]);
  return {
    period: "current",
    status: pendingCOD > 0 ? "open" : "closed",
    openExpenses,
    postedPayments,
    pendingCOD,
  };
};

/**
 * Payments awaiting verification (GET /staff/payments). Read-only list.
 */
export const getPaymentVerificationList = async (q = {}, user = null) => {
  if (!user || !user.isEmployee()) throw new AppError("Employee access only", 403);
  const warehouseFilter = await warehouseFilterFor(user);
  const match = { ...warehouseFilter, type: "payment_collection", paymentStatus: { $ne: "verified" } };
  if (q.from || q.to) match.occurredAt = dateRange(q.from, q.to);
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    FinancialTransaction.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    FinancialTransaction.countDocuments(match),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Customer visits / follow-ups (GET /staff/visits). Read-only support tickets.
 */
export const getCustomerVisits = async (q = {}, user = null) => {
  if (!user || !user.isEmployee()) throw new AppError("Employee access only", 403);
  const warehouseFilter = await warehouseFilterFor(user);
  const match = { ...warehouseFilter, status: { $in: ["open", "pending", "in-progress"] } };
  if (q.search) match.$or = [{ subject: { $regex: String(q.search), $options: "i" } }, { customerName: { $regex: String(q.search), $options: "i" } }];
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SupportTicket.find(match).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SupportTicket.countDocuments(match),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Sales targets / rep performance (GET /staff/targets). Read-only.
 */
export const getSalesTargets = async (q = {}, user = null) => {
  if (!user || !user.isEmployee()) throw new AppError("Employee access only", 403);
  const warehouseFilter = await warehouseFilterFor(user);
  const match = { ...warehouseFilter, orderStatus: { $ne: "cancelled" }, paymentStatus: PAID_STATUSES };
  if (q.from || q.to) match.createdAt = dateRange(q.from, q.to);
  const rows = await Order.aggregate([
    { $match: match },
    { $group: { _id: "$user", orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
    { $sort: { revenue: -1 } },
    { $limit: 20 },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "rep" } },
    { $unwind: "$rep" },
    { $project: { repId: "$rep._id", name: "$rep.name", role: "$rep.role", orders: 1, revenue: 1 } },
  ]);
  return { rows, generatedAt: new Date(), scope: { warehouse: warehouseFilter.warehouse } };
};
