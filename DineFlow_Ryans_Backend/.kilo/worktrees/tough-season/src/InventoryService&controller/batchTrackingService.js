import AppError from "../../src/utils/AppError.js";
import Inventory from "../../src/model/Inventory.js";

const scoped = (actor) => {
  const company = actor.company;
  if (!company) throw new AppError("Company scope is required", 403);
  return company;
};

export const expiryReport = async (actor, { warehouse, thresholdDays = 30 } = {}) => {
  scoped(actor);
  const threshold = Number(thresholdDays);
  if (!Number.isFinite(threshold) || threshold < 0) throw new AppError("thresholdDays must be zero or greater", 400);
  const filter = {
    ...(warehouse ? { warehouse } : {}),
  };
  const now = new Date();
  const until = new Date(now.getTime() + threshold * 86400000);
  const inventories = await Inventory.find({ ...filter, "batches.expiryDate": { $exists: true } }).populate("product", "name sku").populate("warehouse", "name company");
  const rows = [];
  for (const inventory of inventories) {
    if (warehouse == null && inventory.warehouse && String(inventory.warehouse.company) !== String(actor.company)) continue;
    for (const batch of inventory.batches || []) {
      if (!batch.expiryDate) continue;
      if (String(inventory.warehouse?.company || "") && String(inventory.warehouse.company) !== String(actor.company)) continue;
      const expiry = new Date(batch.expiryDate);
      const state = expiry < now ? "expired" : expiry <= until ? "near-expiry" : "valid";
      if (state !== "valid") rows.push({
        product: inventory.product,
        warehouse: inventory.warehouse,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantityAvailable: batch.quantityAvailable,
        state,
      });
    }
  }
  return rows;
};

export const allocateFefo = async ({ product, productVariant, warehouse, quantity, allowExpired = false }) => {
  const inventory = await Inventory.findOne({ product, productVariant: productVariant || null, warehouse });
  if (!inventory) throw new AppError("Inventory record not found", 404);
  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty < 1) throw new AppError("Quantity must be a positive integer", 400);
  const now = new Date();
  const available = [...(inventory.batches || [])]
    .filter((batch) => Number(batch.quantityAvailable || 0) > 0 && (allowExpired || !batch.expiryDate || new Date(batch.expiryDate) >= now))
    .sort((a, b) => {
      if (!a.expiryDate) return 1;
      if (!b.expiryDate) return -1;
      return new Date(a.expiryDate) - new Date(b.expiryDate);
    });
  let remaining = qty;
  const allocation = [];
  for (const batch of available) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(batch.quantityAvailable || 0));
    allocation.push({ batchNumber: batch.batchNumber, quantity: take });
    remaining -= take;
  }
  if (remaining > 0) throw new AppError(`Only batch-tracked quantities are insufficient; ${remaining} units remain`, 409);
  return allocation;
};

export const disposeBatch = async (actor, body) => {
  scoped(actor);
  if (!body.inventoryId || !body.batchNumber) throw new AppError("inventoryId and batchNumber are required", 400);
  const quantity = Number(body.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new AppError("Quantity must be a positive integer", 400);
  const inventory = await Inventory.findOne({ _id: body.inventoryId });
  if (!inventory) throw new AppError("Inventory record not found", 404);
  const batch = (inventory.batches || []).find((item) => item.batchNumber === body.batchNumber);
  if (!batch) throw new AppError("Batch not found", 404);
  if (quantity > Number(batch.quantityAvailable || 0)) throw new AppError("Disposal quantity exceeds batch availability", 409);
  batch.quantityAvailable -= quantity;
  batch.quantityDisposed = Number(batch.quantityDisposed || 0) + quantity;
  batch.status = batch.quantityAvailable === 0 ? "disposed" : batch.status;
  inventory.physicalStock = Math.max(0, Number(inventory.physicalStock || 0) - quantity);
  await inventory.save();
  return batch;
};
