import Inventory from "../model/Inventory.js";
import StockMovement from "../model/StockMovement.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";

/**
 * Stock Valuation Service
 * Supports two costing methods:
 * 1. Weighted Average Cost (WAC) - default
 * 2. FIFO (First In, First Out)
 * 
 * All valuations are derived from batch-level cost data in Inventory.batches.
 * Historical order snapshots in Order.items.purchaseCost are never modified.
 */

// Get inventory valuation for a specific product/warehouse
export const getInventoryValuation = async (productId, warehouseId, method = "weighted-average") => {
  const inventory = await Inventory.findOne({ product: productId, warehouse: warehouseId });
  if (!inventory) {
    return {
      productId,
      warehouseId,
      method,
      quantityAvailable: 0,
      totalValue: 0,
      averageCost: 0,
      batches: [],
    };
  }

  const batches = inventory.batches.filter((b) => b.quantityAvailable > 0);
  const quantityAvailable = inventory.availableStock;

  let totalValue = 0;
  let averageCost = 0;

  if (method === "fifo") {
    // FIFO: value the oldest available batches first
    const sortedBatches = [...batches].sort((a, b) => {
      const aDate = a.receiveDate || a.createdAt || new Date(0);
      const bDate = b.receiveDate || b.createdAt || new Date(0);
      return new Date(aDate).getTime() - new Date(bDate).getTime();
    });
    let remaining = quantityAvailable;
    for (const b of sortedBatches) {
      const take = Math.min(remaining, b.quantityAvailable);
      totalValue += take * b.costPrice;
      remaining -= take;
      if (remaining <= 0) break;
    }
    averageCost = quantityAvailable > 0 ? totalValue / quantityAvailable : 0;
  } else {
    // Weighted Average Cost
    const totalQty = batches.reduce((s, b) => s + b.quantityAvailable, 0);
    totalValue = batches.reduce((s, b) => s + b.quantityAvailable * b.costPrice, 0);
    averageCost = totalQty > 0 ? totalValue / totalQty : 0;
  }

  return {
    productId,
    warehouseId,
    method,
    quantityAvailable,
    totalValue: Math.round(totalValue * 100) / 100,
    averageCost: Math.round(averageCost * 100) / 100,
    batches: batches.map((b) => ({
      batchNumber: b.batchNumber,
      quantityAvailable: b.quantityAvailable,
      costPrice: b.costPrice,
      expiryDate: b.expiryDate,
      batchValue: Math.round(b.quantityAvailable * b.costPrice * 100) / 100,
    })),
  };
};

// Get valuation for all inventory in a warehouse
export const getWarehouseValuation = async (warehouseId, method = "weighted-average") => {
  const inventories = await Inventory.find({ warehouse: warehouseId }).populate("product", "name sku");
  const results = [];
  let grandTotalValue = 0;
  let grandTotalQuantity = 0;

  for (const inv of inventories) {
    const val = await getInventoryValuation(inv.product._id, warehouseId, method);
    results.push({
      product: inv.product,
      quantityAvailable: val.quantityAvailable,
      averageCost: val.averageCost,
      totalValue: val.totalValue,
    });
    grandTotalValue += val.totalValue;
    grandTotalQuantity += val.quantityAvailable;
  }

  return {
    warehouseId,
    method,
    totalValue: Math.round(grandTotalValue * 100) / 100,
    totalQuantity: grandTotalQuantity,
    products: results,
  };
};

// Get valuation across all warehouses
export const getCompanyValuation = async (method = "weighted-average") => {
  const inventories = await Inventory.find().populate("product", "name sku").populate("warehouse", "name code");
  const results = [];
  let grandTotalValue = 0;
  let grandTotalQuantity = 0;

  for (const inv of inventories) {
    const val = await getInventoryValuation(inv.product._id, inv.warehouse._id, method);
    results.push({
      product: inv.product,
      warehouse: inv.warehouse,
      quantityAvailable: val.quantityAvailable,
      averageCost: val.averageCost,
      totalValue: val.totalValue,
    });
    grandTotalValue += val.totalValue;
    grandTotalQuantity += val.quantityAvailable;
  }

  return {
    method,
    totalValue: Math.round(grandTotalValue * 100) / 100,
    totalQuantity: grandTotalQuantity,
    products: results,
  };
};

// Get low stock valuation
export const getLowStockValuation = async (warehouseId, method = "weighted-average") => {
  const inventories = await Inventory.find({
    warehouse: warehouseId,
    $expr: { $lte: [{ $subtract: ["$physicalStock", "$reservedStock", "$inTransitStock"] }, "$minStockThreshold"] },
  }).populate("product", "name sku");

  const results = [];
  let totalValue = 0;

  for (const inv of inventories) {
    const val = await getInventoryValuation(inv.product._id, warehouseId, method);
    results.push({
      product: inv.product,
      availableStock: inv.availableStock,
      minStockThreshold: inv.minStockThreshold,
      shortage: Math.max(0, inv.minStockThreshold - inv.availableStock),
      averageCost: val.averageCost,
      stockValue: val.totalValue,
    });
    totalValue += val.totalValue;
  }

  return {
    warehouseId,
    method,
    totalLowStockValue: Math.round(totalValue * 100) / 100,
    products: results,
  };
};
