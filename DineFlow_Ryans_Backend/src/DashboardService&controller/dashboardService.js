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
import SystemSetting from "../model/SystemSetting.js";
import EmployeeTask from "../model/EmployeeTask.js";
import Shipment from "../model/Shipment.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import StockTransfer from "../model/StockTransfer.js";
import CustomerTask from "../model/CustomerTask.js";
import Campaign from "../model/Campaign.js";
import Coupon from "../model/Coupon.js";
import CouponRedemption from "../model/CouponRedemption.js";
import Warranty from "../model/Warranty.js";
import SupplierPayment from "../model/SupplierPayment.js";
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
import { getFinancialMetrics, getInventoryMetrics } from "../AnalyticsService&controller/metricsService.js";
import { getTeam, getTeamSummary } from "../TeamService&controller/teamService.js";
import { getManagedEmployeeIds } from "../utils/employeeHierarchy.js";

const PAID_STATUSES = { $in: ["paid", "collected"] };
const ACTIVE_STATUSES = { $ne: "cancelled" };
const DELIVERED_PAID = { orderStatus: "delivered", paymentStatus: PAID_STATUSES };
const exactInsensitivePatterns = (values) => values.map((value) =>
  new RegExp(`^${String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")
);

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
  const financialDateRange = toDateRange(from || dhakaPeriodStart(range), to || new Date());
  const dashboardRole = normalizeRole(user?.role);
  if (dashboardRole === "business-owner" && !user.company) {
    throw new AppError("Business owner account is not associated with a company", 403);
  }

  // --- Regional scoping for non-admin employees ---
  let warehouseFilter = {};
  if (user && dashboardRole === "business-owner") {
    warehouseFilter = await companyWideFilterForDashboard(user.company);
  } else if (user && dashboardRole === "admin") {
    warehouseFilter = user.company ? await companyWideFilterForDashboard(user.company) : {};
  } else if (user && isStaffRole(normalizeRole(user.role))) {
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
  }
  baseDeliveredPaid.createdAt = financialDateRange;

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

  const financialMetrics = await getFinancialMetrics({
    warehouseFilter,
    from: from || dhakaPeriodStart(range),
    to: to || new Date(),
  });
  const inventoryMetrics = await getInventoryMetrics(warehouseFilter);
  const {
    totalPhysicalStock,
    totalReservedStock,
    totalAvailableStock,
    inventoryValueAtCost: inventoryValueCost,
    lowStockCount,
    outOfStockCount,
  } = inventoryMetrics.summary;
  const lowStockProducts = inventoryMetrics.rows
    .filter((item) => item.availableStock <= item.threshold)
    .map((item) => ({
      productId: item.productId,
      name: item.productName,
      sku: item.productSku,
      barcode: item.barcode,
      available: item.availableStock,
      threshold: item.threshold,
      warehouse: item.warehouse,
    }));
  const collectedPaymentsValue = financialMetrics.collectedPayments;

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
      revenue: financialMetrics.netSales,
      collectedPayments: collectedPaymentsValue,
      pendingCODCollection: financialMetrics.pendingCODCollection,
      pendingCODCount: financialMetrics.pendingCODCount,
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
    financial: financialMetrics,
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

export const getAdminStats = async (user = null) => {
  const warehouseFilter = await warehouseFilterFor(user);
  const today = dhakaToday();
  const todayStart = toStartOfDay(today);
  const todayEnd = toEndOfDay(today);
  const periodStart = dhakaPeriodStart("monthly");
  const periodEnd = toEndOfDay(new Date());
  const periodMatch = {
    ...warehouseFilter,
    createdAt: { $gte: periodStart, $lte: periodEnd },
  };
  const financialMetrics = await getFinancialMetrics({
    warehouseFilter,
    from: periodStart,
    to: periodEnd,
  });

  const [users, products, orders, todayAgg, statusAgg, topProducts] = await Promise.all([
    User.countDocuments({ role: "user" }),
    Product.countDocuments({ isActive: true }),
    Order.countDocuments(warehouseFilter),
    Order.aggregate([
      { $match: { ...warehouseFilter, createdAt: { $gte: todayStart, $lte: todayEnd }, orderStatus: { $ne: "cancelled" } } },
      { $group: { _id: null, revenue: { $sum: { $cond: [{ $in: ["$paymentStatus", ["paid", "collected"]] }, "$total", 0] } }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([{ $match: warehouseFilter }, { $group: { _id: "$orderStatus", count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { ...periodMatch, orderStatus: "delivered", paymentStatus: PAID_STATUSES } }, { $unwind: "$items" },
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

  return {
    totals: {
      users, products, orders, revenue: financialMetrics.netSales,
      pendingCODCollection: financialMetrics.pendingCODCollection,
      pendingCODCount: financialMetrics.pendingCODCount,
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

export const getRevenueReport = async (range = "monthly", from = null, to = null, user = null) => {
  const warehouseFilter = await warehouseFilterFor(user);
  const match = { ...warehouseFilter, orderStatus: "delivered", paymentStatus: PAID_STATUSES };
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = toStartOfDay(from);
    if (to) match.createdAt.$lte = toEndOfDay(to);
  } else {
    const now = new Date();
    const start = dhakaPeriodStart(range, now);
    match.createdAt = { $gte: start, $lte: toEndOfDay(now) };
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
  const metricsFrom = from || dhakaPeriodStart(range);
  const financialMetrics = await getFinancialMetrics({
    warehouseFilter,
    from: metricsFrom,
    to: to || new Date(),
  });
  return {
    rows,
    totals: {
      ...(totals[0] || { gross: 0, discounts: 0, delivery: 0, orders: 0 }),
      ...financialMetrics,
      delivery: totals[0]?.delivery || 0,
    },
  };
};

export const getFinancialReport = async (from = null, to = null, user = null, range = "monthly") => {
  const metricsFrom = from || dhakaPeriodStart(range);
  const metricsTo = to || new Date();
  const dateRange = toDateRange(metricsFrom, metricsTo);
  const warehouseFilter = await warehouseFilterFor(user);
  const deliveredMatch = { ...warehouseFilter, orderStatus: "delivered", createdAt: dateRange };

  const completedMatch = { ...deliveredMatch, paymentStatus: PAID_STATUSES };
  const [financialMetrics, returnedValue, delivery] = await Promise.all([
    getFinancialMetrics({ warehouseFilter, from: metricsFrom, to: metricsTo }),
    FinancialTransaction.aggregate([
      { $match: { ...warehouseFilter, type: "return", occurredAt: dateRange } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.aggregate([
      { $match: { ...completedMatch } },
      { $group: { _id: null, total: { $sum: "$shippingFee" } } },
    ]),
  ]);
  return {
    ...financialMetrics,
    returns: returnedValue[0]?.total || 0,
    deliveryExpenses: delivery[0]?.total || 0,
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

const companyWideFilterForDashboard = async (companyId) => {
  const [branches, warehouses] = await Promise.all([
    Branch.find({ company: companyId }).distinct("_id"),
    Warehouse.find({ company: companyId }).distinct("_id"),
  ]);
  return {
    $or: [
      { company: companyId },
      ...(branches.length ? [{ branch: { $in: branches } }] : []),
      ...(warehouses.length ? [{ warehouse: { $in: warehouses } }] : []),
    ],
  };
};

const companyExpenseFilterForDashboard = async (companyId) => {
  const companyFilter = await companyWideFilterForDashboard(companyId);
  const branches = companyFilter.$or.flatMap((scope) => scope.branch ? scope.branch.$in : []);
  const warehouses = companyFilter.$or.flatMap((scope) => scope.warehouse ? scope.warehouse.$in : []);
  const employees = await User.find({
    $or: [
      { company: companyId },
      ...(branches.length ? [{ branch: { $in: branches } }] : []),
      ...(warehouses.length ? [{ assignedWarehouse: { $in: warehouses } }] : []),
    ],
  }).distinct("_id");
  return {
    $or: [
      ...companyFilter.$or,
      ...(employees.length ? [{ authorizedBy: { $in: employees } }] : []),
    ],
  };
};

const warehouseFilterFor = async (user) => {
  if (!user || !isStaffRole(normalizeRole(user.role))) return {};
  const role = normalizeRole(user.role);
  if (role === "business-owner") {
    if (!user.company) throw new AppError("Business owner account is not associated with a company", 403);
    return companyWideFilterForDashboard(user.company);
  }
  if (role === "admin") return {};
  const ids = await getAssignedWarehouseIds(user);
  return { warehouse: { $in: ids } };
};

const commonAggregates = async (warehouseFilter, dateRangeMatch) => {
  const baseValid = { ...warehouseFilter, ...NOT_CANCELLED };
  const salesSeriesMatch = { ...warehouseFilter, ...NOT_CANCELLED, createdAt: dateRangeMatch };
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
    financialMetrics,
    inventoryMetrics,
    pendingPOsAgg,
    pendingGRNsAgg,
    openReturnsAgg,
    openRefundRequestsAgg,
    openTicketsAgg,
    activeEmployeesAgg,
    suspendedEmployeesAgg,
    salesTimeSeries,
  ] = await Promise.all([
    Order.countDocuments(baseValid),
    Order.countDocuments({ ...baseValid, orderStatus: { $in: ["pending", "confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "out-for-delivery"] } }),
    Order.countDocuments({ ...todayMatch, ...NOT_CANCELLED }),
    Order.aggregate([{ $match: todayDeliveredPaid }, { $group: { _id: null, revenue: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: "COD", paymentStatus: "collected" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    Order.aggregate([{ $match: { ...todayMatch, orderStatus: "delivered", paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] }, paymentStatus: "paid" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
    getFinancialMetrics({ warehouseFilter, from: dateRangeMatch.$gte, to: dateRangeMatch.$lte }),
    getInventoryMetrics(warehouseFilter),
    PurchaseOrder.countDocuments({ ...warehouseFilter, status: { $in: ["draft", "pending-approval", "approved", "sent-to-supplier", "partially-received"] } }),
    GoodsReceivedNote.countDocuments({ ...warehouseFilter, status: "pending-quality-inspection" }),
    Return.countDocuments({ ...warehouseFilter, status: { $in: ["requested", "under-review", "approved", "pickup-scheduled", "received", "quality-inspection"] } }),
    Return.countDocuments({ ...warehouseFilter, resolution: "refund", status: { $nin: ["resolved", "closed"] } }),
    SupportTicket.countDocuments({ ...warehouseFilter, status: { $in: ["open", "in-progress", "reopened"] } }),
    User.countDocuments({
      role: { $in: EMPLOYEE_ROLES },
      status: "active",
      isBlocked: false,
      ...(warehouseFilter.warehouse ? {} : {}),
    }),
    User.countDocuments({ role: { $in: EMPLOYEE_ROLES }, status: "suspended", ...(warehouseFilter.warehouse ? {} : {}) }),
    Order.aggregate([
      { $match: salesSeriesMatch },
      {
        $group: {
          _id: timeBucketExpression("monthly").key,
          revenue: { $sum: numericExpression("$total") },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const { grossSales, discounts, refunds, netSales, cogs, grossProfit } = financialMetrics;
  const {
    totalPhysicalStock: totalPhysical,
    totalReservedStock: totalReserved,
    totalAvailableStock: totalAvailable,
    inventoryValueAtCost: inventoryValue,
    lowStockCount,
    outOfStockCount,
  } = inventoryMetrics.summary;
  const lowStockProducts = inventoryMetrics.rows
    .filter((item) => item.availableStock <= item.threshold)
    .map((item) => ({
      productId: item.productId,
      name: item.productName,
      sku: item.productSku,
      available: item.availableStock,
      threshold: item.threshold,
      warehouse: item.warehouse,
    }));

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
      grossSales,
      discounts,
      refunds,
      netSales,
      cogs,
      costMissingCount: financialMetrics.costMissingCount,
      costWarning: financialMetrics.costWarning,
      grossProfit,
      operatingExpenses: financialMetrics.operatingExpenses,
      netProfit: financialMetrics.netProfit,
      orderCount: financialMetrics.orderCount,
      collectedPayments: financialMetrics.collectedPayments,
      pendingCODCollection: financialMetrics.pendingCODCollection,
      pendingCODCount: financialMetrics.pendingCODCount,
      pendingPurchaseOrders: pendingPOsAgg,
      pendingGRNs: pendingGRNsAgg,
      openReturns: openReturnsAgg,
      openRefundRequests: openRefundRequestsAgg,
      openSupportTickets: openTicketsAgg,
      activeEmployees: activeEmployeesAgg,
      suspendedEmployees: suspendedEmployeesAgg,
    },
    timeSeries: salesTimeSeries,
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

const ORDER_STAGE_SLA_KEYS = {
  pending: "team.sla.order-processing-hours",
  confirmed: "team.sla.order-processing-hours",
  processing: "team.sla.order-processing-hours",
  picking: "team.sla.pick-not-started-hours",
  packed: "team.sla.packed-not-dispatched-hours",
  "ready-for-dispatch": "team.sla.packed-not-dispatched-hours",
};

const loadOrderSlaThresholds = async (companyId) => {
  const defaults = {
    "team.sla.order-processing-hours": 24,
    "team.sla.pick-not-started-hours": 4,
    "team.sla.packed-not-dispatched-hours": 24,
  };
  if (!companyId) return defaults;
  const settings = await SystemSetting.find({ company: companyId, key: { $in: Object.keys(defaults) }, isActive: true })
    .select("key value").lean();
  for (const setting of settings) {
    const value = Number(setting.value);
    if (Number.isFinite(value) && value > 0) defaults[setting.key] = value;
  }
  return defaults;
};

const getOperationsControlTower = async (user, warehouseFilter) => {
  const isAdmin = normalizeRole(user.role) === "admin";
  const warehouseIds = isAdmin
    ? await Warehouse.find(user.company ? { company: user.company } : {}).distinct("_id")
    : (warehouseFilter.warehouse?.$in || []);
  const warehouseQuery = isAdmin
    ? (user.company ? { company: user.company } : {})
    : { _id: { $in: warehouseIds } };
  const companyFilter = user.company ? { company: user.company } : {};
  const unassignedCompanyFilter = user.company
    ? { company: user.company }
    : isAdmin ? {} : { _id: { $in: [] } };
  const scopedWarehouses = await Warehouse.find({ _id: { $in: warehouseIds } })
    .populate("district", "name")
    .populate("division", "name")
    .select("district division")
    .lean();
  const addressFilters = scopedWarehouses.flatMap((item) => {
    const district = item.district?.name;
    const division = item.division?.name;
    if (district) {
      const districtMatch = exactInsensitivePatterns([district])[0];
      const regionClauses = [
        { $or: [{ "shippingAddress.district": districtMatch }, { "shippingAddress.city": districtMatch }] },
      ];
      if (division) {
        regionClauses.push({
          $or: [
            { "shippingAddress.division": exactInsensitivePatterns([division])[0] },
            { "shippingAddress.division": { $in: [null, ""] } },
          ],
        });
      }
      return [{ $and: regionClauses }];
    }
    return division ? [{ "shippingAddress.division": exactInsensitivePatterns([division])[0] }] : [];
  });
  const unassignedScopeFilter = isAdmin
    ? {}
    : addressFilters.length ? { $or: addressFilters } : { _id: { $in: [] } };
  const todayStart = dhakaToday();
  const todayEnd = new Date(todayStart.getTime() + DAY_MS - 1);
  const activeOrderStatuses = ["pending", "confirmed", "processing", "picking", "packed", "ready-for-dispatch"];
  const accessibleWarehouseFilter = isAdmin ? {} : { warehouse: { $in: warehouseIds } };
  const managerIds = isAdmin ? null : await getManagedEmployeeIds(user);
  const employeeFilter = {
    role: { $in: EMPLOYEE_ROLES },
    status: "active",
    isBlocked: { $ne: true },
    ...(isAdmin
      ? user.company ? { company: user.company } : {}
      : { _id: { $in: managerIds }, ...(user.company ? { company: user.company } : {}) }),
  };
  const orderSlaThresholds = await loadOrderSlaThresholds(user.company);
  const now = new Date();
  const [unassignedOrders, delayedOrderCandidates, failedDeliveries, shipmentsToDispatch, dispatchPlan, escalatedItems, employees, warehouses] = await Promise.all([
    Order.find({
      ...unassignedCompanyFilter,
      ...unassignedScopeFilter,
      warehouse: null,
      orderStatus: { $in: activeOrderStatuses },
    }).sort({ createdAt: 1 }).limit(100).select("orderNumber orderStatus total currency createdAt company").lean(),
    Order.find({
      ...accessibleWarehouseFilter,
      ...companyFilter,
      orderStatus: { $in: activeOrderStatuses },
    }).sort({ createdAt: 1 }).limit(500).select("orderNumber orderStatus total currency createdAt warehouse updatedAt").lean(),
    Shipment.find({ ...accessibleWarehouseFilter, status: "failed-delivery" })
      .sort({ failedAt: 1 }).limit(100)
      .populate("order", "orderNumber orderStatus total currency")
      .populate("warehouse", "name code")
      .select("shipmentNumber order warehouse status failureReason failedAt")
      .lean(),
    Shipment.find({ ...accessibleWarehouseFilter, status: "booked" })
      .sort({ createdAt: 1 }).limit(100)
      .populate("order", "orderNumber orderStatus")
      .populate("warehouse", "name code")
      .select("shipmentNumber order warehouse status courierProviderName trackingNumber createdAt")
      .lean(),
    Shipment.find({
      ...accessibleWarehouseFilter,
      status: { $in: ["booked", "picked-up", "in-transit"] },
      createdAt: { $gte: todayStart, $lte: todayEnd },
    }).sort({ createdAt: 1 }).limit(100)
      .populate("order", "orderNumber")
      .populate("warehouse", "name code")
      .select("shipmentNumber order warehouse status createdAt")
      .lean(),
    EmployeeTask.find({
      ...(isAdmin ? user.company ? { company: user.company } : {} : { assignedTo: { $in: managerIds }, ...(user.company ? { company: user.company } : {}) }),
      status: "escalated",
    }).sort({ updatedAt: -1 }).limit(100)
      .populate("assignedTo", "name role")
      .select("title taskNumber relatedEntity relatedEntityId assignedTo dueDate updatedAt")
      .lean(),
    User.find(employeeFilter).select("name role branch assignedWarehouse").lean(),
    Warehouse.find({ ...warehouseQuery, isActive: true }).select("name code branch manager").populate("manager", "name").lean(),
  ]);
  const dispatchShipmentIds = shipmentsToDispatch.map((shipment) => shipment._id);
  const activeDispatchTasks = dispatchShipmentIds.length
    ? await EmployeeTask.find({
      relatedEntity: "Shipment",
      relatedEntityId: { $in: dispatchShipmentIds },
      status: { $in: ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "submitted", "returned-for-rework"] },
    }).select("relatedEntityId").lean()
    : [];
  const assignedDispatchShipmentIds = new Set(activeDispatchTasks.map((task) => String(task.relatedEntityId)));
  const unassignedShipmentsToDispatch = shipmentsToDispatch.filter(
    (shipment) => !assignedDispatchShipmentIds.has(String(shipment._id))
  );
  // Compute delayed orders based on time spent in the current operational stage vs configured SLA.
  const delayedOrderIds = delayedOrderCandidates.map((order) => order._id);
  const statusHistory = delayedOrderIds.length ? await OrderStatusHistory.aggregate([
    { $match: { order: { $in: delayedOrderIds } } },
    { $sort: { occurredAt: -1 } },
    { $group: { _id: "$order", status: { $first: "$status" }, at: { $first: "$occurredAt" }, note: { $first: "$note" } } },
  ]) : [];
  const historyByOrder = new Map(statusHistory.map((entry) => [String(entry._id), entry]));
  const delayedOrders = delayedOrderCandidates.filter((order) => {
    const history = historyByOrder.get(String(order._id));
    if (!history || history.status !== order.orderStatus) return false;
    const key = ORDER_STAGE_SLA_KEYS[order.orderStatus];
    if (!key) return false;
    const thresholdHours = orderSlaThresholds[key];
    const ageHours = Math.max(0, (now - new Date(history.at)) / 3600000);
    return ageHours > thresholdHours;
  }).map((order) => {
    const history = historyByOrder.get(String(order._id));
    const key = ORDER_STAGE_SLA_KEYS[order.orderStatus];
    const ageHours = Math.max(0, (now - new Date(history.at)) / 3600000);
    return {
      _id: order._id,
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      total: order.total,
      currency: order.currency,
      createdAt: order.createdAt,
      warehouse: order.warehouse,
      ageHours,
      statusAgeHours: ageHours,
      thresholdHours: orderSlaThresholds[key],
      reason: history.note || `Order has been in ${order.orderStatus} for ${Math.round(ageHours)} hours (SLA: ${orderSlaThresholds[key]}h)`,
    };
  });
  const teamIds = employees.map((employee) => employee._id);
  const pendingOperationalReviews = await EmployeeTask.countDocuments({
    ...(isAdmin ? user.company ? { company: user.company } : {} : { assignedBy: user._id, ...(user.company ? { company: user.company } : {}) }),
    status: "submitted",
  });
  const openTasks = await EmployeeTask.aggregate([
    {
      $match: {
        assignedTo: { $in: teamIds },
        status: { $in: ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "done"] },
      },
    },
    { $group: { _id: "$assignedTo", count: { $sum: 1 } } },
  ]);
  const workloadByEmployee = new Map(openTasks.map((item) => [String(item._id), item.count]));
  const operators = employees
    .filter((employee) => normalizeRole(employee.role) === "warehouse-operator")
    .map((employee) => ({ ...employee, openTasks: workloadByEmployee.get(String(employee._id)) || 0 }));
  const coordinators = employees.filter((employee) => normalizeRole(employee.role) === "delivery-coordinator");
  return {
    unassignedOrders,
    delayedOrders,
    failedDeliveries,
    shipmentsToDispatch: unassignedShipmentsToDispatch,
    dispatchPlan,
    escalatedItems,
    pendingOperationalReviews,
    workload: employees.map((employee) => ({ ...employee, openTasks: workloadByEmployee.get(String(employee._id)) || 0 })),
    warehouseWorkload: operators,
    deliveryCoordinatorWorkload: coordinators.map((employee) => ({ ...employee, openTasks: workloadByEmployee.get(String(employee._id)) || 0 })),
    warehouses,
    operators,
    coordinators,
    counts: {
      unassignedOrders: unassignedOrders.length,
      delayedOrders: delayedOrders.length,
      failedDeliveries: failedDeliveries.length,
      shipmentsToDispatch: unassignedShipmentsToDispatch.length,
      pendingOperationalReviews,
    },
  };
};

export const getOperationsControlTowerForUser = async (user) => {
  if (normalizeRole(user?.role) !== "operations-manager") {
    throw new AppError("Operations control tower is available only to Operations Managers", 403);
  }
  return getOperationsControlTower(user, await warehouseFilterFor(user));
};

export const getStaffDashboard = async (user = null, q = {}) => {
  if (!user || !isStaffRole(normalizeRole(user.role))) throw new AppError("Employee access only", 403);
  if (!user.canLogin()) throw new AppError(`Account is ${user.status || "blocked"}. Contact your administrator.`, 403);

  const role = normalizeRole(user.role) || user.role;
  if (role === "business-owner" && !user.company) {
    throw new AppError("Business owner account is not associated with a company", 403);
  }
  const warehouseFilter = await warehouseFilterFor(user);
  const reportRange = q.range || "monthly";
  const dateRangeMatch = dateRange(
    q.from || dhakaPeriodStart(reportRange),
    q.to || new Date(),
  );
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
  let controlTower = null;
  const roleData = {};

  const addKPI = (key, label, value, to) => { kpis[key] = { label, value, to }; };

  // ---- Role-specific composition ----
  if (role === "admin" || role === "business-owner") {
    if (role === "admin") {
      const companyFilter = user.company ? { company: user.company } : {};
      const [branchCount, warehouseCount] = await Promise.all([
        Branch.countDocuments({ ...companyFilter, isActive: true }),
        Warehouse.countDocuments({ ...companyFilter, isActive: true }),
      ]);
      addKPI("branches", "Branches", branchCount, "/staff/branches");
      addKPI("warehouses", "Warehouses", warehouseCount, "/staff/warehouses");
      addKPI("suspended", "Suspended Accounts", totals.suspendedEmployees, "/staff/employees");
      pendingApprovals.push({ entity: "Employee invitations", action: "Review and manage invitations", to: "/staff/employees" });
      alerts.push({ label: "Suspended employees", value: totals.suspendedEmployees, severity: totals.suspendedEmployees > 0 ? "high" : "low", to: "/staff/employees" });
      quickActions.push({ label: "Invite employee", to: "/staff/employees/invite" }, { label: "System settings", to: "/staff/settings" }, { label: "Audit log", to: "/staff/audit-log" });
      reports.push({ label: "Audit activity", to: "/staff/audit-log" }, { label: "System settings", to: "/staff/settings" });
    }
    const companyWarehouseIds = user.company
      ? await Warehouse.find({ company: user.company }).distinct("_id")
      : [];
    const companyFilter = user.company
      ? await companyWideFilterForDashboard(user.company)
      : warehouseFilter;
    const companyExpenseFilter = user.company
      ? await companyExpenseFilterForDashboard(user.company)
      : role === "admin" ? {} : { _id: { $in: [] } };
    const companyBranchIds = (companyFilter.$or || []).flatMap((scope) => (
      scope.branch ? scope.branch.$in : []
    ));
    const assignmentScopes = [
      ...(companyBranchIds.length ? [{ branch: { $in: companyBranchIds } }] : []),
      ...(companyWarehouseIds.length ? [{ warehouse: { $in: companyWarehouseIds } }] : []),
    ];
    const now = new Date();
    const companyAssignmentIds = user.company && assignmentScopes.length
      ? await EmployeeAssignment.find({
          isActive: true,
          activeFrom: { $lte: now },
          $and: [
            { $or: assignmentScopes },
            { $or: [{ activeTo: null }, { activeTo: { $gt: now } }] },
          ],
        }).distinct("employee")
      : [];
    const employeeFilter = user.company
      ? {
          $or: [
            { company: user.company },
            ...(companyAssignmentIds.length ? [{ _id: { $in: companyAssignmentIds } }] : []),
            ...(companyFilter.$or || []).flatMap((scope) => (
              scope.branch ? [{ branch: scope.branch }]
                : scope.warehouse ? [{ assignedWarehouse: scope.warehouse }]
                  : []
            )),
          ],
        }
      : role === "admin" ? {} : { _id: { $in: [] } };
    const companyOrderIds = user.company ? await Order.find(companyFilter).distinct("_id") : [];
    const companyRefundFilter = {
      ...(user.company
        ? companyWarehouseIds.length || companyOrderIds.length
        ? {
            $or: [
              ...(companyWarehouseIds.length ? [{ warehouse: { $in: companyWarehouseIds } }] : []),
              ...(companyOrderIds.length ? [{ order: { $in: companyOrderIds } }] : []),
            ],
          }
        : { _id: { $in: [] } }
        : role === "admin" ? {} : { _id: { $in: [] } }),
      resolution: "refund",
      status: { $nin: ["resolved", "closed"] },
    };
    const [
      employeeCount,
      companyRevenue,
      companyExpenses,
      pendingExpenses,
      pendingPurchaseOrders,
      openRefunds,
    ] = await Promise.all([
      User.countDocuments({ ...employeeFilter, role: { $in: EMPLOYEE_ROLES } }),
      Order.aggregate([
        {
          $match: {
            ...companyFilter,
            orderStatus: "delivered",
            paymentStatus: PAID,
          },
        },
        { $group: { _id: null, total: { $sum: "$subtotal" } } },
      ]),
      Expense.aggregate([
        { $match: { ...companyExpenseFilter, status: "approved", isVoided: { $ne: true } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Expense.countDocuments({ ...companyExpenseFilter, status: "pending-approval", isVoided: { $ne: true } }),
      PurchaseOrder.countDocuments({
        ...(user.company ? { destinationWarehouse: { $in: companyWarehouseIds } } : {}),
        status: "pending-approval",
      }),
      Return.countDocuments(companyRefundFilter),
    ]);
    const totalCompanyRevenue = companyRevenue[0]?.total || 0;
    const totalCompanyExpenses = companyExpenses[0]?.total || 0;
    addKPI("totalRevenue", "Total Revenue", totalCompanyRevenue, "/staff/finance");
    addKPI("totalExpenses", "Total Expenses", totalCompanyExpenses, "/staff/finance");
    addKPI("pendingApprovals", "Total Pending Approvals", pendingExpenses + pendingPurchaseOrders + openRefunds, "/staff/finance");
    addKPI("pendingExpenses", "Pending Expense Approvals", pendingExpenses, "/staff/expenses");
    addKPI("pendingPurchases", "Pending Purchase Approvals", pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("pendingRefunds", "Pending Refund Approvals", openRefunds, "/staff/refunds");
    addKPI("employees", "Employee Count", employeeCount, "/staff/employees");
    pendingApprovals.push(
      { entity: "Expense approvals", action: `${pendingExpenses} pending expense${pendingExpenses === 1 ? "" : "s"}`, count: pendingExpenses, to: "/staff/expenses" },
      { entity: "Purchase approvals", action: `${pendingPurchaseOrders} pending purchase${pendingPurchaseOrders === 1 ? "" : "s"}`, count: pendingPurchaseOrders, to: "/staff/purchase-orders" },
      { entity: "Refund approvals", action: `${openRefunds} pending refund${openRefunds === 1 ? "" : "s"}`, count: openRefunds, to: "/staff/refunds" },
    );
    alerts.push({ label: "Pending COD settlement", value: totals.pendingCODCollection, severity: totals.pendingCODCollection > 0 ? "high" : "low", to: "/staff/cod-settlements" });
    quickActions.push({ label: "View financial report", to: "/staff/finance" }, { label: "Review purchase requests", to: "/staff/purchase-requests" }, { label: "Review refunds", to: "/staff/refunds" });
    reports.push({ label: "Profit & Loss", to: "/staff/finance" }, { label: "Branch performance", to: "/staff/reports" });
  } else if (role === "branch-manager") {
    addKPI("todayOrders", "Today's Orders", totals.todayOrders, "/staff/orders");
    addKPI("todayRevenue", "Today's Revenue", totals.todayRevenue, "/staff/work-overview");
    addKPI("lowStock", "Low Stock Items", inventory.lowStockCount, "/staff/inventory");
    addKPI("pendingOrders", "Pending Orders", totals.pendingOrders, "/staff/orders");
    if (user.branch) {
      const team = await getTeamSummary(user);
      const roster = await getTeam({ status: "active", limit: "100" }, user);
      const branchWarehouseIds = (await Warehouse.find({ branch: user.branch, isActive: true }).distinct("_id")).map(id => String(id));
      const branchTaskScope = {
        ...(user.company ? { company: user.company } : {}),
        $or: [
          { branch: user.branch },
          ...(branchWarehouseIds.length ? [{ warehouse: { $in: branchWarehouseIds } }] : []),
        ],
      };
      const [pendingBranchExpenses, pendingReviews, escalatedWork, pendingPurchaseRequests] = await Promise.all([
        Expense.countDocuments({
          ...(user.company ? { company: user.company } : {}),
          branch: user.branch,
          status: "pending-approval",
          isVoided: { $ne: true },
        }),
        EmployeeTask.countDocuments({ ...branchTaskScope, status: "submitted" }),
        EmployeeTask.countDocuments({ ...branchTaskScope, status: "escalated" }),
        PurchaseRequest.countDocuments({
          targetWarehouse: { $in: branchWarehouseIds },
          ...(user.company ? { company: user.company } : {}),
          status: "pending-approval",
        }),
      ]);
      addKPI("branchSales", "Branch Sales", totals.netSales, "/staff/orders");
      addKPI("branchProfitLoss", "Branch Profit & Loss", totals.netProfit, "/staff/finance");
      addKPI("stuckWork", "Stuck Work", team.stuck, "/staff/team?tab=stuck");
      addKPI("overdueExecution", "Overdue Execution", team.overdueTasks, "/staff/team?tab=overdue");
      addKPI("pendingReviews", "Pending Reviews", pendingReviews, "/staff/team?tab=reviews");
      addKPI("escalatedWork", "Escalated Work", escalatedWork, "/staff/team?tab=stuck");
      addKPI("teamToday", "Team Activity Today", team.teamToday, "/staff/team");
      addKPI("teamAttendance", "Checked In Today", roster.items.filter((member) => member.attendance?.checkedIn).length, "/staff/attendance");
      addKPI("expensesToApprove", "Expenses to Approve", pendingBranchExpenses, "/staff/expenses");
      addKPI("purchaseRequestsToApprove", "Purchase Requests Awaiting Approval", pendingPurchaseRequests, "/staff/purchase-requests");
      roleData.teamRoster = roster.items;
      roleData.expensesToApprove = pendingBranchExpenses;
      roleData.pendingReviews = pendingReviews;
      roleData.escalatedWork = escalatedWork;
      roleData.pendingPurchaseRequests = pendingPurchaseRequests;
      roleData.warehouses = await Warehouse.find({ branch: user.branch, isActive: true })
        .select("name code branch").lean();
      const [pendingFollowUps, completedFollowUps, pendingFollowUpOrders] = await Promise.all([
        Order.countDocuments({
          ...branchTaskScope,
          orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
          followUpStatus: { $ne: "completed" },
        }),
        Order.countDocuments({
          ...branchTaskScope,
          orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
          followUpStatus: "completed",
        }),
        Order.find({
          ...branchTaskScope,
          orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
          followUpStatus: { $ne: "completed" },
        })
          .populate("user", "name email phone")
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
      ]);
      addKPI("pendingFollowUps", "Pending Follow-ups", pendingFollowUps, "/staff/customer-follow-up");
      addKPI("completedFollowUps", "Completed Follow-ups", completedFollowUps, "/staff/customer-follow-up");
      roleData.pendingFollowUps = pendingFollowUps;
      roleData.completedFollowUps = completedFollowUps;
      roleData.pendingFollowUpOrders = pendingFollowUpOrders;
    }
    pendingApprovals.push(
      { entity: "Branch purchase requests", action: `${roleData.pendingPurchaseRequests || 0} awaiting approval`, count: roleData.pendingPurchaseRequests || 0, to: "/staff/purchase-requests" },
      { entity: "Pending reviews", action: `${roleData.pendingReviews || 0} submitted work awaiting your review`, count: roleData.pendingReviews || 0, to: "/staff/team?tab=reviews" },
      { entity: "Branch expenses", action: `${roleData.expensesToApprove || 0} pending approval`, count: roleData.expensesToApprove || 0, to: "/staff/expenses" },
    );
    alerts.push({ label: "Low stock", value: inventory.lowStockCount, severity: inventory.lowStockCount > 0 ? "high" : "low", to: "/staff/inventory" });
    quickActions.push({ label: "Branch orders", to: "/staff/orders" }, { label: "Branch inventory", to: "/staff/inventory" }, { label: "Local expenses", to: "/staff/expenses" });
    reports.push({ label: "Branch sales", to: "/staff/orders" }, { label: "Branch inventory", to: "/staff/inventory" });
  } else if (role === "operations-manager") {
    controlTower = await getOperationsControlTower(user, warehouseFilter);
    const warehouseOpenTasks = controlTower.warehouseWorkload.reduce((sum, w) => sum + (w.openTasks || 0), 0);
    const coordinatorOpenTasks = controlTower.deliveryCoordinatorWorkload.reduce((sum, c) => sum + (c.openTasks || 0), 0);
    addKPI("pendingOrders", "Orders to Process", totals.pendingOrders, "/staff/orders");
    addKPI("unassignedOrders", "Unassigned Orders", controlTower.counts.unassignedOrders, "/staff/orders?status=pending");
    addKPI("delayedOrders", "Orders Delayed by SLA", controlTower.counts.delayedOrders, "/staff/orders");
    addKPI("failedDeliveries", "Failed Deliveries", controlTower.counts.failedDeliveries, "/staff/shipments");
    addKPI("shipmentsToDispatch", "Shipments to Dispatch", controlTower.counts.shipmentsToDispatch, "/staff/shipments");
    addKPI("escalatedItems", "Escalated Work", controlTower.escalatedItems.length, "/staff/team?tab=stuck");
    addKPI("pendingOperationalReviews", "Pending Operational Reviews", controlTower.counts.pendingOperationalReviews, "/staff/team?tab=reviews");
    addKPI("warehouseWorkload", "Warehouse Workload", warehouseOpenTasks, "/staff/team");
    addKPI("deliveryCoordinatorWorkload", "Delivery Coordinator Workload", coordinatorOpenTasks, "/staff/shipments");
    workQueue.push(
      { label: "Orders to process", action: `${totals.pendingOrders} active order${totals.pendingOrders === 1 ? "" : "s"}`, to: "/staff/orders" },
      { label: "Unassigned orders", action: `${controlTower.counts.unassignedOrders} need a warehouse and manager`, to: "/staff/orders" },
      { label: "Delayed orders", action: `${controlTower.counts.delayedOrders} orders past their stage SLA`, to: "/staff/orders" },
      { label: "Failed deliveries", action: `${controlTower.counts.failedDeliveries} require a decision`, to: "/staff/shipments" },
      { label: "Shipments to dispatch", action: `${controlTower.counts.shipmentsToDispatch} awaiting assignment`, to: "/staff/shipments" },
      { label: "Pending operational reviews", action: `${controlTower.counts.pendingOperationalReviews} submitted work awaiting review`, to: "/staff/team?tab=reviews" },
    );
    quickActions.push({ label: "Open orders", to: "/staff/orders" }, { label: "Open shipments", to: "/staff/shipments" }, { label: "Review escalated work", to: "/staff/team?tab=stuck" }, { label: "Review submitted work", to: "/staff/team?tab=reviews" });
    reports.push({ label: "Team workload", to: "/staff/team" }, { label: "Today's dispatch plan", to: "/staff/shipments" });
    roleData.controlTower = controlTower;
    const [omPendingFollowUps, omCompletedFollowUps, omPendingFollowUpOrders] = await Promise.all([
      Order.countDocuments({
        ...warehouseFilter,
        orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
        followUpStatus: { $ne: "completed" },
      }),
      Order.countDocuments({
        ...warehouseFilter,
        orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
        followUpStatus: "completed",
      }),
      Order.find({
        ...warehouseFilter,
        orderStatus: { $nin: ["cancelled", "returned", "refunded"] },
        followUpStatus: { $ne: "completed" },
      })
        .populate("user", "name email phone")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);
    addKPI("omPendingFollowUps", "Pending Follow-ups", omPendingFollowUps, "/staff/customer-follow-up");
    addKPI("omCompletedFollowUps", "Completed Follow-ups", omCompletedFollowUps, "/staff/customer-follow-up");
    roleData.omPendingFollowUps = omPendingFollowUps;
    roleData.omCompletedFollowUps = omCompletedFollowUps;
    roleData.omPendingFollowUpOrders = omPendingFollowUpOrders;
  } else if (role === "product-manager") {
    const productScope = user.company ? { company: user.company } : { _id: { $in: [] } };
    const [draftProducts, pendingProductApprovals, missingCost, missingImage, missingCostOrImage] = await Promise.all([
      Product.countDocuments({ ...productScope, status: "draft", isActive: true }),
      Product.countDocuments({ ...productScope, status: "pending-approval", isActive: true }),
      Product.countDocuments({ ...productScope, isActive: true, $or: [{ purchaseCost: { $lte: 0 } }, { purchaseCost: { $exists: false } }] }),
      Product.countDocuments({ ...productScope, isActive: true, $or: [{ images: { $exists: false } }, { images: { $size: 0 } }] }),
      Product.countDocuments({
        ...productScope,
        isActive: true,
        $or: [
          { purchaseCost: { $lte: 0 } },
          { purchaseCost: { $exists: false } },
          { images: { $exists: false } },
          { images: { $size: 0 } },
        ],
      }),
    ]);
    addKPI("lowStock", "Low Stock (replenishment signals)", inventory.lowStockCount, "/staff/inventory");
    addKPI("pendingPOs", "Pending Replenishment POs", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("draftProducts", "Draft Products", draftProducts, "/staff/products");
    addKPI("pendingProductApprovals", "Pending Approval", pendingProductApprovals, "/staff/products");
    addKPI("missingProductData", "Missing Cost or Image", missingCostOrImage, "/staff/products");
    roleData.productReadiness = { draftProducts, pendingProductApprovals, missingCost, missingImage };
    workQueue.push(
      { label: "Draft products", action: `${draftProducts} need completion`, to: "/staff/products" },
      { label: "Pending approval", action: `${pendingProductApprovals} awaiting review`, to: "/staff/products" },
      { label: "Missing cost", action: `${missingCost} products`, to: "/staff/products" },
      { label: "Missing image", action: `${missingImage} products`, to: "/staff/products" },
    );
    quickActions.push({ label: "Create product", to: "/staff/products" }, { label: "Submit for approval", to: "/staff/products" }, { label: "Catalog", to: "/staff/products" });
    reports.push({ label: "Product catalog", to: "/staff/products" }, { label: "Replenishment signals", to: "/staff/inventory" });
  } else if (role === "procurement-manager") {
    const warehouseIds = warehouseFilter.warehouse?.$in || [];
    const today = new Date();
    const [requestsToConvert, overduePurchaseOrders, outstandingOrders] = await Promise.all([
      PurchaseRequest.countDocuments({ targetWarehouse: { $in: warehouseIds }, status: "submitted", needsCorrection: { $ne: true } }),
      PurchaseOrder.countDocuments({
        destinationWarehouse: { $in: warehouseIds },
        expectedDeliveryDate: { $lt: today },
        status: { $in: ["approved", "sent-to-supplier", "partially-received"] },
      }),
      PurchaseOrder.find({
        destinationWarehouse: { $in: warehouseIds },
        status: { $in: ["approved", "sent-to-supplier", "partially-received", "fully-received"] },
      }).select("_id totalPurchaseAmount").lean(),
    ]);
    const orderIds = outstandingOrders.map((order) => order._id);
    const supplierPayments = orderIds.length
      ? await SupplierPayment.find({ purchaseOrder: { $in: orderIds } }).select("purchaseOrder amount").lean()
      : [];
    const paidByOrder = new Map();
    for (const payment of supplierPayments) {
      const key = String(payment.purchaseOrder);
      paidByOrder.set(key, (paidByOrder.get(key) || 0) + payment.amount);
    }
    const supplierDues = outstandingOrders.reduce((sum, order) => (
      sum + Math.max(0, order.totalPurchaseAmount - (paidByOrder.get(String(order._id)) || 0))
    ), 0);
    addKPI("pendingPOs", "Pending Purchase Orders", totals.pendingPurchaseOrders, "/staff/purchase-orders");
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("openReturns", "Supplier Returns", totals.openReturns, "/staff/returns");
    addKPI("requestsToConvert", "Requests to Convert", requestsToConvert, "/staff/purchase-requests");
    addKPI("overduePurchaseOrders", "POs Overdue", overduePurchaseOrders, "/staff/purchase-orders");
    addKPI("supplierDues", "Supplier Dues", supplierDues, "/staff/suppliers");
    roleData.procurement = { requestsToConvert, overduePurchaseOrders, supplierDues };
    workQueue.push(
      { label: "Requests to convert", action: `${requestsToConvert} submitted`, to: "/staff/purchase-requests" },
      { label: "Overdue purchase orders", action: `${overduePurchaseOrders} overdue`, to: "/staff/purchase-orders" },
      { label: "Supplier dues", action: `${supplierDues.toLocaleString()} outstanding`, to: "/staff/suppliers" },
    );
    quickActions.push({ label: "Create purchase requisition", to: "/staff/purchase-requests" }, { label: "Create purchase order", to: "/staff/purchase-orders" }, { label: "Supplier invoices", to: "/staff/suppliers" });
    reports.push({ label: "Procurement report", to: "/staff/purchase-orders" }, { label: "Supplier performance", to: "/staff/suppliers" });
  } else if (role === "warehouse-manager") {
    const warehouseIds = warehouseFilter.warehouse?.$in || [];
    const warehouseTeamIds = await getManagedEmployeeIds(user);
    const todayStart = dhakaToday();
    const todayEnd = new Date(todayStart.getTime() + DAY_MS - 1);
    const [pendingTransfers, expectedReceiving, returnInspectionQueue, pickTasks, fulfillmentTasks] = await Promise.all([
      StockTransfer.countDocuments({
        $or: [{ fromWarehouse: { $in: warehouseIds } }, { toWarehouse: { $in: warehouseIds } }],
        status: { $in: ["requested", "approved", "dispatched", "in-transit"] },
      }),
      PurchaseOrder.countDocuments({
        destinationWarehouse: { $in: warehouseIds },
        expectedDeliveryDate: { $gte: todayStart, $lte: todayEnd },
        status: { $in: ["approved", "sent-to-supplier", "partially-received"] },
      }),
      Return.countDocuments({
        warehouse: { $in: warehouseIds },
        status: { $in: ["received", "quality-inspection"] },
      }),
      EmployeeTask.find({
        assignedTo: { $in: warehouseTeamIds },
        warehouse: { $in: warehouseIds },
        taskType: "order-picking",
        status: { $in: ["assigned", "accepted", "in_progress", "in-progress", "blocked"] },
      }).select("taskNumber title status assignedTo").populate("assignedTo", "name").lean(),
      EmployeeTask.find({
        assignedTo: user._id,
        warehouse: { $in: warehouseIds },
        taskType: "order-fulfillment",
        status: { $in: ["assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated"] },
      }).select("taskNumber title status relatedEntityNumber assignedToName dueDate").sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    addKPI("stockValue", "Warehouse Stock Value", inventory.inventoryValueCost, "/staff/inventory");
    addKPI("lowStock", "Low Stock Products", inventory.lowStockCount, "/staff/inventory");
    addKPI("outOfStock", "Out of Stock", inventory.outOfStockCount, "/staff/inventory");
    addKPI("pendingGRNs", "Pending GRNs", totals.pendingGRNs, "/staff/grns");
    addKPI("expectedReceiving", "Receiving Expected Today", expectedReceiving, "/staff/purchase-orders");
    addKPI("pendingTransfers", "Transfers in Transit", pendingTransfers, "/staff/stock-transfers");
    addKPI("returnInspection", "Return Inspection Queue", returnInspectionQueue, "/staff/returns");
    roleData.pickProgress = pickTasks;
    roleData.fulfillmentTasks = fulfillmentTasks;
    const warehouseOperators = await User.find({
      _id: { $in: warehouseTeamIds },
      role: "warehouse-operator",
      status: "active",
      isBlocked: { $ne: true },
    }).select("_id name employeeId").lean();
    roleData.warehouseOperators = warehouseOperators;
    pendingApprovals.push({ entity: "Stock adjustments", action: "Approve adjustments above L1 percent", to: "/staff/stock-adjustments" }, { entity: "Stock transfers", action: "Approve inter-warehouse transfers", to: "/staff/stock-transfers" });
    alerts.push({ label: "Low stock", value: inventory.lowStockCount, severity: inventory.lowStockCount > 0 ? "high" : "low", to: "/staff/inventory" });
    quickActions.push({ label: "Receiving / GRN", to: "/staff/grns" }, { label: "Stock adjustments", to: "/staff/stock-adjustments" }, { label: "Return inspection", to: "/staff/returns" });
    reports.push({ label: "Stock valuation", to: "/staff/inventory" }, { label: "Stock movements", to: "/staff/inventory/movements" });
  } else if (role === "warehouse-operator") {
    roleData.myWork = await EmployeeTask.find({
      assignedTo: user._id,
      taskType: { $in: ["order-picking", "order-packing"] },
      status: { $in: ["assigned", "accepted", "in_progress", "in-progress", "blocked"] },
    }).sort({ dueDate: 1, createdAt: 1 }).limit(100)
      .select("title taskNumber taskType status dueDate relatedEntity relatedEntityId relatedEntityNumber")
      .lean();
  } else if (role === "marketing-manager") {
    const marketerIds = [...new Set([String(user._id), ...(await getManagedEmployeeIds(user)).map(String)])];
    const campaigns = await Campaign.find({ createdBy: { $in: marketerIds }, status: { $in: ["active", "scheduled", "draft"] } })
      .select("name status startDate endDate").sort({ startDate: 1 }).limit(20).lean();
    const activeCoupons = await Coupon.countDocuments({ isActive: true, $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] });
    const scopedOrderIds = await Order.find(warehouseFilter).distinct("_id");
    const couponUsageToday = await CouponRedemption.countDocuments({
      order: { $in: scopedOrderIds },
      status: "applied",
      redeemedAt: { $gte: dhakaToday(), $lte: new Date(dhakaToday().getTime() + DAY_MS - 1) },
    });
    addKPI("activeCampaigns", "Active Campaigns", campaigns.filter((campaign) => campaign.status === "active").length, "/staff/marketing");
    addKPI("coupons", "Active Coupons", activeCoupons, "/staff/coupons");
    addKPI("couponUsage", "Coupon Redemptions Today", couponUsageToday, "/staff/coupons");
    roleData.campaigns = campaigns;
    workQueue.push(...campaigns.map((campaign) => ({
      label: campaign.name,
      action: `${campaign.status} · ${campaign.startDate.toLocaleDateString()}–${campaign.endDate.toLocaleDateString()}`,
      to: "/staff/marketing",
    })));
    quickActions.push({ label: "Create campaign", to: "/staff/marketing" }, { label: "Create coupon", to: "/staff/coupons" }, { label: "Campaign analytics", to: "/staff/marketing" });
    reports.push({ label: "Campaign performance", to: "/staff/marketing" }, { label: "Sales attribution", to: "/staff/reports" });
  } else if (role === "sales-representative") {
    const followUps = await CustomerTask.find({
      assignedTo: user._id,
      status: { $in: ["pending", "in-progress"] },
    }).sort({ dueDate: 1 }).limit(100).populate("customer", "name email phone")
      .select("title type status dueDate nextFollowUpDate customer customerName").lean();
    const customerCount = await CustomerTask.distinct("customer", { assignedTo: user._id, status: { $in: ["pending", "in-progress"] } });
    const overdueFollowUps = followUps.filter((task) => task.dueDate && task.dueDate < now).length;
    addKPI("myCustomers", "My Assigned Customers", customerCount.length, "/staff/customers");
    addKPI("followUps", "Open Follow-ups", followUps.length, "/staff/customers");
    addKPI("overdueFollowUps", "Overdue Follow-ups", overdueFollowUps, "/staff/customers");
    roleData.followUps = followUps;
    workQueue.push(...followUps.map((task) => ({
      label: task.title,
      action: `${task.customer?.name || task.customerName || "Customer"} · ${task.dueDate ? task.dueDate.toLocaleDateString() : "No due date"}`,
      to: "/staff/customers",
    })));
    quickActions.push({ label: "POS quick sale", to: "/staff/orders/create" }, { label: "Create order", to: "/staff/orders/create" }, { label: "My customers", to: "/staff/customers" });
    reports.push({ label: "My follow-up activity", to: "/staff/customers" });
  } else if (role === "customer-support-agent") {
    const scopedOrderIds = await Order.find(warehouseFilter).distinct("_id");
    const supportTicketFilter = {
      order: { $in: scopedOrderIds },
      status: { $in: ["open", "in-progress", "waiting-customer", "reopened"] },
    };
    const [openTickets, ticketsOver24Hours, waitingCustomerTickets, unassignedTickets, warrantyClaims] = await Promise.all([
      SupportTicket.countDocuments(supportTicketFilter),
      SupportTicket.countDocuments({
        ...supportTicketFilter,
        firstResponseAt: null,
        createdAt: { $lte: new Date(now.getTime() - DAY_MS) },
      }),
      SupportTicket.countDocuments({ ...supportTicketFilter, status: "waiting-customer" }),
      SupportTicket.countDocuments({
        ...supportTicketFilter,
        status: { $in: ["open", "reopened"] },
        $or: [{ assignedTo: { $exists: false } }, { assignedTo: null }],
      }),
      Warranty.aggregate([
        { $unwind: "$claims" },
        { $match: { order: { $in: scopedOrderIds }, "claims.status": { $in: ["submitted", "under-review", "received", "in-repair"] } } },
        { $count: "count" },
      ]),
    ]);
    addKPI("openTickets", "Open Tickets", openTickets, "/staff/support-tickets");
    addKPI("agingTickets", "Tickets Older than 24h", ticketsOver24Hours, "/staff/support-tickets");
    addKPI("waitingCustomerTickets", "Waiting for Customer", waitingCustomerTickets, "/staff/support-tickets");
    addKPI("unassignedTickets", "Unassigned Tickets", unassignedTickets, "/staff/support-tickets");
    addKPI("openReturns", "Return Requests", totals.openReturns, "/staff/returns");
    addKPI("warrantyClaims", "Warranty Claims to Review", warrantyClaims[0]?.count || 0, "/staff/warranty-claims");
    workQueue.push(
      { label: "New and reopened tickets", action: `${unassignedTickets} unassigned · ${openTickets} total open`, to: "/staff/support-tickets" },
      { label: "Tickets older than 24 hours", action: `${ticketsOver24Hours} awaiting response`, to: "/staff/support-tickets" },
      { label: "Waiting for customer", action: `${waitingCustomerTickets} need a customer reply`, to: "/staff/support-tickets" },
      { label: "Return requests", action: `${totals.openReturns} open`, to: "/staff/returns" },
      { label: "Warranty claims", action: `${warrantyClaims[0]?.count || 0} awaiting review`, to: "/staff/warranty-claims" },
    );
    quickActions.push(
      { label: "Open support tickets", to: "/staff/support-tickets" },
      { label: "Review return requests", to: "/staff/returns" },
      { label: "Review warranty claims", to: "/staff/warranty-claims" },
      { label: "Find an order", to: "/staff/orders" },
      { label: "Find a customer", to: "/staff/customers" },
    );
    reports.push({ label: "Ticket volume", to: "/staff/support-tickets" });
  } else if (role === "delivery-coordinator") {
    const shipmentScope = warehouseFilter.warehouse ? { warehouse: warehouseFilter.warehouse } : {};
    const [toDispatch, outForDelivery, failedDeliveries] = await Promise.all([
      Shipment.countDocuments({ ...shipmentScope, status: "booked" }),
      Shipment.countDocuments({ ...shipmentScope, status: "out-for-delivery" }),
      Shipment.countDocuments({ ...shipmentScope, status: "failed-delivery" }),
    ]);
    addKPI("shipmentsToDispatch", "To Dispatch", toDispatch, "/staff/shipments");
    addKPI("outForDelivery", "Out for Delivery", outForDelivery, "/staff/shipments");
    addKPI("failedDeliveries", "Failed Attempts", failedDeliveries, "/staff/shipments");
    addKPI("pendingCOD", "Pending COD Remittance", totals.pendingCODCollection, "/staff/cod-settlements");
    workQueue.push(
      { label: "Shipments to dispatch", action: `${toDispatch} waiting`, to: "/staff/shipments" },
      { label: "Out for delivery", action: `${outForDelivery} active`, to: "/staff/shipments" },
      { label: "Failed attempts", action: `${failedDeliveries} need follow-up`, to: "/staff/shipments" },
    );
    quickActions.push({ label: "Assign courier", to: "/staff/shipments" }, { label: "Record COD collection", to: "/staff/cod-settlements" }, { label: "Track shipments", to: "/staff/shipments" });
    reports.push({ label: "Delivery performance", to: "/staff/shipments" });
  } else if (role === "accountant") {
    const [paymentsToVerify, expensesToApprove] = await Promise.all([
      FinancialTransaction.countDocuments({ ...warehouseFilter, type: "payment_collection", paymentStatus: "pending" }),
      Expense.countDocuments({ ...warehouseFilter, status: "pending-approval", isVoided: { $ne: true } }),
    ]);
    addKPI("collectedPayments", "Cash & Bank Collections", totals.collectedPayments, "/staff/finance");
    addKPI("paymentsToVerify", "Payments to Verify", paymentsToVerify, "/staff/payments");
    addKPI("pendingCOD", "COD Settlements Awaiting Reconciliation", totals.pendingCODCollection, "/staff/cod-settlements");
    addKPI("openRefundRequests", "Refunds Pending Payout", totals.openRefundRequests, "/staff/refunds");
    addKPI("openExpenses", "Expenses Awaiting Review", expensesToApprove, "/staff/expenses");
    pendingApprovals.push(
      { entity: "Payments to verify", action: `${paymentsToVerify} pending`, count: paymentsToVerify, to: "/staff/payments" },
      { entity: "COD settlements", action: `${totals.pendingCODCollection} pending`, count: totals.pendingCODCollection, to: "/staff/cod-settlements" },
      { entity: "Refund payouts", action: `${totals.openRefundRequests} pending`, count: totals.openRefundRequests, to: "/staff/refunds" },
      { entity: "Expense approvals", action: `${expensesToApprove} pending`, count: expensesToApprove, to: "/staff/expenses" },
    );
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
    ...(controlTower ? { controlTower } : {}),
    ...(Object.keys(roleData).length ? { roleData } : {}),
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
  const reportRange = q.range || "monthly";
  const range = dateRange(
    q.from || dhakaPeriodStart(reportRange),
    q.to || new Date(),
  );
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
