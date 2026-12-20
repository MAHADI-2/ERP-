import axios from "axios";
import Inventory from "../model/Inventory.js";
import InventoryReservation from "../model/InventoryReservation.js";
import StockMovement from "../model/StockMovement.js";
import StockTransfer from "../model/StockTransfer.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Warehouse from "../model/Warehouse.js";
import Company from "../model/Company.js";
import { withTransaction } from "../utils/transaction.js";
import AppError from "../utils/AppError.js";
import SerializedItem from "../model/SerializedItem.js";
import { getInventoryMetrics } from "../AnalyticsService&controller/metricsService.js";
import { auditLog } from "../utils/auditLogger.js";
import { employeeWarehouseFilter, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { getSettingValue, getSettingRequired } from "../utils/systemSettings.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import { normalizeRole } from "../utils/employeeRoles.js";

const LOW_STOCK_DEFAULT = 5;
const LOW_STOCK_WEBHOOK_URL = "http://localhost:5678/webhook/96fa3efd-4499-42c4-b5b1-8f0e8fe71362";

// Helper to get the low stock threshold from SystemSettings (configurable)
const getLowStockThreshold = async (companyId, session = null) => {
  return await getSettingValue(companyId, "stock.lowStockThreshold", LOW_STOCK_DEFAULT, session);
};

// Helper to check if negative stock is allowed
const getAllowNegativeStock = async (companyId, session = null) => {
  return await getSettingValue(companyId, "stock.allowNegative", false, session);
};

const positiveQuantity = (value) => {
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new AppError("Quantity must be a positive whole number", 400);
  }
  return quantity;
};

const nonnegativeQuantity = (value) => {
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new AppError("Quantity must be a non-negative whole number", 400);
  }
  return quantity;
};

const ensureInventory = async (session, productId, warehouseId, productVariant = null) => {
  let inventory = await Inventory.findOne({ product: productId, productVariant: productVariant || null, warehouse: warehouseId }).session(session);
  if (!inventory) {
    const created = await Inventory.create([{
      product: productId,
      productVariant: productVariant || null,
      warehouse: warehouseId,
      physicalStock: 0,
      reservedStock: 0,
      minStockThreshold: LOW_STOCK_DEFAULT,
    }], { session });
    inventory = created[0];
  }
  return inventory;
};

const stockIdempotencyKey = (body, operation, product, warehouse) => {
  const key = String(body.idempotencyKey || "").trim();
  if (key) return key;
  if (body.referenceId) return `${operation}:${body.referenceType || "manual"}:${body.referenceId}:${product}:${warehouse}`;
  throw new AppError("idempotencyKey or a stable referenceId is required", 400);
};

const existingMovement = async (session, idempotencyKey, expected) => {
  const movement = await StockMovement.findOne({ idempotencyKey }).session(session);
  if (!movement) return null;
  if (
    String(movement.product) !== String(expected.product) ||
    String(movement.warehouse) !== String(expected.warehouse) ||
    movement.operation !== expected.operation ||
    (expected.changedQuantity !== undefined && movement.changedQuantity !== expected.changedQuantity) ||
    (expected.newQuantity !== undefined && movement.newQuantity !== expected.newQuantity)
  ) {
    throw new AppError("idempotencyKey was already used for a different stock operation", 409);
  }
  const inventory = await Inventory.findOne({ product: movement.product, warehouse: movement.warehouse }).session(session);
  if (!inventory) throw new AppError("Inventory record for the completed operation is missing", 409);
  return movementResponse(inventory, session);
};

const recordMovement = async (session, { product, warehouse, previousQuantity, changedQuantity, newQuantity, operation, referenceType, referenceId, referenceNumber, employee, reason, idempotencyKey }) => {
  const [movement] = await StockMovement.create([{
    product, warehouse, previousQuantity, changedQuantity, newQuantity, operation,
    referenceType, referenceId, referenceNumber, idempotencyKey,
    employee: employee ? employee._id : null,
    employeeName: employee ? employee.name : null,
    reason,
  }], { session });
  return movement;
};

const stockUnitCost = async (session, productId, productVariant = null) => {
  const product = await Product.findById(productId).select("purchaseCost").session(session);
  if (!product) throw new AppError("Product not found for inventory valuation", 404);
  let unitCost = Number(product.purchaseCost) || 0;
  if (productVariant) {
    const variant = await ProductVariant.findById(productVariant).select("purchaseCost").session(session);
    if (!variant) throw new AppError("Product variant not found for inventory valuation", 404);
    unitCost = Number(variant.purchaseCost) || unitCost;
  }
  if (!Number.isFinite(unitCost) || unitCost <= 0) {
    throw new AppError("A positive product purchase cost is required for inventory journal posting", 409);
  }
  return Math.round((unitCost + Number.EPSILON) * 100) / 100;
};

const postMovementJournal = async ({ session, movement, employee, quantity, description, lines }) => {
  if (!quantity) return null;
  const warehouse = await Warehouse.findById(movement.warehouse).select("company").session(session);
  if (!warehouse?.company) throw new AppError("Inventory warehouse must belong to a company for journal posting", 409);
  if (employee?.company && String(employee.company) !== String(warehouse.company)) {
    throw new AppError("Inventory warehouse belongs to a different company", 403);
  }
  const company = await Company.findById(warehouse.company).select("defaultCurrency").session(session);
  if (!company) throw new AppError("Inventory company not found for journal posting", 409);
  const unitCost = Number(movement.unitCost) || await stockUnitCost(session, movement.product, movement.productVariant);
  if (!Number.isFinite(unitCost) || unitCost <= 0) {
    throw new AppError("A positive product purchase cost is required for inventory journal posting", 409);
  }
  if (movement.unitCost !== unitCost) {
    movement.unitCost = unitCost;
    await movement.save({ session });
  }
  const amount = Math.round((unitCost * quantity + Number.EPSILON) * 100) / 100;
  const sourceEvent = `inventory-${movement.operation}`;
  return postOperationalJournal({
    company: warehouse.company,
    currency: company.defaultCurrency || "BDT",
    entryNumber: `AUTO-STOCK-${movement._id}`,
    entryDate: movement.timestamp || new Date(),
    description,
    sourceType: "StockMovement",
    sourceId: movement._id,
    sourceEvent,
    actor: employee,
    session,
    lines: lines(amount),
  });
};

const syncProductStock = async (session, productId, delta, companyId = null) => {
  if (delta === 0) return;
  const filter = { _id: productId };
  if (delta < 0) {
    // Check allowNegative config
    const allowNegative = companyId ? await getAllowNegativeStock(companyId, session) : false;
    if (!allowNegative) {
      filter.stock = { $gte: -delta };
    }
  }
  const result = await Product.updateOne(filter, { $inc: { stock: delta } }, { session });
  if (!result.modifiedCount) {
    throw new AppError("Product stock is inconsistent with inventory; reconcile stock before retrying", 409);
  }
};

// ---------- list ----------
export const listInventory = async (q = {}, user = null) => {
  const filter = {};
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.product) filter.product = q.product;
  if (q.lowStock === "true") {
    const companyId = user?.company || null;
    const threshold = await getSettingValue(companyId, "stock.lowStockThreshold", LOW_STOCK_DEFAULT);
    filter.$expr = {
      $lte: [
        {
          $subtract: [
            { $subtract: ["$physicalStock", "$reservedStock"] },
            { $ifNull: ["$inTransitStock", 0] },
          ],
        },
        threshold,
      ],
    };
  }
  const inventoryRole = normalizeRole(user?.role);
  if (user && inventoryRole === "business-owner") {
    const ids = await getAssignedWarehouseIds(user);
    if (q.warehouse && !ids.some((id) => String(id) === String(q.warehouse))) {
      throw new AppError("Not authorized for this warehouse", 403);
    }
    filter.warehouse = q.warehouse || { $in: ids };
  } else if (user && user.isEmployee() && inventoryRole !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    if (q.warehouse && !ids.some((id) => String(id) === String(q.warehouse))) {
      throw new AppError("Not authorized for this warehouse", 403);
    }
    filter.warehouse = q.warehouse ? { $in: [q.warehouse] } : { $in: ids };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 200);
  const [items, total, inventoryMetrics] = await Promise.all([
    Inventory.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("product", "name sku barcode price purchaseCost")
      .populate("warehouse", "name code address phone email"),
    Inventory.countDocuments(filter),
    getInventoryMetrics(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit), summary: inventoryMetrics.summary };
};

const movementResponse = (inventory, session) => {
  const query = Inventory.findById(inventory._id)
    .populate("product", "name sku barcode price purchaseCost")
    .populate("warehouse", "name code address phone email");
  return session ? query.session(session) : query;
};

// ---------- stock in ----------
export const stockIn = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceType, referenceId, referenceNumber } = body;
  if (body.paymentMethod && !["cash", "payable"].includes(body.paymentMethod)) {
    throw new AppError("paymentMethod must be cash or payable", 400);
  }
  const creditAccount = body.paymentMethod === "cash" ? "cash" : "accountsPayable";
  const q = positiveQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "stock-in", product, warehouse);
  return withTransaction(async (session) => {
    const replay = await existingMovement(session, idempotencyKey, { product, warehouse, operation: "stock-in", changedQuantity: q });
    if (replay) return replay;
    const inventory = await ensureInventory(session, product, warehouse);
    const previous = inventory.availableStock;
    await Inventory.updateOne({ _id: inventory._id }, { $inc: { physicalStock: q } }, { session });
    await syncProductStock(session, product, q, employee.company);
    const movement = await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: q,
      newQuantity: previous + q, operation: "stock-in", referenceType, referenceId, referenceNumber,
      employee, reason: reason || "Stock received", idempotencyKey,
    });
    await postMovementJournal({
      session, movement, employee, quantity: q,
      description: `Stock received${referenceNumber ? ` (${referenceNumber})` : ""}`,
      lines: (amount) => [
        { account: "inventory", debit: amount },
        { account: creditAccount, credit: amount },
      ],
    });
    const updated = await movementResponse(inventory, session);
    try { await auditLog({ user: employee, action: "inventory.stock-in", entity: "Inventory", entityId: inventory._id, changes: { qty: q, newAvailable: updated.availableStock }, req }); } catch { /* ignore */ }
    return updated;
  });
};

// ---------- stock out ----------
export const stockOut = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceType, referenceId, referenceNumber } = body;
  const q = positiveQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "stock-out", product, warehouse);
  const result = await withTransaction(async (session) => {
    const replay = await existingMovement(session, idempotencyKey, { product, warehouse, operation: "stock-out", changedQuantity: -q });
    if (replay) return { updated: replay, lowStockCrossed: false };
    const inventory = await Inventory.findOne({ product, warehouse }).session(session);
    if (!inventory) throw new AppError("Inventory record not found", 404);
    
    // Check allowNegative config
    const allowNegative = await getAllowNegativeStock(employee.company, session);
    if (!allowNegative && inventory.availableStock < q) {
      throw new AppError("Insufficient available stock", 409);
    }
    const previous = inventory.availableStock;
    // When negative stock is allowed, we don't need the physicalStock >= reservedStock + q condition
    const updateFilter = allowNegative 
      ? { _id: inventory._id }
      : { _id: inventory._id, reservedStock: inventory.reservedStock, physicalStock: { $gte: inventory.reservedStock + q } };
    const changed = await Inventory.updateOne(
      updateFilter,
      { $inc: { physicalStock: -q } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Inventory changed; retry the stock operation", 409);
    await syncProductStock(session, product, -q, employee.company);
    const movement = await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: -q,
      newQuantity: previous - q, operation: "stock-out", referenceType, referenceId, referenceNumber,
      employee, reason: reason || "Stock removed", idempotencyKey,
    });
    await postMovementJournal({
      session, movement, employee, quantity: q,
      description: `Stock removed${referenceNumber ? ` (${referenceNumber})` : ""}`,
      lines: (amount) => [
        { account: "costOfGoodsSold", debit: amount },
        { account: "inventory", credit: amount },
      ],
    });
    const updated = await movementResponse(inventory, session);
    try { await auditLog({ user: employee, action: "inventory.stock-out", entity: "Inventory", entityId: inventory._id, changes: { qty: q, newAvailable: updated.availableStock }, req }); } catch { /* ignore */ }
    return {
      updated,
      lowStockCrossed: inventory.physicalStock > LOW_STOCK_DEFAULT && updated.physicalStock <= LOW_STOCK_DEFAULT,
    };
  });
  if (result.lowStockCrossed) {
    try {
      await axios.post(LOW_STOCK_WEBHOOK_URL, {
        event: "low_stock",
        productName: result.updated.product.name,
        currentStock: result.updated.physicalStock,
        warehouseName: result.updated.warehouse.name,
      });
    } catch (error) {
      console.error("LOW STOCK WEBHOOK ERROR:", error.message);
    }
  }
  return result.updated;
};

// ---------- stock transfer ----------
// Creates a stock transfer REQUEST (no stock moves yet). Lifecycle:
// requested -> approved -> dispatched (stock leaves source -> in-transit) ->
// received (stock enters destination) -> completed.

/**
 * STOCK TRANSFER LIFECYCLE  (Stage B / B7)
 *
 *   requested -> approved -> dispatched (in-transit) -> received -> closed
 *                     \-> cancelled (only before dispatch)
 *
 * Every step writes a StockMovement and the transfer history. Stock never
 * goes negative: dispatch requires available stock, receive requires the
 * in-transit quantity to still be there.
 */
export const stockTransfer = async (body, employee, req = null) => {
  const { product, fromWarehouse, toWarehouse, qty } = body;
  const productVariant = body.productVariant || null;
  const q = positiveQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "stock-transfer", product, `${fromWarehouse}:${toWarehouse}`);
  if (String(fromWarehouse) === String(toWarehouse)) throw new AppError("Source and destination warehouses must differ", 400);

  return withTransaction(async (session) => {
    const existing = await StockTransfer.findOne({ idempotencyKey }).session(session);
    if (existing) return existing;

    const source = await Inventory.findOne({ product, productVariant, warehouse: fromWarehouse }).session(session);
    if (!source) throw new AppError("No inventory for this product in the source warehouse", 404);
    if (source.availableStock < q) {
      throw new AppError(`Insufficient available stock in source (${source.availableStock} available)`, 409);
    }
    const unitCost = await stockUnitCost(session, product, productVariant);

    const created = await StockTransfer.create([{
      transferNumber: `ST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromWarehouse,
      toWarehouse,
      items: [{
        product,
        productVariant,
        name: body.name || source?.product?.name || "",
        sku: body.sku || "",
        barcode: body.barcode || "",
        orderedQuantity: q,
        unitCost,
      }],
      notes: body.reason || body.notes,
      requestedBy: employee._id,
      requestedByName: employee.name,
      requestedAt: new Date(),
      status: "requested",
      idempotencyKey,
      history: [{ status: "requested", note: body.reason, by: employee._id, byName: employee.name }],
    }], { session });
    const transfer = created[0];

    try {
      await auditLog({ user: employee, action: "stock-transfer.create", entity: "StockTransfer", entityId: transfer._id, changes: { fromWarehouse, toWarehouse, qty: q, status: "requested" }, req });
    } catch { /* ignore */ }
    return transfer;
  });
};

const pushTransferHistory = (transfer, status, employee, note) => {
  transfer.history.push({ status, note, by: employee?._id, byName: employee?.name, at: new Date() });
};

// Approve a stock transfer (requested -> approved)
export const approveStockTransfer = async (transferId, approver, req = null) => {
  return withTransaction(async (session) => {
    const transfer = await StockTransfer.findById(transferId).session(session);
    if (!transfer) throw new AppError("Stock transfer not found", 404);
    if (transfer.status !== "requested") throw new AppError(`Cannot approve: transfer is ${transfer.status}`, 409);

    transfer.status = "approved";
    transfer.approvedBy = approver._id;
    transfer.approvedByName = approver.name;
    transfer.approvedAt = new Date();
    pushTransferHistory(transfer, "approved", approver, "Transfer approved");
    await transfer.save({ session });

    try {
      await auditLog({ user: approver, action: "stock-transfer.approve", entity: "StockTransfer", entityId: transfer._id, changes: { status: "approved" }, req });
    } catch { /* ignore */ }
    return transfer;
  });
};

// Dispatch a stock transfer (approved -> dispatched, stock moves source -> in-transit)
export const dispatchStockTransfer = async (transferId, dispatcher, req = null) => {
  return withTransaction(async (session) => {
    const transfer = await StockTransfer.findById(transferId).session(session);
    if (!transfer) throw new AppError("Stock transfer not found", 404);
    if (transfer.status !== "approved") throw new AppError(`Cannot dispatch: transfer is ${transfer.status}`, 409);

    for (const item of transfer.items) {
      if (Array.isArray(item.serialNumbers) && item.serialNumbers.length > 0) {
        const serialized = await SerializedItem.find({
          company: dispatcher.company,
          warehouse: transfer.fromWarehouse,
          serialNumber: { $in: item.serialNumbers },
          product: item.product,
          status: { $in: ["received", "available"] },
        }).session(session);
        if (serialized.length !== item.serialNumbers.length) throw new AppError("Serialized items are missing, duplicate, or not owned by source warehouse", 409);
        await SerializedItem.updateMany(
          { _id: { $in: serialized.map((entry) => entry._id) } },
          { $set: { status: "reserved" }, $push: { history: { action: "transfer-dispatched", fromWarehouse: transfer.fromWarehouse, toWarehouse: transfer.toWarehouse, referenceType: "transfer", referenceId: transfer._id, performedBy: dispatcher._id } } },
          { session },
        );
      }
      const fromInv = await Inventory.findOne({ product: item.product, productVariant: item.productVariant || null, warehouse: transfer.fromWarehouse }).session(session);
      if (!fromInv) throw new AppError("Source inventory record is missing", 409);
      const available = fromInv.physicalStock - fromInv.reservedStock - fromInv.inTransitStock;
      if (available < item.orderedQuantity) {
        throw new AppError(`Insufficient stock in source warehouse for product ${item.product} (${available} available)`, 409);
      }
    }

    transfer.status = "dispatched";
    transfer.dispatchedBy = dispatcher._id;
    transfer.dispatchedByName = dispatcher.name;
    transfer.dispatchedAt = new Date();
    pushTransferHistory(transfer, "dispatched", dispatcher, "Dispatched to destination (in transit)");

    for (const item of transfer.items) {
      const fromInv = await Inventory.findOne({ product: item.product, productVariant: item.productVariant || null, warehouse: transfer.fromWarehouse }).session(session);
      const fromPrevious = fromInv.physicalStock;
      // Atomic: never drop below the reserved quantity.
      const changed = await Inventory.updateOne(
        {
          _id: fromInv._id,
          $expr: {
            $gte: [
              { $subtract: ["$physicalStock", "$reservedStock"] },
              item.orderedQuantity,
            ],
          },
        },
        { $inc: { physicalStock: -item.orderedQuantity, inTransitStock: item.orderedQuantity } },
        { session }
      );
      if (!changed.modifiedCount) throw new AppError("Source inventory changed; retry dispatch", 409);
      item.dispatchedQuantity = item.orderedQuantity;
      const [movement] = await StockMovement.create([{
        product: item.product,
        productVariant: item.productVariant || null,
        warehouse: transfer.fromWarehouse,
        previousQuantity: fromPrevious,
        changedQuantity: -item.orderedQuantity,
        newQuantity: fromPrevious - item.orderedQuantity,
        unitCost: item.unitCost,
        operation: "transfer-dispatch",
        referenceType: "transfer",
        referenceId: transfer._id,
        referenceNumber: transfer.transferNumber,
        idempotencyKey: `${transfer.idempotencyKey}:dispatch:${item.product}`,
        employee: dispatcher._id,
        employeeName: dispatcher.name,
        reason: `Stock transfer ${transfer.transferNumber} dispatched`,
      }], { session });
      await postMovementJournal({
        session, movement, employee: dispatcher, quantity: item.orderedQuantity,
        description: `Inventory transferred to transit for ${transfer.transferNumber}`,
        lines: (amount) => [
          { account: "inventoryInTransit", debit: amount },
          { account: "inventory", credit: amount },
        ],
      });
    }

    await transfer.save({ session });
    try {
      await auditLog({ user: dispatcher, action: "stock-transfer.dispatch", entity: "StockTransfer", entityId: transfer._id, changes: { status: "dispatched" }, req });
    } catch { /* ignore */ }
    return transfer;
  });
};



/**
 * Receive a stock transfer (dispatched -> received).
 *
 * Discrepancy model per item:
 *   qtyReceived  units that physically arrived (default: dispatched qty)
 *   damagedQty   units that arrived but are not sellable (moved to damagedStock)
 *   shortQty     dispatched - qtyReceived -> stays as a loss at the source:
 *                in-transit is cleared and a transfer-discrepancy movement is
 *                written instead of silently inventing stock.
 *
 * The destination receives (qtyReceived - damagedQty) as sellable stock and
 * damagedQty as damaged stock. Stock is never negative.
 */
export const receiveStockTransfer = async (transferId, receiver, { items, notes } = {}, req = null) => {
  return withTransaction(async (session) => {
    const transfer = await StockTransfer.findById(transferId).session(session);
    if (!transfer) throw new AppError("Stock transfer not found", 404);
    if (transfer.status !== "dispatched") throw new AppError(`Cannot receive: transfer is ${transfer.status}`, 409);

    const received = Array.isArray(items) ? items : [];
    let totalDiscrepancy = 0;
    let totalDamaged = 0;

    for (let i = 0; i < transfer.items.length; i++) {
      const item = transfer.items[i];
      const input = received[i] || {};
      const qtyReceived = nonnegativeQuantity(input.qtyReceived ?? item.dispatchedQuantity ?? item.orderedQuantity);
      const damagedQty = nonnegativeQuantity(input.damagedQty ?? input.damagedQuantity ?? 0);
      const dispatched = item.dispatchedQuantity || item.orderedQuantity;

      if (qtyReceived > dispatched) {
        throw new AppError(`Received quantity ${qtyReceived} exceeds dispatched ${dispatched} for ${item.name}`, 400);
      }
      if (damagedQty > qtyReceived) {
        throw new AppError(`Damaged quantity cannot exceed received quantity for ${item.name}`, 400);
      }

      const shortQty = dispatched - qtyReceived;
      item.receivedQuantity = qtyReceived;
      item.damagedQuantity = damagedQty;
      item.shortQuantity = shortQty;
      // Signed discrepancy stored in the model: short units are negative.
      item.discrepancyQuantity = shortQty + damagedQty;
      item.discrepancyReason = input.discrepancyReason || (shortQty ? "Short shipment" : damagedQty ? "Damaged in transit" : "");
      totalDiscrepancy += shortQty + damagedQty;
      totalDamaged += damagedQty;
    }

    for (const item of transfer.items) {
      if (Array.isArray(item.serialNumbers) && item.serialNumbers.length > 0) {
        await SerializedItem.updateMany(
          { company: receiver.company, serialNumber: { $in: item.serialNumbers }, product: item.product, status: "reserved" },
          { $set: { warehouse: transfer.toWarehouse, status: "available" }, $push: { history: { action: "transfer-received", fromWarehouse: transfer.fromWarehouse, toWarehouse: transfer.toWarehouse, referenceType: "transfer", referenceId: transfer._id, performedBy: receiver._id } } },
          { session },
        );
      }
      const source = await Inventory.findOne({
        product: item.product,
        productVariant: item.productVariant || null,
        warehouse: transfer.fromWarehouse,
      }).session(session);
      if (!source) throw new AppError("Source inventory record is missing; cannot reconcile transfer", 409);
      const dispatched = item.dispatchedQuantity || item.orderedQuantity;
      if (source.inTransitStock < dispatched) {
        throw new AppError("In-transit stock is inconsistent; manual reconciliation is required", 409);
      }

      // Clear in-transit at the source and record the loss separately.
      await Inventory.updateOne(
        { _id: source._id, inTransitStock: { $gte: dispatched } },
        { $inc: { inTransitStock: -dispatched } },
        { session }
      );

      const sourceAfter = await Inventory.findById(source._id).session(session);

      if (item.discrepancyQuantity > 0) {
        const [movement] = await StockMovement.create([{
          product: item.product,
          productVariant: item.productVariant || null,
          warehouse: transfer.fromWarehouse,
          previousQuantity: sourceAfter.physicalStock,
          changedQuantity: 0,
          newQuantity: sourceAfter.physicalStock,
          unitCost: item.unitCost,
          operation: "transfer-discrepancy",
          referenceType: "transfer",
          referenceId: transfer._id,
          referenceNumber: transfer.transferNumber,
          discrepancyQuantity: item.discrepancyQuantity,
          discrepancyReason: item.discrepancyReason,
          idempotencyKey: `${transfer.idempotencyKey}:discrepancy:${item.product}`,
          employee: receiver._id,
          employeeName: receiver.name,
          reason: `Transfer ${transfer.transferNumber} discrepancy ${item.discrepancyQuantity} (short ${item.shortQuantity || 0}, damaged ${item.damagedQuantity || 0})`,
        }], { session });
        if (item.shortQuantity > 0) {
          await postMovementJournal({
            session, movement, employee: receiver, quantity: item.shortQuantity,
            description: `Inventory shortage on transfer ${transfer.transferNumber}`,
            lines: (amount) => [
              { account: "inventoryShrinkage", debit: amount },
              { account: "inventoryInTransit", credit: amount },
            ],
          });
        }
      }

      const sellable = item.receivedQuantity - item.damagedQuantity;
      const toInv = await ensureInventory(session, item.product, transfer.toWarehouse, item.productVariant || null);
      const toPrevious = toInv.physicalStock;

      if (sellable > 0) {
        await Inventory.updateOne(
          { _id: toInv._id },
          { $inc: { physicalStock: sellable } },
          { session }
        );
        await syncProductStock(session, item.product, sellable, receiver.company);
      }
      if (item.productVariant && sellable > 0) {
        await ProductVariant.updateOne({ _id: item.productVariant }, { $inc: { stock: sellable } }, { session });
      }
      if (item.damagedQuantity > 0) {
        await Inventory.updateOne({ _id: toInv._id }, { $inc: { damagedStock: item.damagedQuantity } }, { session });
      }

      const [movement] = await StockMovement.create([{
        product: item.product,
        productVariant: item.productVariant || null,
        warehouse: transfer.toWarehouse,
        previousQuantity: toPrevious,
        changedQuantity: sellable,
        newQuantity: toPrevious + sellable,
        unitCost: item.unitCost,
        operation: "transfer-receive",
        referenceType: "transfer",
        referenceId: transfer._id,
        referenceNumber: transfer.transferNumber,
        idempotencyKey: `${transfer.idempotencyKey}:receive:${item.product}`,
        employee: receiver._id,
        employeeName: receiver.name,
        reason: `Transfer ${transfer.transferNumber}: received ${sellable} sellable, ${item.damagedQuantity} damaged, ${item.shortQuantity || 0} short`,
      }], { session });
      if (item.receivedQuantity > 0) {
        await postMovementJournal({
          session, movement, employee: receiver, quantity: item.receivedQuantity,
          description: `Inventory received from transfer ${transfer.transferNumber}`,
          lines: (amount) => {
            const sellableAmount = Math.round((amount * sellable / item.receivedQuantity + Number.EPSILON) * 100) / 100;
            return [
              { account: "inventory", debit: sellableAmount },
              { account: "inventoryShrinkage", debit: amount - sellableAmount },
              { account: "inventoryInTransit", credit: amount },
            ];
          },
        });
      }
    }

    transfer.status = "received";
    transfer.receivedBy = receiver._id;
    transfer.receivedByName = receiver.name;
    transfer.receivedAt = new Date();
    transfer.discrepancyQuantity = totalDiscrepancy;
    transfer.discrepancyReason = notes || (totalDiscrepancy ? "Discrepancy on receiving" : "");
    pushTransferHistory(
      transfer,
      "received",
      receiver,
      totalDiscrepancy ? `Received with discrepancy ${totalDiscrepancy}` : "Received in full"
    );
    await transfer.save({ session });

    try {
      await auditLog({ user: receiver, action: "stock-transfer.receive", entity: "StockTransfer", entityId: transfer._id, changes: { status: "received", discrepancy: totalDiscrepancy, damaged: totalDamaged }, req });
    } catch { /* ignore */ }
    return transfer;
  });
};

// Close a stock transfer (received -> closed)
export const completeStockTransfer = async (transferId, completer, req = null) => {
  return withTransaction(async (session) => {
    const transfer = await StockTransfer.findById(transferId).session(session);
    if (!transfer) throw new AppError("Stock transfer not found", 404);
    if (transfer.status !== "received") throw new AppError(`Cannot close: transfer is ${transfer.status}`, 409);

    transfer.status = "completed";
    transfer.completedAt = new Date();
    pushTransferHistory(transfer, "closed", completer, "Transfer closed");
    await transfer.save({ session });

    try {
      await auditLog({ user: completer, action: "stock-transfer.complete", entity: "StockTransfer", entityId: transfer._id, changes: { status: "completed" }, req });
    } catch { /* ignore */ }
    return transfer;
  });
};
// ---------- stock adjustment ----------
export const stockAdjustment = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceType, referenceId, referenceNumber } = body;
  const newQty = nonnegativeQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "stock-adjustment", product, warehouse);
  return withTransaction(async (session) => {
    const replay = await existingMovement(session, idempotencyKey, { product, warehouse, operation: "stock-adjustment", newQuantity: newQty });
    if (replay) return replay;
    const inventory = await ensureInventory(session, product, warehouse);
    const previous = inventory.availableStock;
    const delta = newQty - previous;

    // Config-based threshold checking for stock adjustments
    const companyId = employee.company;
    const l1Percent = await getSettingValue(companyId, "approval.stock.L1_PERCENT", 10, session);
    const l2Percent = await getSettingValue(companyId, "approval.stock.L2_PERCENT", 25, session);
    const adjustmentPercent = previous > 0 ? Math.abs((delta / previous) * 100) : (delta > 0 ? 100 : 0);

    // Determine required approver based on percentage
    let requiredRole = "warehouse-manager"; // default: warehouse manager can adjust up to L1_PERCENT
    if (adjustmentPercent > l2Percent) {
      requiredRole = "business-owner"; // above L2 requires business owner
    } else if (adjustmentPercent > l1Percent) {
      requiredRole = "branch-manager"; // between L1 and L2 requires branch manager
    }

    // Check if employee has the required role or higher
    const employeeRole = employee.role;
    const roleHierarchy = ["warehouse-manager", "branch-manager", "business-owner"];
    const employeeRoleIndex = roleHierarchy.indexOf(employeeRole);
    const requiredRoleIndex = roleHierarchy.indexOf(requiredRole);
    if (employeeRoleIndex < 0 || employeeRoleIndex < requiredRoleIndex) {
      throw new AppError(
        `Stock adjustment of ${adjustmentPercent.toFixed(2)}% exceeds ${employeeRole} approval limit (${l1Percent}%). Requires ${requiredRole} approval.`,
        403
      );
    }

    const changed = await Inventory.updateOne(
      { _id: inventory._id, physicalStock: inventory.physicalStock, reservedStock: inventory.reservedStock },
      { $set: { physicalStock: newQty + inventory.reservedStock } },
      { session }
    );
    if (delta && !changed.modifiedCount) throw new AppError("Inventory changed; retry the adjustment", 409);
    await syncProductStock(session, product, delta, employee.company);
    const movement = await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: delta,
      newQuantity: newQty, operation: "stock-adjustment", referenceType, referenceId, referenceNumber,
      employee, reason: reason || "Stock adjusted", idempotencyKey,
    });
    if (delta !== 0) {
      await postMovementJournal({
        session, movement, employee, quantity: Math.abs(delta),
        description: `Inventory adjusted${referenceNumber ? ` (${referenceNumber})` : ""}`,
        lines: (amount) => delta > 0
          ? [
            { account: "inventory", debit: amount },
            { account: "inventoryShrinkage", credit: amount },
          ]
          : [
            { account: "inventoryShrinkage", debit: amount },
            { account: "inventory", credit: amount },
          ],
      });
    }
    const updated = await movementResponse(inventory, session);
    try { await auditLog({ user: employee, action: "inventory.stock-adjustment", entity: "Inventory", entityId: inventory._id, changes: { previous, new: newQty, delta, adjustmentPercent, requiredRole }, req }); } catch { /* ignore */ }
    return updated;
  });
};

// ---------- reserve / release ----------
export const reserveInventory = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceId, referenceNumber } = body;
  const q = positiveQuantity(qty);
  const referenceKey = String(body.referenceKey || "").trim();
  if (!referenceKey) throw new AppError("referenceKey is required for an idempotent reservation", 400);
  const result = await withTransaction(async (session) => {
    const existing = await InventoryReservation.findOne({ referenceKey }).session(session);
    if (existing) {
      if (
        String(existing.product) !== String(product) ||
        String(existing.warehouse) !== String(warehouse) ||
        existing.quantity !== q
      ) {
        throw new AppError("referenceKey was already used for a different reservation", 409);
      }
      if (existing.status !== "reserved") throw new AppError("Reservation reference has already been completed", 409);
      const inventory = await Inventory.findOne({ product, warehouse }).session(session);
      if (!inventory) throw new AppError("Reserved inventory record is missing", 409);
      return { updated: await movementResponse(inventory, session), inventoryId: inventory._id, idempotent: true };
    }
    const inventory = await ensureInventory(session, product, warehouse);
    if (inventory.availableStock < q) throw new AppError("Insufficient available stock to reserve", 409);
    const previous = inventory.availableStock;
    const changed = await Inventory.updateOne(
      { _id: inventory._id, reservedStock: inventory.reservedStock, physicalStock: { $gte: inventory.reservedStock + q } },
      { $inc: { reservedStock: q } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Inventory changed; retry the reservation", 409);
    await syncProductStock(session, product, -q, employee.company);
    await InventoryReservation.create([{
      referenceType: "manual",
      referenceId,
      referenceKey,
      product,
      warehouse,
      quantity: q,
    }], { session });
    await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: -q,
      newQuantity: previous - q, operation: "reserve", referenceType: "manual", referenceId, referenceNumber,
      employee, reason: reason || "Stock reserved", idempotencyKey: referenceKey,
    });
    const updated = await movementResponse(inventory, session);
    return { updated, inventoryId: inventory._id, idempotent: false };
  });
  if (!result.idempotent) {
    try { await auditLog({ user: employee, action: "inventory.reserve", entity: "Inventory", entityId: result.inventoryId, changes: { qty: q, referenceKey }, req }); } catch { /* ignore */ }
  }
  return result.updated;
};

export const releaseInventory = async (body, employee, req = null) => {
  const { product, warehouse, reason, referenceNumber } = body;
  const referenceKey = String(body.referenceKey || "").trim();
  if (!referenceKey) throw new AppError("referenceKey is required to release a reservation", 400);
  const result = await withTransaction(async (session) => {
    const reservation = await InventoryReservation.findOne({ referenceKey }).session(session);
    if (!reservation) throw new AppError("Reservation not found", 404);
    if (reservation.referenceType !== "manual") throw new AppError("Order reservations must be released through the order workflow", 403);
    if (product && String(reservation.product) !== String(product)) throw new AppError("Reservation product does not match", 409);
    if (warehouse && String(reservation.warehouse) !== String(warehouse)) throw new AppError("Reservation warehouse does not match", 409);
    if (body.qty !== undefined && positiveQuantity(body.qty) !== reservation.quantity) {
      throw new AppError("Release quantity must match the reserved quantity", 409);
    }
    const inventory = await Inventory.findOne({ product: reservation.product, warehouse: reservation.warehouse }).session(session);
    if (!inventory) throw new AppError("Inventory record not found", 404);
    if (reservation.status === "released") return { updated: await movementResponse(inventory, session), reservation, noOp: true };
    if (reservation.status !== "reserved") throw new AppError("Reservation has already been consumed", 409);
    if (inventory.reservedStock < reservation.quantity) throw new AppError("Not enough reserved stock to release", 409);
    const previous = inventory.availableStock;
    const changed = await Inventory.updateOne(
      { _id: inventory._id, reservedStock: { $gte: reservation.quantity } },
      { $inc: { reservedStock: -reservation.quantity } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Reservation changed; retry the release", 409);
    await syncProductStock(session, reservation.product, reservation.quantity, employee.company);
    await InventoryReservation.updateOne(
      { _id: reservation._id, status: "reserved" },
      { $set: { status: "released", releasedAt: new Date() } },
      { session }
    );
    await recordMovement(session, {
      product: reservation.product,
      warehouse: reservation.warehouse,
      previousQuantity: previous,
      changedQuantity: reservation.quantity,
      newQuantity: previous + reservation.quantity,
      operation: "release",
      referenceType: reservation.referenceType,
      referenceId: reservation.referenceId || reservation.order,
      referenceNumber,
      employee,
      reason: reason || "Reservation released",
      idempotencyKey: `release:${referenceKey}`,
    });
    const updated = await movementResponse(inventory, session);
    return { updated, reservation, noOp: false };
  });
  if (!result.noOp) {
    try { await auditLog({ user: employee, action: "inventory.release", entity: "Inventory", entityId: result.updated._id, changes: { referenceKey }, req }); } catch { /* ignore */ }
  }
  return result.updated;
};

// ---------- damaged ----------
export const markDamaged = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceType, referenceId, referenceNumber } = body;
  const q = positiveQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "damaged", product, warehouse);
  return withTransaction(async (session) => {
    const replay = await existingMovement(session, idempotencyKey, { product, warehouse, operation: "damaged", changedQuantity: -q });
    if (replay) return replay;
    const inventory = await Inventory.findOne({ product, warehouse }).session(session);
    if (!inventory) throw new AppError("Inventory record not found", 404);
    if (inventory.availableStock < q) throw new AppError("Insufficient available stock", 409);
    const previous = inventory.availableStock;
    const changed = await Inventory.updateOne(
      { _id: inventory._id, reservedStock: inventory.reservedStock, physicalStock: { $gte: inventory.reservedStock + q } },
      { $inc: { physicalStock: -q } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Inventory changed; retry the operation", 409);
    await syncProductStock(session, product, -q, employee.company);
    const movement = await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: -q,
      newQuantity: previous - q, operation: "damaged", referenceType, referenceId, referenceNumber,
      employee, reason: reason || "Damaged stock", idempotencyKey,
    });
    await postMovementJournal({
      session, movement, employee, quantity: q,
      description: `Damaged inventory${referenceNumber ? ` (${referenceNumber})` : ""}`,
      lines: (amount) => [
        { account: "inventoryShrinkage", debit: amount },
        { account: "inventory", credit: amount },
      ],
    });
    const updated = await movementResponse(inventory, session);
    try { await auditLog({ user: employee, action: "inventory.damaged", entity: "Inventory", entityId: inventory._id, changes: { qty: q, newAvailable: updated.availableStock }, req }); } catch { /* ignore */ }
    return updated;
  });
};

// ---------- returned ----------
export const markReturned = async (body, employee, req = null) => {
  const { product, warehouse, qty, reason, referenceType, referenceId, referenceNumber } = body;
  const q = positiveQuantity(qty);
  const idempotencyKey = stockIdempotencyKey(body, "returned", product, warehouse);
  return withTransaction(async (session) => {
    const replay = await existingMovement(session, idempotencyKey, { product, warehouse, operation: "returned", changedQuantity: q });
    if (replay) return replay;
    const inventory = await ensureInventory(session, product, warehouse);
    const previous = inventory.availableStock;
    await Inventory.updateOne({ _id: inventory._id }, { $inc: { physicalStock: q } }, { session });
    await syncProductStock(session, product, q, employee.company);
    const movement = await recordMovement(session, {
      product, warehouse, previousQuantity: previous, changedQuantity: q,
      newQuantity: previous + q, operation: "returned", referenceType, referenceId, referenceNumber,
      employee, reason: reason || "Returned stock", idempotencyKey,
    });
    await postMovementJournal({
      session, movement, employee, quantity: q,
      description: `Returned inventory${referenceNumber ? ` (${referenceNumber})` : ""}`,
      lines: (amount) => [
        { account: "inventory", debit: amount },
        { account: "costOfGoodsSold", credit: amount },
      ],
    });
    const updated = await movementResponse(inventory, session);
    try { await auditLog({ user: employee, action: "inventory.returned", entity: "Inventory", entityId: inventory._id, changes: { qty: q, newAvailable: updated.availableStock }, req }); } catch { /* ignore */ }
    return updated;
  });
};

// ---------- movements ----------
export const listMovements = async (q = {}, user = null) => {
  const filter = {};
  if (q.product) filter.product = q.product;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.operation) filter.operation = q.operation;
  if (q.referenceId) filter.referenceId = q.referenceId;
  if (user && user.isEmployee() && normalizeRole(user.role) !== "admin") {
    if (normalizeRole(user.role) === "business-owner") {
      Object.assign(filter, await employeeWarehouseFilter(user));
    } else {
    const ids = await getAssignedWarehouseIds(user);
    filter.warehouse = { $in: ids, ...(q.warehouse ? { $eq: q.warehouse } : {}) };
    }
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 200);
  const [items, total] = await Promise.all([
    StockMovement.find(filter).sort({ timestamp: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("product", "name sku")
      .populate("warehouse", "name code")
      .populate("employee", "name role employeeId"),
    StockMovement.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

// ---------- low stock ----------
export const lowStockAlerts = async (q = {}, user = null) => {
  const filter = {};
  if (user && user.isEmployee() && user.role !== "admin") {
    Object.assign(filter, await employeeWarehouseFilter(user));
  }
  const companyId = user?.company || null;
  const threshold = companyId ? await getSettingValue(companyId, "stock.lowStockThreshold", LOW_STOCK_DEFAULT) : LOW_STOCK_DEFAULT;
  const items = await Inventory.find(filter)
    .populate("product", "name sku barcode price purchaseCost")
    .populate("warehouse", "name code address phone email")
    .sort({ updatedAt: -1 });
  const alerts = items.filter((inv) => inv.availableStock <= threshold).map((inv) => ({
    inventoryId: inv._id,
    product: inv.product,
    warehouse: inv.warehouse,
    physicalStock: inv.physicalStock,
    reservedStock: inv.reservedStock,
    availableStock: inv.availableStock,
    minStockThreshold: threshold,
    shortage: threshold - inv.availableStock,
  }));
  return { items: alerts, total: alerts.length };
};
