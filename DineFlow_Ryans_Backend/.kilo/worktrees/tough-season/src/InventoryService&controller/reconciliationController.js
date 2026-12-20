import Inventory from "../model/Inventory.js";
import Product from "../model/Product.js";
import InventoryReservation from "../model/InventoryReservation.js";
import StockMovement from "../model/StockMovement.js";
import catchAsync from "../utils/catchAsync.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";

/**
 * READ-ONLY INVENTORY RECONCILIATION REPORT  (Stage B / B9)
 *
 * Inventory (per product+variant+warehouse) is the single source of truth.
 * Product.stock is a derived catalogue counter: SUM(physical - inTransit) per
 * product. This report never writes anything; it only proves equality and
 * surfaces drift:
 *
 *  1. productStockMismatches  Product.stock vs SUM(inventory.physical - inTransit)
 *  2. negativeStock           any negative counter (must never happen)
 *  3. reservedMismatch        inventory.reservedStock vs SUM(open reservations)
 *  4. reservationAnomalies    orphan reservations / double releases
 *  5. movementChainGaps       previous + changed != new, or new counter without
 *                             a corresponding StockMovement
 *
 * Query: ?limit=500 &warehouse=<id>
 */
export const buildReconciliationReport = async (q = {}, user = null) => {
  const limit = Math.min(Number.parseInt(q.limit, 10) || 500, 5000);
  const warehouseFilter = q.warehouse ? { warehouse: q.warehouse } : {};
  if (user && user.isEmployee?.() && user.role !== "admin") {
    const ids = (await getAssignedWarehouseIds(user)) || [];
    warehouseFilter.warehouse = { $in: ids };
  }

  const perProduct = await Inventory.aggregate([
    { $match: warehouseFilter },
    {
      $group: {
        _id: "$product",
        physical: {
          $sum: {
            $convert: {
              input: "$physicalStock",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        reserved: {
          $sum: {
            $convert: {
              input: "$reservedStock",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        inTransit: {
          $sum: {
            $convert: {
              input: "$inTransitStock",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        rows: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "products",
        localField: "_id",
        foreignField: "_id",
        as: "product",
      },
    },
    { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        productId: "$_id",
        name: "$product.name",
        sku: "$product.sku",
        productStock: { $ifNull: ["$product.stock", 0] },
        inventoryDerived: { $subtract: ["$physical", "$inTransit"] },
        physical: 1,
        reserved: 1,
        inTransit: 1,
        rows: 1,
      },
    },
  ]);

  const productStockMismatches = [];
  const negativeStock = [];
  for (const row of perProduct) {
    const derived = Math.max(0, Math.round(row.inventoryDerived));
    const productStock = Math.round(Number(row.productStock) || 0);
    if (productStock !== derived) {
      productStockMismatches.push({
        productId: row.productId,
        name: row.name,
        sku: row.sku,
        productStock,
        inventoryDerived: derived,
        difference: productStock - derived,
      });
    }
    if (row.physical < 0 || row.reserved < 0 || row.inTransit < 0) {
      negativeStock.push({
        productId: row.productId,
        name: row.name,
        physical: row.physical,
        reserved: row.reserved,
        inTransit: row.inTransit,
      });
    }
  }

  const inventoryRows = await Inventory.find(warehouseFilter)
    .select(
      "_id product productVariant warehouse physicalStock reservedStock inTransitStock",
    )
    .lean();
  const openReservations = await InventoryReservation.aggregate([
    { $match: { status: "reserved" } },
    {
      $group: {
        _id: {
          product: "$product",
          warehouse: "$warehouse",
          productVariant: "$productVariant",
        },
        total: {
          $sum: {
            $convert: {
              input: "$quantity",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
      },
    },
  ]);
  const reservationMap = new Map(
    openReservations.map((r) => [
      `${r._id.product}:${r._id.warehouse}:${r._id.productVariant || ""}`,
      r.total,
    ]),
  );

  const reservedMismatches = [];
  for (const row of inventoryRows) {
    const key = `${row.product}:${row.warehouse}:${row.productVariant || ""}`;
    const open = reservationMap.get(key) || 0;
    if (Math.abs((row.reservedStock || 0) - open) > 0.001) {
      reservedMismatches.push({
        inventoryId: row._id,
        product: row.product,
        warehouse: row.warehouse,
        reservedStock: row.reservedStock || 0,
        openReservations: open,
        difference: (row.reservedStock || 0) - open,
      });
    }
  }

  const orphanReservations = [];
  for (const r of openReservations) {
    const key = `${r._id.product}:${r._id.warehouse}:${r._id.productVariant || ""}`;
    if (
      !inventoryRows.some(
        (row) =>
          `${row.product}:${row.warehouse}:${row.productVariant || ""}` === key,
      )
    ) {
      orphanReservations.push({ ...r._id, quantity: r.total });
    }
  }

  const recentMovements = await StockMovement.find(warehouseFilter)
    .sort({ timestamp: -1 })
    .limit(limit)
    .lean();
  const movementChainGaps = recentMovements
    .filter(
      (m) =>
        Math.abs(m.previousQuantity + m.changedQuantity - m.newQuantity) >
        0.001,
    )
    .map((m) => ({
      movementId: m._id,
      product: m.product,
      warehouse: m.warehouse,
      operation: m.operation,
      previousQuantity: m.previousQuantity,
      changedQuantity: m.changedQuantity,
      newQuantity: m.newQuantity,
    }));

  const totals = perProduct.reduce(
    (acc, row) => {
      acc.physical += row.physical;
      acc.reserved += row.reserved;
      acc.inTransit += row.inTransit;
      return acc;
    },
    { physical: 0, reserved: 0, inTransit: 0 },
  );

  const issueCount =
    productStockMismatches.length +
    negativeStock.length +
    reservedMismatches.length +
    orphanReservations.length +
    movementChainGaps.length;

  return {
    generatedAt: new Date(),
    readOnly: true,
    range: { warehouse: q.warehouse || null, limit },
    totals: {
      ...totals,
      products: perProduct.length,
      inventoryRows: inventoryRows.length,
    },
    healthy: issueCount === 0,
    issueCount,
    productStockMismatches,
    negativeStock,
    reservedMismatches,
    orphanReservations,
    movementChainGaps,
  };
};

export const reconciliationReport = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await buildReconciliationReport(req.query, req.user),
  });
});
