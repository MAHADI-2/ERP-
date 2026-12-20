import mongoose from "mongoose";
import Order from "../model/Order.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import Expense from "../model/Expense.js";
import Supplier from "../model/Supplier.js";
import SupplierPayment from "../model/SupplierPayment.js";
import Shipment from "../model/Shipment.js";
import Product from "../model/Product.js";
import Inventory from "../model/Inventory.js";
import StockMovement from "../model/StockMovement.js";
import User from "../model/User.js";
import TaxConfiguration from "../model/TaxConfiguration.js";
import {
  toStartOfDay,
  toEndOfDay,
  dhakaToday,
  dhakaPeriodStart,
  timeBucketExpression,
  numericExpression,
  DAY_MS,
  DHAKA_OFFSET_MS,
} from "../utils/dateHelpers.js";
import { employeeRegionFilter, assertRegionalScope, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import {
  getFinancialMetrics,
  getInventoryMetrics,
  orderItemCostMetricsExpression,
  orderItemsCostMetricsExpression,
} from "../AnalyticsService&controller/metricsService.js";

const PAID_STATUSES = { $in: ["paid", "collected"] };
const REVENUE_ORDER_STATUS = "delivered";

/**
 * Accounting assumptions and calculations:
 *
 * 1. Gross Sales = sum of order subtotals for delivered orders with paid/collected status.
 * 2. Discounts and refunds are subtracted to derive net sales; refunds use ledger event dates.
 * 3. Net Sales = Gross Sales - Discounts - Refunds.
 * 4. COGS = sum of (item purchaseCost * item qty) for delivered, paid/collected orders.
 *    Uses historical purchase cost snapshots from order items so future
 *    product price changes don't alter historical profit reports.
 *    Profit is unavailable when any included item has a missing/non-positive cost snapshot.
 * 5. Gross Profit = Net Sales - COGS.
 * 6. Operating Expenses = sum of expense amounts (non-voided) in the period.
 * 7. Net Profit = Gross Profit - Operating Expenses.
 * 8. Cash Collected = sum of verified payment_collection transactions.
 * 9. Pending COD = sum of delivered COD orders where payment not yet collected.
 * 10. Outstanding balances are calculated from source documents, not from
 *     ledger balances that could be silently edited.
 *
 * All figures are derived from immutable source documents. FinancialTransaction
 * ledger entries are append-only (idempotencyKey prevents duplicates).
 */

const toDateRange = (from, to) => {
  const range = {};
  if (from) range.$gte = toStartOfDay(from);
  if (to) range.$lte = toEndOfDay(to);
  return Object.keys(range).length ? range : {};
};

const warehousePerformancePipeline = (paidMatch) => [
  { $match: paidMatch },
  {
    $addFields: {
      orderCostMetrics: orderItemsCostMetricsExpression(),
    },
  },
  {
    $addFields: {
      orderCogs: "$orderCostMetrics.cogs",
      orderCostMissingCount: "$orderCostMetrics.costMissingCount",
    },
  },
  {
    $group: {
      _id: "$warehouse",
      revenue: {
        $sum: {
          $subtract: [numericExpression("$subtotal"), numericExpression("$discount")],
        },
      },
      orders: { $sum: 1 },
      cogs: { $sum: "$orderCogs" },
      costMissingCount: { $sum: "$orderCostMissingCount" },
    },
  },
  {
    $lookup: {
      from: "warehouses",
      localField: "_id",
      foreignField: "_id",
      as: "warehouse",
    },
  },
  { $unwind: "$warehouse" },
  {
    $project: {
      warehouseId: "$_id",
      warehouseName: "$warehouse.name",
      warehouseCode: "$warehouse.code",
      revenue: 1,
      orders: 1,
      cogs: 1,
      costMissingCount: 1,
    },
  },
];

const refundMatch = (dateRange, warehouseFilter) => ({
  ...warehouseFilter,
  type: "refund",
  ...(Object.keys(dateRange).length ? { occurredAt: dateRange } : {}),
});

const orderItemRevenueExpression = {
  $sum: {
    $map: {
      input: { $ifNull: ["$items", []] },
      as: "line",
      in: {
        $multiply: [
          numericExpression("$$line.price"),
          numericExpression("$$line.qty"),
        ],
      },
    },
  },
};

const getWarehouseRefunds = (dateRange, warehouseFilter) => FinancialTransaction.aggregate([
  { $match: refundMatch(dateRange, warehouseFilter) },
  {
    $lookup: {
      from: Order.collection.name,
      localField: "order",
      foreignField: "_id",
      as: "refundOrder",
    },
  },
  { $unwind: { path: "$refundOrder", preserveNullAndEmptyArrays: true } },
  { $addFields: { refundWarehouse: { $ifNull: ["$warehouse", "$refundOrder.warehouse"] } } },
  {
    $group: {
      _id: "$refundWarehouse",
      refunds: { $sum: numericExpression("$amount") },
    },
  },
  {
    $lookup: {
      from: "warehouses",
      localField: "_id",
      foreignField: "_id",
      as: "warehouse",
    },
  },
  { $unwind: { path: "$warehouse", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      _id: 1,
      refunds: 1,
      warehouseName: "$warehouse.name",
      warehouseCode: "$warehouse.code",
    },
  },
]);

const getProductRefunds = (dateRange, warehouseFilter) => FinancialTransaction.aggregate([
  { $match: refundMatch(dateRange, warehouseFilter) },
  {
    $lookup: {
      from: Order.collection.name,
      localField: "order",
      foreignField: "_id",
      as: "refundOrder",
    },
  },
  { $unwind: { path: "$refundOrder", preserveNullAndEmptyArrays: true } },
  {
    $addFields: {
      orderItemRevenue: {
        $sum: {
          $map: {
            input: { $ifNull: ["$refundOrder.items", []] },
            as: "line",
            in: {
              $multiply: [
                numericExpression("$$line.price"),
                numericExpression("$$line.qty"),
              ],
            },
          },
        },
      },
    },
  },
  { $unwind: { path: "$refundOrder.items", preserveNullAndEmptyArrays: true } },
  {
    $addFields: {
      refundShare: {
        $cond: [
          { $gt: ["$orderItemRevenue", 0] },
          {
            $multiply: [
              numericExpression("$amount"),
              {
                $divide: [
                  {
                    $multiply: [
                      numericExpression("$refundOrder.items.price"),
                      numericExpression("$refundOrder.items.qty"),
                    ],
                  },
                  "$orderItemRevenue",
                ],
              },
            ],
          },
          { $cond: [{ $eq: ["$refundOrder.items", null] }, numericExpression("$amount"), 0] },
        ],
      },
    },
  },
  {
    $group: {
      _id: "$refundOrder.items.product",
      name: { $first: "$refundOrder.items.name" },
      sku: { $first: "$refundOrder.items.sku" },
      refunds: { $sum: "$refundShare" },
    },
  },
]);

const applyWarehouseRefunds = (salesRows, refundRows) => {
  const rows = new Map(salesRows.map((row) => [String(row.warehouseId), row]));
  for (const refund of refundRows) {
    const key = String(refund._id || "");
    const row = rows.get(key);
    if (row) {
      row.revenue -= refund.refunds;
    } else {
      rows.set(key, {
        warehouseId: refund._id,
        warehouseName: refund.warehouseName || "Unassigned warehouse",
        warehouseCode: refund.warehouseCode,
        revenue: -refund.refunds,
        orders: 0,
        cogs: 0,
        costMissingCount: 0,
      });
    }
  }
  return [...rows.values()].map((row) => ({
    ...row,
    grossProfit: row.costMissingCount > 0 ? null : row.revenue - row.cogs,
    margin: row.costMissingCount > 0 || row.revenue <= 0
      ? null
      : ((row.revenue - row.cogs) / row.revenue) * 100,
  })).sort((a, b) => b.revenue - a.revenue);
};

const applyProductRefunds = (salesRows, refundRows) => {
  const rows = new Map(salesRows.map((row) => [String(row._id), row]));
  for (const refund of refundRows) {
    const key = String(refund._id || "");
    const row = rows.get(key);
    if (row) {
      row.revenue -= refund.refunds;
    } else {
      rows.set(key, {
        _id: refund._id,
        name: refund.name || "Unallocated refunds",
        sku: refund.sku,
        qtySold: 0,
        revenue: -refund.refunds,
        cogs: 0,
        costMissingCount: 0,
      });
    }
  }
  return [...rows.values()]
    .map((row) => ({
      ...row,
      grossProfit: row.costMissingCount > 0 ? null : row.revenue - row.cogs,
      margin: row.costMissingCount > 0
        ? null
        : row.revenue > 0
          ? ((row.revenue - row.cogs) / row.revenue) * 100
          : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);
};
export const getComprehensiveFinancialReport = async (q = {}, user = null) => {
  const { from, to, range = "monthly", warehouse } = q;
  const reportFrom = from || dhakaPeriodStart(range);
  const reportTo = to || new Date();
  const dateRange = toDateRange(reportFrom, reportTo);
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);

  const deliveredMatch = { ...warehouseFilter, orderStatus: REVENUE_ORDER_STATUS };
  if (Object.keys(dateRange).length) deliveredMatch.createdAt = dateRange;
  const paidMatch = { ...deliveredMatch, paymentStatus: PAID_STATUSES };
  const financialMetrics = await getFinancialMetrics({
    warehouseFilter,
    from: reportFrom,
    to: reportTo,
  });

  // ── 9. Time-series: Daily/Weekly/Monthly ──
  // Weekly uses $isoWeek/$isoWeekYear (no %W support in $dateToString);
  // every bucket is evaluated in Asia/Dhaka.
  const bucket = timeBucketExpression(range);
  const [timeSeriesSales, timeSeriesRefunds] = await Promise.all([
    Order.aggregate([
      { $match: paidMatch },
      {
        $group: {
          _id: bucket.key,
          gross: { $sum: numericExpression("$subtotal") },
          discounts: { $sum: numericExpression("$discount") },
          net: {
            $sum: {
              $subtract: [numericExpression("$subtotal"), numericExpression("$discount")],
            },
          },
          orders: { $sum: 1 },
          cogs: { $sum: orderItemsCostMetricsExpression().cogs },
          costMissingCount: {
            $sum: orderItemsCostMetricsExpression().costMissingCount,
          },
        },
      },
    ]),
    FinancialTransaction.aggregate([
      { $match: refundMatch(dateRange, warehouseFilter) },
      {
        $group: {
          _id: timeBucketExpression(range, "$occurredAt").key,
          refunds: { $sum: numericExpression("$amount") },
        },
      },
    ]),
  ]);
  const timeSeriesByKey = new Map(
    timeSeriesSales.map((row) => [String(row._id), { ...row, refunds: 0 }])
  );
  for (const refund of timeSeriesRefunds) {
    const key = String(refund._id);
    const row = timeSeriesByKey.get(key) || {
      _id: refund._id,
      gross: 0,
      discounts: 0,
      net: 0,
      orders: 0,
      cogs: 0,
      costMissingCount: 0,
      refunds: 0,
    };
    row.refunds += refund.refunds;
    timeSeriesByKey.set(key, row);
  }
  const timeSeries = [...timeSeriesByKey.values()]
    .map((row) => ({ ...row, net: row.net - row.refunds }))
    .sort((a, b) => String(a._id).localeCompare(String(b._id)));

  // ── 10. Payment Method Breakdown ──
  const paymentMethodBreakdown = await FinancialTransaction.aggregate([
    {
      $match: {
        ...warehouseFilter,
        type: { $in: ["payment_collection", "cod_collection", "sale"] },
        paymentStatus: "verified",
        ...(Object.keys(dateRange).length ? { occurredAt: dateRange } : {}),
      },
    },
    {
      $group: {
        _id: "$paymentMethod",
        total: { $sum: "$amount" },
        count: { $sum: 1 },
      },
    },
    { $sort: { total: -1 } },
  ]);

  // ── 11. Outstanding Supplier Balances ──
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
        _id: 1,
        name: 1,
        companyName: 1,
        totalPurchased: { $sum: { $map: { input: "$pos", as: "p", in: { $cond: [{ $eq: ["$$p.status", "fully-received"] }, "$$p.totalPurchaseAmount", 0] } } } },
        totalPaid: { $sum: { $map: { input: "$payments", as: "p", in: "$$p.amount" } } },
        creditLimit: 1,
        status: 1,
      },
    },
    {
      $project: {
        _id: 1,
        name: 1,
        companyName: 1,
        totalPurchased: 1,
        totalPaid: 1,
        creditLimit: 1,
        status: 1,
        outstanding: { $subtract: ["$totalPurchased", "$totalPaid"] },
      },
    },
    { $match: { outstanding: { $gt: 0 } } },
    { $sort: { outstanding: -1 } },
  ]);

  // ── 12. Outstanding Customer Balances (COD pending) ──
  const customerBalances = await Order.aggregate([
    {
      $match: {
        ...warehouseFilter,
        paymentMethod: "COD",
        orderStatus: "delivered",
        paymentStatus: { $nin: ["paid", "collected"] },
      },
    },
    {
      $group: {
        _id: "$user",
        totalOutstanding: { $sum: "$total" },
        orderCount: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "customer",
      },
    },
    { $unwind: "$customer" },
    {
      $project: {
        customerId: "$_id",
        customerName: "$customer.name",
        customerEmail: "$customer.email",
        customerPhone: "$customer.phone",
        totalOutstanding: 1,
        orderCount: 1,
      },
    },
    { $sort: { totalOutstanding: -1 } },
  ]);

  // ── 13. Courier Outstanding (COD collected but not settled) ──
  const courierBalances = await Shipment.aggregate([
    {
      $match: {
        ...warehouseFilter,
        codAmountExpected: { $gt: 0 },
        status: { $in: ["delivered", "out-for-delivery"] },
      },
    },
    {
      $group: {
        _id: "$courierProvider",
        totalExpected: { $sum: "$codAmountExpected" },
        totalCollected: { $sum: "$codAmountCollected" },
        shipmentCount: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "courierproviders",
        localField: "_id",
        foreignField: "_id",
        as: "courier",
      },
    },
    { $unwind: "$courier" },
    {
      $project: {
        courierId: "$_id",
        courierName: "$courier.name",
        totalExpected: 1,
        totalCollected: 1,
        outstanding: { $subtract: ["$totalExpected", "$totalCollected"] },
        shipmentCount: 1,
      },
    },
    { $sort: { outstanding: -1 } },
  ]);

  // ── 14. Warehouse Performance ──
  const [warehouseSales, warehouseRefunds] = await Promise.all([
    Order.aggregate(warehousePerformancePipeline(paidMatch)),
    getWarehouseRefunds(dateRange, warehouseFilter),
  ]);
  const warehousePerformance = applyWarehouseRefunds(warehouseSales, warehouseRefunds);

  // ── 15. Top Product Performance ──
  const [productSales, productRefunds] = await Promise.all([
    Order.aggregate([
      { $match: paidMatch },
      { $addFields: { orderItemRevenue: orderItemRevenueExpression } },
      { $unwind: "$items" },
      {
        $addFields: {
          lineRevenue: {
            $cond: [
              { $gt: ["$orderItemRevenue", 0] },
              {
                $multiply: [
                  {
                    $subtract: [
                      numericExpression("$subtotal"),
                      numericExpression("$discount"),
                    ],
                  },
                  {
                    $divide: [
                      {
                        $multiply: [
                          numericExpression("$items.price"),
                          numericExpression("$items.qty"),
                        ],
                      },
                      "$orderItemRevenue",
                    ],
                  },
                ],
              },
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: "$items.product",
          name: { $first: "$items.name" },
          sku: { $first: "$items.sku" },
          qtySold: { $sum: numericExpression("$items.qty") },
          revenue: { $sum: "$lineRevenue" },
          cogs: { $sum: orderItemCostMetricsExpression("$items").cogs },
          costMissingCount: {
            $sum: { $cond: [orderItemCostMetricsExpression("$items").costMissing, 1, 0] },
          },
        },
      },
    ]),
    getProductRefunds(dateRange, warehouseFilter),
  ]);
  const topProducts = applyProductRefunds(productSales, productRefunds);

  return {
    summary: {
      ...financialMetrics,
    },
    timeSeries,
    paymentMethodBreakdown,
    supplierBalances,
    customerBalances,
    courierBalances,
    warehousePerformance,
    topProducts,
  };
};

export const getSalesReport = async (q = {}, user = null) => {
  const { from, to, range = "monthly", warehouse } = q;
  const dateRange = toDateRange(from, to);
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);

  const match = { ...warehouseFilter, orderStatus: "delivered", paymentStatus: PAID_STATUSES };
  if (Object.keys(dateRange).length) match.createdAt = dateRange;
  else {
    const start = dhakaPeriodStart(range);
    match.createdAt = { $gte: start, $lte: new Date() };
  }

  const bucket = timeBucketExpression(range);
  const [rows, totals] = await Promise.all([
    Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: bucket.key,
          gross: { $sum: numericExpression("$subtotal") },
          discounts: { $sum: numericExpression("$discount") },
          net: { $sum: { $subtract: [numericExpression("$subtotal"), numericExpression("$discount")] } },
          orders: { $sum: 1 },
          cod: { $sum: { $cond: [{ $eq: ["$paymentMethod", "COD"] }, numericExpression("$total"), 0] } },
          online: { $sum: { $cond: [{ $in: ["$paymentMethod", ["ONLINE", "SSLCOMMERZ", "EMI"]] }, numericExpression("$total"), 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: match },
      { $group: { _id: null, gross: { $sum: numericExpression("$subtotal") }, discounts: { $sum: numericExpression("$discount") }, orders: { $sum: 1 } } },
    ]),
  ]);

  return {
    rows,
    totals: totals[0] || { gross: 0, discounts: 0, orders: 0 },
  };
};

export const getOutstandingBalances = async (q = {}, user = null) => {
  const { warehouse } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);

  const [supplierBalances, customerBalances, courierBalances] = await Promise.all([
    Supplier.aggregate([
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
          totalPurchased: { $sum: { $map: { input: "$pos", as: "p", in: { $cond: [{ $eq: ["$$p.status", "fully-received"] }, "$$p.totalPurchaseAmount", 0] } } } },
          totalPaid: { $sum: { $map: { input: "$payments", as: "p", in: "$$p.amount" } } },
          creditLimit: 1,
          status: 1,
        },
      },
      {
        $project: {
          name: 1,
          companyName: 1,
          email: 1,
          phone: 1,
          totalPurchased: 1,
          totalPaid: 1,
          creditLimit: 1,
          status: 1,
          outstanding: { $subtract: ["$totalPurchased", "$totalPaid"] },
        },
      },
      { $match: { outstanding: { $gt: 0 } } },
      { $sort: { outstanding: -1 } },
    ]),
    Order.aggregate([
      {
        $match: {
          ...warehouseFilter,
          paymentMethod: "COD",
          orderStatus: "delivered",
          paymentStatus: { $nin: ["paid", "collected"] },
        },
      },
      {
        $group: {
          _id: "$user",
          totalOutstanding: { $sum: "$total" },
          orderCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "customer",
        },
      },
      { $unwind: "$customer" },
      {
        $project: {
          customerId: "$_id",
          customerName: "$customer.name",
          customerEmail: "$customer.email",
          customerPhone: "$customer.phone",
          totalOutstanding: 1,
          orderCount: 1,
        },
      },
      { $sort: { totalOutstanding: -1 } },
    ]),
    Shipment.aggregate([
      {
        $match: {
          ...warehouseFilter,
          codAmountExpected: { $gt: 0 },
          status: { $in: ["delivered", "out-for-delivery"] },
        },
      },
      {
        $group: {
          _id: "$courierProvider",
          totalExpected: { $sum: "$codAmountExpected" },
          totalCollected: { $sum: "$codAmountCollected" },
          shipmentCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: "courierproviders",
          localField: "_id",
          foreignField: "_id",
          as: "courier",
        },
      },
      { $unwind: "$courier" },
      {
        $project: {
          courierId: "$_id",
          courierName: "$courier.name",
          totalExpected: 1,
          totalCollected: 1,
          outstanding: { $subtract: ["$totalExpected", "$totalCollected"] },
          shipmentCount: 1,
        },
      },
      { $sort: { outstanding: -1 } },
    ]),
  ]);

  return {
    supplierBalances,
    customerBalances,
    courierBalances,
    totals: {
      supplierOutstanding: supplierBalances.reduce((s, b) => s + b.outstanding, 0),
      customerOutstanding: customerBalances.reduce((s, b) => s + b.totalOutstanding, 0),
      courierOutstanding: courierBalances.reduce((s, b) => s + b.outstanding, 0),
    },
  };
};

export const getWarehousePerformance = async (q = {}, user = null) => {
  const { from, to, warehouse, range = "monthly" } = q;
  const reportFrom = from || dhakaPeriodStart(range);
  const reportTo = to || new Date();
  const dateRange = toDateRange(reportFrom, reportTo);
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);

  const match = { ...warehouseFilter, orderStatus: REVENUE_ORDER_STATUS, paymentStatus: PAID_STATUSES };
  if (Object.keys(dateRange).length) match.createdAt = dateRange;

  const [sales, refunds] = await Promise.all([
    Order.aggregate(warehousePerformancePipeline(match)),
    getWarehouseRefunds(dateRange, warehouseFilter),
  ]);
  return applyWarehouseRefunds(sales, refunds);
};

const DELIVERED_PAID_STATUSES = { orderStatus: "delivered", paymentStatus: PAID_STATUSES };

/**
 * Role-based finance data scope.
 *   admin / business-owner / accountant  -> company-wide (no warehouse filter)
 *   branch-manager / others              -> own assigned warehouse(s)
 */
const buildFinanceWarehouseFilter = async (user = null, requestedWarehouse = null) => {
  if (!user || typeof user.isEmployee !== "function" || !user.isEmployee()) {
    return requestedWarehouse ? { warehouse: requestedWarehouse } : {};
  }

  const role = normalizeRole(user.role);
  if (["admin", "business-owner", "accountant"].includes(role)) {
    return requestedWarehouse ? { warehouse: requestedWarehouse } : {};
  }

  const assigned = await getAssignedWarehouseIds(user);
  if (requestedWarehouse) {
    if (!assigned.some((id) => String(id) === String(requestedWarehouse))) {
      throw new AppError("Not authorized for this warehouse", 403);
    }
    return { warehouse: requestedWarehouse };
  }
  return { warehouse: { $in: assigned } };
};

export const getInventoryValuationReport = async (q = {}, user = null) => {
  const { warehouse, product } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);
  const inventoryFilter = { ...warehouseFilter, ...(product ? { product } : {}) };
  const inventoryMetrics = await getInventoryMetrics(inventoryFilter);
  return {
    warehouseFilter: inventoryFilter,
    ...inventoryMetrics,
  };
};

export const getStockMovementReport = async (q = {}, user = null) => {
  const { from, to, warehouse, product, type, page = 1, limit = 50 } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);
  if (product) warehouseFilter.product = product;
  if (type) warehouseFilter.operation = type;
  const dateRange = toDateRange(from, to);
  if (Object.keys(dateRange).length) warehouseFilter.createdAt = dateRange;

  const lim = Math.min(parseInt(limit) || 50, 200);
  const pg = Math.max(parseInt(page) || 1, 1);
  const [items, total] = await Promise.all([
    StockMovement.find(warehouseFilter)
      .populate("product", "name sku")
      .populate("warehouse", "name code")
      .sort({ createdAt: -1 })
      .skip((pg - 1) * lim)
      .limit(lim)
      .lean(),
    StockMovement.countDocuments(warehouseFilter),
  ]);
  return { items, total, page: pg, pages: Math.ceil(total / lim), limit: lim };
};

export const getCustomerLTVReport = async (q = {}, user = null) => {
  const { from, to, warehouse, page = 1, limit = 50, minOrders = 1 } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);
  const dateRange = toDateRange(from, to);
  if (Object.keys(dateRange).length) warehouseFilter.createdAt = dateRange;

  const lim = Math.min(parseInt(limit) || 50, 200);
  const pg = Math.max(parseInt(page) || 1, 1);
  const match = { ...warehouseFilter, ...DELIVERED_PAID_STATUSES };

  const [items, total] = await Promise.all([
    Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$user",
          ltv: { $sum: numericExpression("$total") },
          orderCount: { $sum: 1 },
          firstOrder: { $min: "$createdAt" },
          lastOrder: { $max: "$createdAt" },
        },
      },
      { $match: { orderCount: { $gte: parseInt(minOrders) || 1 } } },
      { $sort: { ltv: -1 } },
      { $skip: (pg - 1) * lim },
      { $limit: lim },
      {
        $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "customer" },
      },
      { $unwind: "$customer" },
      {
        $project: {
          customerId: "$_id",
          customerName: "$customer.name",
          customerEmail: "$customer.email",
          customerPhone: "$customer.phone",
          ltv: 1,
          orderCount: 1,
          averageOrderValue: { $divide: ["$ltv", "$orderCount"] },
          firstOrder: 1,
          lastOrder: 1,
        },
      },
    ]),
    Order.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$user",
          orderCount: { $sum: 1 },
        },
      },
      { $match: { orderCount: { $gte: parseInt(minOrders) || 1 } } },
      { $count: "total" },
    ]),
  ]);
  const totalCount = total[0]?.total || 0;
  return { items, total: totalCount, page: pg, pages: Math.ceil(totalCount / lim), limit: lim };
};

export const getRefundReturnRateReport = async (q = {}, user = null) => {
  const { from, to, warehouse } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);
  const dateRange = toDateRange(from, to);
  if (Object.keys(dateRange).length) warehouseFilter.createdAt = dateRange;

  const deliveredMatch = { ...warehouseFilter, orderStatus: { $in: ["delivered", "returned"] } };
  if (Object.keys(dateRange).length) deliveredMatch.createdAt = dateRange;

  const [grossAgg, refundAgg, returnAgg] = await Promise.all([
    Order.aggregate([
      { $match: deliveredMatch },
      { $group: { _id: null, gross: { $sum: numericExpression("$subtotal") }, orders: { $sum: 1 } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...warehouseFilter, type: "refund", ...(Object.keys(dateRange).length ? { occurredAt: dateRange } : {}) } },
      { $group: { _id: null, refundAmount: { $sum: "$amount" }, refundCount: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { ...deliveredMatch, orderStatus: "returned" } },
      { $group: { _id: null, returnedOrders: { $sum: 1 } } },
    ]),
  ]);

  const grossSales = grossAgg[0]?.gross || 0;
  const deliveredOrders = grossAgg[0]?.orders || 0;
  const refundAmount = refundAgg[0]?.refundAmount || 0;
  const refundCount = refundAgg[0]?.refundCount || 0;
  const returnedOrders = returnAgg[0]?.returnedOrders || 0;

  return {
    grossSales,
    deliveredOrders,
    refundAmount,
    refundCount,
    refundRate: grossSales > 0 ? refundAmount / grossSales : 0,
    returnedOrders,
    returnRate: deliveredOrders > 0 ? returnedOrders / deliveredOrders : 0,
    netSales: grossSales - refundAmount,
  };
};

export const getTaxReport = async (q = {}, user = null) => {
  const { from, to, warehouse } = q;
  const warehouseFilter = await buildFinanceWarehouseFilter(user, warehouse);
  const dateRange = toDateRange(from, to);

  const match = { ...warehouseFilter, orderStatus: "delivered" };
  if (Object.keys(dateRange).length) match.createdAt = dateRange;

  const [taxAgg, taxConfigs] = await Promise.all([
    Order.aggregate([
      { $match: match },
      { $unwind: "$items" },
      {
        $group: {
          _id: null,
          totalTax: { $sum: numericExpression("$items.taxAmount") },
          taxableSales: {
            $sum: {
              $cond: [
                { $gt: [numericExpression("$items.taxRate"), 0] },
                {
                  $max: [
                    0,
                    {
                      $subtract: [
                        {
                          $multiply: [
                            numericExpression("$items.price"),
                            numericExpression("$items.qty"),
                          ],
                        },
                        {
                          $cond: [
                            "$items.taxInclusive",
                            numericExpression("$items.taxAmount"),
                            0,
                          ],
                        },
                      ],
                    },
                  ],
                },
                0,
              ],
            },
          },
          orderIds: { $addToSet: "$_id" },
        },
      },
      { $project: { totalTax: 1, taxableSales: 1, orderCount: { $size: "$orderIds" } } },
    ]),
    TaxConfiguration.find({ isActive: true }).lean(),
  ]);
  return {
    totalTax: taxAgg[0]?.totalTax || 0,
    taxableSales: taxAgg[0]?.taxableSales || 0,
    orderCount: taxAgg[0]?.orderCount || 0,
    effectiveTaxRate: taxAgg[0]?.taxableSales > 0 ? taxAgg[0]?.totalTax / taxAgg[0]?.taxableSales : 0,
    taxConfigurations: taxConfigs.map((c) => ({ _id: c._id, name: c.name, country: c.country, type: c.type, value: c.value })),
  };
};

export const verifyFinancialTransaction = async (id, actor, req = null) => {
  const tx = await FinancialTransaction.findById(id);
  if (!tx) throw new AppError("Financial transaction not found", 404);
  if (tx.paymentStatus !== "pending") throw new AppError(`Transaction already ${tx.paymentStatus}`, 409);

  tx.paymentStatus = "verified";
  tx.verifiedBy = actor._id;
  tx.verifiedAt = new Date();
  await tx.save();

  try {
    await auditLog({
      user: actor,
      action: "finance.transaction.verify",
      entity: "FinancialTransaction",
      entityId: tx._id,
      changes: { paymentStatus: "verified", amount: tx.amount },
      req,
    });
  } catch (e) {
    /* audit log failure is non-fatal */
  }

  return tx;
};
