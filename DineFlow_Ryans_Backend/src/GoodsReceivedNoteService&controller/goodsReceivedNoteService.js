import mongoose from "mongoose";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import Supplier from "../model/Supplier.js";
import Warehouse from "../model/Warehouse.js";
import Company from "../model/Company.js";
import Inventory from "../model/Inventory.js";
import StockMovement from "../model/StockMovement.js";
import Product from "../model/Product.js";
import { withTransaction } from "../utils/transaction.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess, getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import SerializedItem from "../model/SerializedItem.js";

const grnSeq = async () => {
  const count = await GoodsReceivedNote.countDocuments();
  return "GRN-" + String(count + 1).padStart(6, "0");
};

export const listGRNs = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.supplier) filter.supplier = q.supplier;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.purchaseOrder) filter.purchaseOrder = q.purchaseOrder;
  if (user && user.isEmployee() && user.role !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    filter.warehouse = { $in: ids, ...(q.warehouse ? { $eq: q.warehouse } : {}) };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    GoodsReceivedNote.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("purchaseOrder", "poNumber status")
      .populate("supplier", "name companyName")
      .populate("warehouse", "name code")
      .populate("receivedBy", "name email employeeId"),
    GoodsReceivedNote.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const listReceivablePurchaseOrders = async (user) => {
  const filter = { status: { $in: ["approved", "sent-to-supplier", "partially-received"] } };
  if (user?.isEmployee?.() && user.role !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(user);
    filter.destinationWarehouse = { $in: warehouseIds || [] };
  }
  return PurchaseOrder.find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .select("poNumber status supplierName destinationWarehouse items")
    .populate("destinationWarehouse", "name code")
    .populate("items.product", "name sku barcode")
    .populate("items.productVariant", "name sku barcode");
};

export const getGRN = async (id) => {
  const grn = await GoodsReceivedNote.findById(id)
    .populate("purchaseOrder", "poNumber status destinationWarehouse")
    .populate("supplier", "name companyName phone email")
    .populate("warehouse", "name code address")
    .populate("receivedBy", "name email employeeId");
  if (!grn) throw new AppError("Goods received note not found", 404);
  return grn;
};

export const createGRN = async (body, actor, req = null) => {
  const { purchaseOrder, items, deliveryDocuments, notes, idempotencyKey } = body;
  if (!purchaseOrder) throw new AppError("Purchase order is required", 400);
  if (!items || !items.length) throw new AppError("At least one item is required", 400);

  return withTransaction(async (session) => {
    // Idempotency check
    if (idempotencyKey) {
      const existing = await GoodsReceivedNote.findOne({ idempotencyKey }).session(session);
      if (existing) return existing;
    }

    const po = await PurchaseOrder.findById(purchaseOrder).session(session);
    if (!po) throw new AppError("Purchase order not found", 404);
    if (!["approved", "sent-to-supplier", "partially-received"].includes(po.status)) {
      throw new AppError(`Cannot receive against a PO that is ${po.status}. PO must be approved first.`, 400);
    }
    const warehouse = await Warehouse.findById(po.destinationWarehouse).session(session);
    if (!warehouse) throw new AppError("Destination warehouse not found", 404);
    await assertWarehouseAccess(actor, po.destinationWarehouse, session);
    const supplierDoc = await Supplier.findById(po.supplier).session(session);

    // Build PO item lookup by product
    const poItemMap = new Map();
    for (const it of po.items) {
      const key = String(it.product) + (it.productVariant ? ":" + String(it.productVariant) : "");
      poItemMap.set(key, { remaining: it.orderedQuantity - it.receivedQuantity, item: it });
    }

    let totalReceived = 0, totalAccepted = 0, totalDamaged = 0, totalRejected = 0, totalAmount = 0;
    const grnItems = [];

    for (const it of items) {
      const product = await Product.findById(it.product).session(session);
      if (!product) throw new AppError(`Product ${it.product} not found`, 404);
      const key = String(it.product) + (it.productVariant ? ":" + String(it.productVariant) : "");
      const poEntry = poItemMap.get(key);
      if (!poEntry) throw new AppError(`Product ${product.name} is not on this purchase order`, 400);
      const receivedQty = Math.max(parseInt(it.receivedQuantity) || 0, 0);
      const damagedQty = Math.max(parseInt(it.damagedQuantity) || 0, 0);
      const rejectedQty = Math.max(parseInt(it.rejectedQuantity) || 0, 0);
      if (receivedQty === 0) continue;
      if (receivedQty > poEntry.remaining) {
        throw new AppError(`Received quantity ${receivedQty} exceeds remaining PO quantity ${poEntry.remaining} for ${product.name}`, 400);
      }
      const acceptedQty = receivedQty - damagedQty - rejectedQty;
      if (acceptedQty < 0) throw new AppError(`Accepted quantity cannot be negative for ${product.name}`, 400);
      const unitCost = Number(poEntry.item.unitPurchaseCost);
      if (!Number.isFinite(unitCost) || unitCost <= 0) {
        throw new AppError(`Purchase order has an invalid unit cost for ${product.name}`, 409);
      }
      totalReceived += receivedQty;
      totalAccepted += acceptedQty;
      totalDamaged += damagedQty;
      totalRejected += rejectedQty;
      totalAmount += acceptedQty * unitCost;
      grnItems.push({
        product: it.product,
        productVariant: it.productVariant || null,
        purchaseOrderItem: poEntry.item._id,
        name: product.name,
        sku: it.sku || poEntry.item.sku,
        orderedQuantity: poEntry.item.orderedQuantity,
        receivedQuantity: receivedQty,
        damagedQuantity: damagedQty,
        rejectedQuantity: rejectedQty,
        acceptedQuantity: acceptedQty,
        unitPurchaseCost: unitCost,
        serialNumbers: it.serialNumbers || [],
        batchNumber: it.batchNumber || undefined,
        expiryDate: it.expiryDate ? new Date(it.expiryDate) : undefined,
        manufactureDate: it.manufactureDate ? new Date(it.manufactureDate) : undefined,
        supplierReference: it.supplierReference || undefined,
        qualityInspection: {
          status: it.qualityInspectionStatus || "pending",
          inspectedBy: it.qualityInspectedBy ? mongoose.Types.ObjectId(it.qualityInspectedBy) : undefined,
          inspectedAt: it.qualityInspectedAt ? new Date(it.qualityInspectedAt) : undefined,
          notes: it.qualityInspectionNotes || "",
        },
        lineTotal: acceptedQty * unitCost,
      });
    }

    if (grnItems.length === 0) throw new AppError("At least one item must have a received quantity greater than zero", 400);

    // Update PO received quantities - match by product+variant since PO items have _id: false
    for (const gi of grnItems) {
      const poItem = po.items.find((it) => String(it.product) === String(gi.product) && String(it.productVariant || "") === String(gi.productVariant || ""));
      if (poItem) {
        poItem.receivedQuantity = Math.min(poItem.orderedQuantity, (poItem.receivedQuantity || 0) + gi.receivedQuantity);
      }
    }

    // Determine PO status
    let allFullyReceived = true, anyReceived = false;
    for (const it of po.items) {
      if ((it.receivedQuantity || 0) > 0) anyReceived = true;
      if ((it.receivedQuantity || 0) < it.orderedQuantity) allFullyReceived = false;
    }
    po.status = allFullyReceived ? "fully-received" : (anyReceived ? "partially-received" : po.status);

    const grn = await GoodsReceivedNote.create([{
      grnNumber: await grnSeq(),
      purchaseOrder: po._id,
      poNumber: po.poNumber,
      supplier: po.supplier,
      supplierName: po.supplierName,
      warehouse: po.destinationWarehouse,
      warehouseName: warehouse.name,
      items: grnItems,
      totalReceivedQuantity: totalReceived,
      totalAcceptedQuantity: totalAccepted,
      totalDamagedQuantity: totalDamaged,
      totalRejectedQuantity: totalRejected,
      totalAmount,
      receivedBy: actor._id,
      receivedByName: actor.name,
      receivedAt: new Date(),
      status: "completed",
      deliveryDocuments: deliveryDocuments || [],
      notes,
      idempotencyKey: idempotencyKey || undefined,
    }], { session });

    await po.save({ session });

    // Update inventory - only accepted quantities enter sellable stock
    for (const gi of grnItems) {
      if (Array.isArray(gi.serialNumbers) && gi.serialNumbers.length > 0) {
        if (gi.serialNumbers.length !== gi.acceptedQuantity) {
          throw new AppError(`Serial count must equal accepted quantity for ${gi.name || gi.product}`, 400);
        }
        await SerializedItem.insertMany(gi.serialNumbers.map((serialNumber) => ({
          company: warehouse.company,
          product: gi.product,
          productVariant: gi.productVariant || undefined,
          warehouse: po.destinationWarehouse,
          serialNumber,
          status: "received",
          grn: grn[0]._id,
          history: [{ action: "received", toWarehouse: po.destinationWarehouse, referenceType: "GRN", referenceId: grn[0]._id, performedBy: actor._id }],
        })), { session, ordered: true });
      }
      const inventory = await Inventory.findOne({ product: gi.product, warehouse: po.destinationWarehouse }).session(session);
      if (inventory) {
        const previous = inventory.availableStock;
        await Inventory.updateOne(
          { _id: inventory._id },
          {
            $inc: { physicalStock: gi.acceptedQuantity },
            ...(gi.batchNumber ? { $push: { batches: {
              batchNumber: gi.batchNumber,
              quantityReceived: gi.acceptedQuantity,
              quantityAvailable: gi.acceptedQuantity,
              expiryDate: gi.expiryDate,
              manufactureDate: gi.manufactureDate,
              supplierReference: gi.supplierReference,
              costPrice: gi.unitPurchaseCost,
              source: "grn",
              referenceId: grn[0]._id,
              receivedAt: new Date(),
            } } } : {}),
          },
          { session }
        );
        await StockMovement.create([{
          product: gi.product,
          warehouse: po.destinationWarehouse,
          previousQuantity: previous,
          changedQuantity: gi.acceptedQuantity,
          newQuantity: previous + gi.acceptedQuantity,
          operation: "stock-in",
          referenceType: "purchase",
          referenceId: grn[0]._id,
          referenceNumber: grn[0].grnNumber,
          employee: actor._id,
          employeeName: actor.name,
          reason: `GRN ${grn[0].grnNumber}: received ${gi.acceptedQuantity} accepted units`,
          idempotencyKey: `grn:${grn[0].grnNumber}:${gi.product}`,
        }], { session });
      } else {
        await Inventory.create([{
          product: gi.product,
          warehouse: po.destinationWarehouse,
          physicalStock: gi.acceptedQuantity,
          reservedStock: 0,
          minStockThreshold: 5,
          batches: gi.batchNumber ? [{
            batchNumber: gi.batchNumber,
            quantityReceived: gi.acceptedQuantity,
            quantityAvailable: gi.acceptedQuantity,
            expiryDate: gi.expiryDate,
            manufactureDate: gi.manufactureDate,
            supplierReference: gi.supplierReference,
            costPrice: gi.unitPurchaseCost,
            source: "grn",
            referenceId: grn[0]._id,
            receivedAt: new Date(),
          }] : [],
        }], { session });
        await StockMovement.create([{
          product: gi.product,
          warehouse: po.destinationWarehouse,
          previousQuantity: 0,
          changedQuantity: gi.acceptedQuantity,
          newQuantity: gi.acceptedQuantity,
          operation: "stock-in",
          referenceType: "purchase",
          referenceId: grn[0]._id,
          referenceNumber: grn[0].grnNumber,
          employee: actor._id,
          employeeName: actor.name,
          reason: `GRN ${grn[0].grnNumber}: received ${gi.acceptedQuantity} accepted units`,
          idempotencyKey: `grn:${grn[0].grnNumber}:${gi.product}`,
        }], { session });
      }
      // Sync product.stock
      await Product.updateOne({ _id: gi.product }, { $inc: { stock: gi.acceptedQuantity } }, { session });
    }

    if (totalAmount > 0) {
      const company = await Company.findById(warehouse.company).session(session);
      if (!company) throw new AppError("GRN destination warehouse has no valid company", 409);
      await postOperationalJournal({
        company: company._id,
        currency: company.defaultCurrency || "BDT",
        entryNumber: `AUTO-GRN-${grn[0]._id}`,
        entryDate: grn[0].receivedAt,
        description: `Accepted inventory received on ${grn[0].grnNumber}`,
        sourceType: "GoodsReceivedNote",
        sourceId: grn[0]._id,
        sourceEvent: "accepted-inventory",
        actor,
        session,
        lines: [
          { account: "inventory", debit: totalAmount },
          { account: "accountsPayable", credit: totalAmount },
        ],
      });
    }

    try { await auditLog({ user: actor, action: "grn.create", entity: "GoodsReceivedNote", entityId: grn[0]._id, changes: { grnNumber: grn[0].grnNumber, poNumber: po.poNumber, accepted: totalAccepted, totalAmount }, req }); } catch { /* ignore */ }

    return grn[0];
  });
};

export const updateGRNQualityInspection = async (id, { itemIndex, status, inspectedBy, inspectedAt, notes }, actor, req = null) => {
  const grn = await GoodsReceivedNote.findById(id);
  if (!grn) throw new AppError("Goods received note not found", 404);
  if (grn.status !== "completed") throw new AppError(`Cannot update inspection on a GRN that is ${grn.status}`, 400);
  const item = grn.items[itemIndex];
  if (!item) throw new AppError("GRN item not found", 400);
  item.qualityInspection.status = status;
  item.qualityInspection.inspectedBy = inspectedBy;
  item.qualityInspection.inspectedAt = inspectedAt ? new Date(inspectedAt) : new Date();
  item.qualityInspection.notes = notes || "";
  await grn.save();
  try { await auditLog({ user: actor, action: "grn.quality-inspection", entity: "GoodsReceivedNote", entityId: grn._id, changes: { itemIndex, status, notes }, req }); } catch { /* ignore */ }
  return grn;
};

export const cancelGRN = async (id, { reason }, actor, req = null) => {
  const grn = await GoodsReceivedNote.findById(id);
  if (!grn) throw new AppError("Goods received note not found", 404);
  if (grn.status !== "draft") throw new AppError(`Cannot cancel a GRN that is ${grn.status}`, 400);
  grn.status = "cancelled";
  grn.notes = (grn.notes || "") + (reason ? `\nCancellation: ${reason}` : "");
  await grn.save();
  try { await auditLog({ user: actor, action: "grn.cancel", entity: "GoodsReceivedNote", entityId: grn._id, changes: { grnNumber: grn.grnNumber, status: "cancelled", reason }, req }); } catch { /* ignore */ }
  return grn;
};

export const deleteGRN = async (id, actor, req = null) => {
  const grn = await GoodsReceivedNote.findByIdAndDelete(id);
  if (!grn) throw new AppError("Goods received note not found", 404);
  try { await auditLog({ user: actor, action: "grn.delete", entity: "GoodsReceivedNote", entityId: id, changes: { grnNumber: grn.grnNumber }, req }); } catch { /* ignore */ }
  return grn;
};

export const grnAnalytics = async (q = {}, user = null) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (user && user.isEmployee() && user.role !== "admin") {
    const ids = await getAssignedWarehouseIds(user);
    filter.warehouse = { $in: ids };
  }
  const byStatus = await GoodsReceivedNote.aggregate([
    { $match: filter },
    { $group: { _id: "$status", count: { $sum: 1 }, total: { $sum: "$totalAmount" } } },
  ]);
  const grandTotal = await GoodsReceivedNote.aggregate([
    { $match: filter },
    { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 }, accepted: { $sum: "$totalAcceptedQuantity" } } },
  ]);
  return {
    byStatus,
    grandTotal: grandTotal[0] || { total: 0, count: 0, accepted: 0 },
  };
};
