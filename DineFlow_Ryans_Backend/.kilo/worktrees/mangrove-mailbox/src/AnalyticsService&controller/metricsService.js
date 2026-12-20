import Order from "../model/Order.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import Expense from "../model/Expense.js";
import Inventory from "../model/Inventory.js";
import { LOW_STOCK_LIMIT } from "../utils/constants.js";
import {
  toStartOfDay,
  toEndOfDay,
  numericExpression,
} from "../utils/dateHelpers.js";

const PAID_STATUSES = { $in: ["paid", "collected"] };

const toDateRange = (from, to) => {
  const range = {};
  if (from) range.$gte = toStartOfDay(from);
  if (to) range.$lte = toEndOfDay(to);
  return Object.keys(range).length ? range : null;
};

export const orderItemCostMetricsExpression = (item = "$items") => {
  const cost = numericExpression(`${item}.purchaseCost`);
  const quantity = numericExpression(`${item}.qty`);
  return {
    cogs: { $multiply: [cost, quantity] },
    costMissing: { $lte: [cost, 0] },
    costEstimated: { $eq: [`${item}.costEstimated`, true] },
  };
};

export const orderItemsCostMetricsExpression = (items = "$items") => {
  const lines = { $ifNull: [items, []] };
  const itemMetrics = orderItemCostMetricsExpression("$$line");
  return {
    cogs: {
      $sum: {
        $map: {
          input: lines,
          as: "line",
          in: itemMetrics.cogs,
        },
      },
    },
    costMissingCount: {
      $size: {
        $filter: {
          input: lines,
          as: "line",
          cond: itemMetrics.costMissing,
        },
      },
    },
    costEstimatedCount: {
      $size: {
        $filter: {
          input: lines,
          as: "line",
          cond: itemMetrics.costEstimated,
        },
      },
    },
  };
};

export const getFinancialMetrics = async ({ warehouseFilter = {}, from, to } = {}) => {
  const dateRange = toDateRange(from, to);
  const orderScope = {
    ...warehouseFilter,
    ...(dateRange ? { createdAt: dateRange } : {}),
  };
  const ledgerScope = {
    ...warehouseFilter,
    ...(dateRange ? { occurredAt: dateRange } : {}),
  };
  const deliveredMatch = { ...orderScope, orderStatus: "delivered" };
  const paidMatch = { ...deliveredMatch, paymentStatus: PAID_STATUSES };

  const [
    grossSalesAgg,
    discountsAgg,
    refundsAgg,
    cogsAgg,
    expensesAgg,
    collectionsAgg,
    pendingCODAgg,
  ] = await Promise.all([
    Order.aggregate([
      { $match: paidMatch },
      { $group: { _id: null, total: { $sum: "$subtotal" }, orders: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: paidMatch },
      { $group: { _id: null, total: { $sum: "$discount" } } },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...ledgerScope, type: "refund" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.aggregate([
      { $match: paidMatch },
      { $unwind: "$items" },
      {
        $group: {
          _id: null,
          cogs: { $sum: orderItemCostMetricsExpression("$items").cogs },
          costMissingCount: {
            $sum: { $cond: [orderItemCostMetricsExpression("$items").costMissing, 1, 0] },
          },
          costEstimatedCount: {
            $sum: { $cond: [orderItemCostMetricsExpression("$items").costEstimated, 1, 0] },
          },
        },
      },
    ]),
    Expense.aggregate([
      {
        $match: {
          ...warehouseFilter,
          isVoided: { $ne: true },
          ...(dateRange ? { date: dateRange } : {}),
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    FinancialTransaction.aggregate([
      {
        $match: {
          ...ledgerScope,
          type: { $in: ["payment_collection", "cod_collection"] },
          paymentStatus: "verified",
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.aggregate([
      {
        $match: {
          ...deliveredMatch,
          paymentMethod: "COD",
          paymentStatus: { $nin: ["paid", "collected"] },
        },
      },
      { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } },
    ]),
  ]);

  const grossSales = grossSalesAgg[0]?.total || 0;
  const discounts = discountsAgg[0]?.total || 0;
  const refunds = refundsAgg[0]?.total || 0;
  const netSales = grossSales - discounts - refunds;
  const cogs = cogsAgg[0]?.cogs || 0;
  const costMissingCount = cogsAgg[0]?.costMissingCount || 0;
  const costEstimatedCount = cogsAgg[0]?.costEstimatedCount || 0;
  const grossProfit = costMissingCount ? null : netSales - cogs;
  const operatingExpenses = expensesAgg[0]?.total || 0;

  return {
    grossSales,
    discounts,
    refunds,
    netSales,
    cogs,
    costMissingCount,
    costEstimatedCount,
    costWarning: costMissingCount
      ? `Cost missing for ${costMissingCount} delivered order item(s); profit unavailable.`
      : costEstimatedCount
        ? `Estimated current cost used for ${costEstimatedCount} delivered order item(s).`
        : null,
    grossProfit,
    operatingExpenses,
    netProfit: grossProfit === null ? null : grossProfit - operatingExpenses,
    collectedPayments: collectionsAgg[0]?.total || 0,
    pendingCODCollection: pendingCODAgg[0]?.total || 0,
    pendingCODCount: pendingCODAgg[0]?.count || 0,
    orderCount: grossSalesAgg[0]?.orders || 0,
  };
};

export const getInventoryMetrics = async (warehouseFilter = {}) => {
  const items = await Inventory.find(warehouseFilter)
    .populate("product", "name sku barcode purchaseCost price minStockThreshold")
    .populate("productVariant", "price purchaseCost")
    .populate("warehouse", "name code")
    .sort({ updatedAt: -1 })
    .lean();

  let totalPhysicalStock = 0;
  let totalReservedStock = 0;
  let totalAvailableStock = 0;
  let inventoryValueAtCost = 0;
  let inventoryValueAtRetail = 0;
  let stockCostMissingCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const rows = items.map((inventory) => {
    const product = inventory.product || {};
    const physicalStock = inventory.physicalStock || 0;
    const reservedStock = inventory.reservedStock || 0;
    const inTransitStock = inventory.inTransitStock || 0;
    const availableStock = Math.max(0, physicalStock - reservedStock - inTransitStock);
    const purchaseCost = Number(inventory.productVariant?.purchaseCost ?? product.purchaseCost);
    const price = Number(inventory.productVariant?.price ?? product.price);
    const hasCost = Number.isFinite(purchaseCost) && purchaseCost > 0;
    const valueAtCost = hasCost ? availableStock * purchaseCost : 0;
    const valueAtRetail = Number.isFinite(price) ? availableStock * price : 0;
    const threshold = inventory.minStockThreshold > 0
      ? inventory.minStockThreshold
      : product.minStockThreshold ?? LOW_STOCK_LIMIT;

    totalPhysicalStock += physicalStock;
    totalReservedStock += reservedStock;
    totalAvailableStock += availableStock;
    inventoryValueAtCost += valueAtCost;
    inventoryValueAtRetail += valueAtRetail;
    if (availableStock > 0 && !hasCost) stockCostMissingCount += 1;
    if (availableStock <= 0) outOfStockCount += 1;
    if (availableStock <= threshold) lowStockCount += 1;

    return {
      inventoryId: inventory._id,
      productId: product._id,
      productVariant: inventory.productVariant?._id || null,
      productName: product.name,
      productSku: product.sku,
      barcode: product.barcode,
      warehouse: inventory.warehouse,
      physicalStock,
      reservedStock,
      inTransitStock,
      availableStock,
      purchaseCost: hasCost ? purchaseCost : null,
      price: Number.isFinite(price) ? price : 0,
      valueAtCost,
      valueAtRetail,
      costMissing: availableStock > 0 && !hasCost,
      threshold,
    };
  });

  rows.sort((a, b) => b.valueAtCost - a.valueAtCost);
  return {
    summary: {
      totalPhysicalStock,
      totalReservedStock,
      totalAvailableStock,
      inventoryValueAtCost,
      inventoryValueAtRetail,
      stockCostMissingCount,
      lowStockCount,
      outOfStockCount,
      itemCount: rows.length,
    },
    rows,
  };
};
