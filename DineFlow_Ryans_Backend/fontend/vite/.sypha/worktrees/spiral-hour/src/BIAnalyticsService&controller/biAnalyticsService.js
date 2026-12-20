import mongoose from "mongoose";
import Order from "../model/Order.js";
import Inventory from "../model/Inventory.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import Shipment from "../model/Shipment.js";
import User from "../model/User.js";
import Branch from "../model/Branch.js";
import Warehouse from "../model/Warehouse.js";
import { dhakaPeriodStart, numericExpression } from "../utils/dateHelpers.js";
import { employeeRegionFilter, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";

class BIAnalyticsService {
  toDateRange(from, to) {
    const range = {};
    if (from) range.$gte = new Date(from);
    if (to) range.$lte = new Date(to);
    return Object.keys(range).length ? range : {};
  }

  buildWarehouseFilter(q = {}, user = null) {
    const filter = {};
    if (q.warehouse) filter.warehouse = q.warehouse;

    if (user && typeof user.isEmployee === "function" && user.isEmployee() && user.role !== "admin") {
      const allowedWarehouses = getAssignedWarehouseIds ? getAssignedWarehouseIds(user) : [];
      if (Array.isArray(allowedWarehouses) && allowedWarehouses.length) {
        filter.warehouse = { $in: allowedWarehouses };
      }
    }

    return filter;
  }

  async getCustomerRetentionRate(q = {}, user = null) {
    const start = q.from ? new Date(q.from) : dhakaPeriodStart(q.range || "monthly");
    const end = q.to ? new Date(q.to) : new Date();
    const warehouseFilter = this.buildWarehouseFilter(q, user);

    try {
      const newCustomers = await Order.aggregate([
        {
          $match: {
            ...warehouseFilter,
            orderStatus: "delivered",
            paymentStatus: { $in: ["paid", "collected"] },
            createdAt: { $gte: start, $lte: end }
          }
        },
        { $group: { _id: "$user", firstOrder: { $min: "$createdAt" } } }
      ]);

      const customerIds = newCustomers.map((customer) => customer._id).filter(Boolean);
      const repeatCustomers = customerIds.length
        ? await Order.aggregate([
            {
              $match: {
                user: { $in: customerIds },
                ...warehouseFilter,
                orderStatus: "delivered",
                paymentStatus: { $in: ["paid", "collected"] },
                createdAt: { $gte: start, $lte: end }
              }
            },
            { $group: { _id: "$user", orderCount: { $sum: 1 } } },
            { $match: { orderCount: { $gt: 1 } } }
          ])
        : [];

      const newCustomerCount = customerIds.length;
      const repeatCustomerCount = repeatCustomers.length;
      const retentionRate = newCustomerCount > 0 ? (repeatCustomerCount / newCustomerCount) * 100 : 0;

      return {
        retentionRate: Number((Math.round(retentionRate * 100) / 100).toFixed(2)),
        newCustomers: newCustomerCount,
        repeatCustomers: repeatCustomerCount
      };
    } catch (error) {
      return { retentionRate: 0, newCustomers: 0, repeatCustomers: 0, error: error.message };
    }
  }

  async getRepeatPurchaseRate(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);
    const dateRange = this.toDateRange(q.from, q.to);

    try {
      const match = {
        ...warehouseFilter,
        orderStatus: "delivered",
        paymentStatus: { $in: ["paid", "collected"] }
      };
      if (Object.keys(dateRange).length) match.createdAt = dateRange;

      const result = await Order.aggregate([
        { $match: match },
        { $group: { _id: "$user", orderCount: { $sum: 1 } } },
        {
          $group: {
            _id: null,
            totalCustomers: { $sum: 1 },
            repeatCustomers: { $sum: { $cond: [{ $gt: ["$orderCount", 1] }, 1, 0] } }
          }
        }
      ]);

      const resultAgg = result[0] || { totalCustomers: 0, repeatCustomers: 0 };
      const repeatRate = resultAgg.totalCustomers > 0 ? (resultAgg.repeatCustomers / resultAgg.totalCustomers) * 100 : 0;

      return {
        repeatPurchaseRate: Number((Math.round(repeatRate * 100) / 100).toFixed(2)),
        totalCustomers: resultAgg.totalCustomers,
        repeatCustomers: resultAgg.repeatCustomers
      };
    } catch (error) {
      return { repeatPurchaseRate: 0, totalCustomers: 0, repeatCustomers: 0, error: error.message };
    }
  }

  async getInventoryTurnover(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);
    const dateRange = this.toDateRange(q.from, q.to);

    try {
      const orderMatch = {
        ...warehouseFilter,
        orderStatus: "delivered",
        paymentStatus: { $in: ["paid", "collected"] }
      };
      if (Object.keys(dateRange).length) orderMatch.createdAt = dateRange;

      const cogsAgg = await Order.aggregate([
        { $match: orderMatch },
        { $unwind: "$items" },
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
        }
      ]);

      // Inventory has no `availableStock`/`product.purchaseCost` fields at the
      // document root (availableStock is a virtual and product is only an id),
      // so the previous $multiply threw "only numbers are allowed in an
      // $multiply expression". Join the product and compute the value from
      // real numeric fields, coercing with $convert.
      const inventoryValueAgg = await Inventory.aggregate([
        { $match: warehouseFilter },
        {
          $lookup: {
            from: "products",
            localField: "product",
            foreignField: "_id",
            as: "productDoc",
          },
        },
        { $unwind: { path: "$productDoc", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: null,
            avgValue: {
              $avg: {
                $multiply: [
                  {
                    $max: [
                      0,
                      {
                        $subtract: [
                          numericExpression("$physicalStock"),
                          {
                            $add: [
                              numericExpression("$reservedStock"),
                              numericExpression("$inTransitStock"),
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  numericExpression("$productDoc.purchaseCost"),
                ],
              },
            },
          },
        }
      ]);

      const cogs = cogsAgg[0]?.cogs || 0;
      const avgInventoryValue = inventoryValueAgg[0]?.avgValue || 0;
      const turnover = avgInventoryValue > 0 ? cogs / avgInventoryValue : 0;

      return {
        inventoryTurnover: Number((Math.round(turnover * 100) / 100).toFixed(2)),
        cogs,
        avgInventoryValue
      };
    } catch (error) {
      return { inventoryTurnover: 0, cogs: 0, avgInventoryValue: 0, error: error.message };
    }
  }

  async getStockAging(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);

    try {
      const aging = await Inventory.aggregate([
        { $match: warehouseFilter },
        { $unwind: "$batches" },
        {
          $project: {
            product: 1,
            warehouse: 1,
            batchNumber: "$batches.batchNumber",
            quantityAvailable: "$batches.quantityAvailable",
            costPrice: "$batches.costPrice",
            receivedAt: "$batches.receivedAt",
            ageDays: {
              $divide: [{ $subtract: [new Date(), "$batches.receivedAt"] }, 1000 * 60 * 60 * 24]
            }
          }
        },
        {
          $bucket: {
            groupBy: "$ageDays",
            boundaries: [0, 30, 60, 90, 180, 365, Number.POSITIVE_INFINITY],
            default: "365+",
            output: {
              count: { $sum: 1 },
              totalQuantity: { $sum: numericExpression("$quantityAvailable") },
              totalValue: {
                $sum: {
                  $multiply: [
                    numericExpression("$quantityAvailable"),
                    numericExpression("$costPrice"),
                  ],
                },
              }
            }
          }
        }
      ]);

      return { stockAging: aging };
    } catch (error) {
      return { stockAging: [], error: error.message };
    }
  }

  async getSupplierPerformance(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);
    const dateRange = this.toDateRange(q.from, q.to);

    try {
      const supplierPerf = await PurchaseOrder.aggregate([
        {
          $match: {
            ...warehouseFilter,
            status: "fully-received",
            ...(Object.keys(dateRange).length ? { createdAt: dateRange } : {})
          }
        },
        {
          $group: {
            _id: "$supplier",
            totalOrders: { $sum: 1 },
            totalValue: { $sum: "$totalPurchaseAmount" },
            avgLeadTime: { $avg: { $divide: [{ $subtract: ["$deliveredAt", "$createdAt"] }, 1000 * 60 * 60 * 24] } },
            onTimeDeliveries: { $sum: { $cond: [{ $lte: ["$deliveredAt", "$expectedDeliveryDate"] }, 1, 0] } },
            defectCount: { $sum: { $cond: [{ $gt: ["$rejectedQuantity", 0] }, 1, 0] } }
          }
        },
        { $lookup: { from: "suppliers", localField: "_id", foreignField: "_id", as: "supplier" } },
        { $unwind: "$supplier" },
        {
          $project: {
            supplierName: "$supplier.name",
            totalOrders: 1,
            totalValue: 1,
            avgLeadTime: 1,
            onTimeRate: { $divide: ["$onTimeDeliveries", "$totalOrders"] },
            defectCount: 1
          }
        }
      ]);

      return { supplierPerformance: supplierPerf };
    } catch (error) {
      return { supplierPerformance: [], error: error.message };
    }
  }

  async getDeliveryPerformance(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);
    const dateRange = this.toDateRange(q.from, q.to);

    try {
      const deliveryPerf = await Shipment.aggregate([
        {
          $match: {
            ...warehouseFilter,
            status: { $in: ["delivered", "failed-delivery"] },
            ...(Object.keys(dateRange).length ? { createdAt: dateRange } : {})
          }
        },
        {
          $group: {
            _id: null,
            totalDeliveries: { $sum: 1 },
            onTimeDeliveries: { $sum: { $cond: [{ $lte: ["$deliveredAt", "$expectedDeliveryDate"] }, 1, 0] } },
            failedDeliveries: { $sum: { $cond: [{ $eq: ["$status", "failed-delivery"] }, 1, 0] } },
            avgDeliveryDays: { $avg: { $divide: [{ $subtract: ["$deliveredAt", "$createdAt"] }, 1000 * 60 * 60 * 24] } },
            failedReasons: { $push: { $cond: [{ $eq: ["$status", "failed-delivery"] }, "$failureReason", "$$REMOVE"] } }
          }
        }
      ]);

      const result = deliveryPerf[0] || {
        totalDeliveries: 0,
        onTimeDeliveries: 0,
        failedDeliveries: 0,
        avgDeliveryDays: 0,
        failedReasons: []
      };
      const onTimeRate = result.totalDeliveries > 0 ? (result.onTimeDeliveries / result.totalDeliveries) * 100 : 0;

      return {
        totalDeliveries: result.totalDeliveries,
        onTimeRate: Number((Math.round(onTimeRate * 100) / 100).toFixed(2)),
        avgDeliveryDays: Number((Math.round((result.avgDeliveryDays || 0) * 100) / 100).toFixed(2)),
        failedDeliveries: result.failedDeliveries,
        failedReasons: result.failedReasons
      };
    } catch (error) {
      return {
        totalDeliveries: 0,
        onTimeRate: 0,
        avgDeliveryDays: 0,
        failedDeliveries: 0,
        failedReasons: [],
        error: error.message
      };
    }
  }

  async getBranchPerformance(q = {}, user = null) {
    const warehouseFilter = this.buildWarehouseFilter(q, user);

    try {
      const branchPerf = await Order.aggregate([
        { $match: { ...warehouseFilter, orderStatus: "delivered", paymentStatus: { $in: ["paid", "collected"] } } },
        { $lookup: { from: "branches", localField: "branch", foreignField: "_id", as: "branch" } },
        { $unwind: "$branch" },
        {
          $group: {
            _id: "$branch._id",
            branchName: { $first: "$branch.name" },
            branchCode: { $first: "$branch.code" },
            totalOrders: { $sum: 1 },
            totalRevenue: { $sum: "$total" },
            avgOrderValue: { $avg: "$total" },
            totalItems: { $sum: { $sum: "$items.qty" } }
          }
        },
        { $sort: { totalRevenue: -1 } }
      ]);

      return { branchPerformance: branchPerf };
    } catch (error) {
      return { branchPerformance: [], error: error.message };
    }
  }
}

export const biAnalyticsService = new BIAnalyticsService();
