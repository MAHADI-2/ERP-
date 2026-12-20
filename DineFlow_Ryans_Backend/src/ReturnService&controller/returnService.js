import Order from "../model/Order.js";
import Return from "../model/Return.js";
import Inventory from "../model/Inventory.js";
import Product from "../model/Product.js";
import StockMovement from "../model/StockMovement.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { getAssignedWarehouseIds, assertWarehouseAccess } from "../utils/employeeRegionAccess.js";
import { auditLog } from "../utils/auditLogger.js";
import ProductVariant from "../model/ProductVariant.js";
import SystemSetting from "../model/SystemSetting.js";
import * as refundService from "../RefundService&controller/refundService.js";
import SerializedItem from "../model/SerializedItem.js";

const DEFAULT_RETURN_WINDOW_DAYS = 7;

// Return status workflow transitions
const RETURN_TRANSITIONS = {
  requested: ["under-review", "rejected"],
  "under-review": ["approved", "rejected"],
  approved: ["pickup-scheduled", "rejected"],
  "pickup-scheduled": ["received", "rejected"],
  received: ["quality-inspection"],
  "quality-inspection": ["resolved"],
  resolved: ["closed"],
};

// Resolution financial mapping
const RESOLUTION_REFUND_AMOUNT = (returnCase) => {
  return returnCase.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
};

export const requestReturn = async (customer, body, req = null) => {
  const { orderId, items, reason, description, images } = body;
  const idempotencyKey = String(body.idempotencyKey || "").trim();
  if (!Array.isArray(items) || !items.length || !String(reason || "").trim()) {
    throw new AppError("orderId, at least one item, and a return reason are required", 400);
  }
  if (!idempotencyKey) throw new AppError("idempotencyKey is required", 400);

  const requested = new Map();
  for (const item of items) {
    const quantity = Number(item?.qty);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || !item?.product) {
      throw new AppError("Each returned product needs a valid product ID and positive whole-number quantity", 400);
    }
    const productId = String(item.product);
    const productVariant = item.productVariant ? String(item.productVariant) : "";
    const key = `${productId}:${productVariant}`;
    const current = requested.get(key);
    if (current) current.quantity += quantity;
    else requested.set(key, { productId, productVariant, quantity });
  }
  const requestedPayload = [...requested.entries()]
    .map(([key, item]) => [key, item.quantity])
    .sort(([a], [b]) => a.localeCompare(b));
  const matchesRequestedItems = (returnCase) => {
    const existingPayload = returnCase.items
      .map((item) => [`${String(item.product)}:${String(item.productVariant || "")}`, item.quantity])
      .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(existingPayload) === JSON.stringify(requestedPayload);
  };

  let result;
  try {
    result = await withTransaction(async (session) => {
      const existing = await Return.findOne({ customer: customer._id, idempotencyKey }).session(session);
      if (existing) {
        if (
          String(existing.order) !== String(orderId) ||
          existing.reason !== String(reason).trim() ||
          !matchesRequestedItems(existing)
        ) {
          throw new AppError("idempotencyKey was already used for a different return", 409);
        }
        return existing;
      }
      const order = await Order.findOne({ _id: orderId, user: customer._id }).session(session);
      if (!order) throw new AppError("Order not found", 404);
      if (order.orderStatus !== "delivered") throw new AppError("Only delivered orders can be returned", 409);

      // Return window - configurable via SystemSettings (default 7 days) [B3]
      const windowConfig = await getReturnWindowConfig(session);
      const returnWindowDays = windowConfig.returnWindowDays;
      const returnDeadline = new Date(order.deliveredAt || order.createdAt);
      returnDeadline.setDate(returnDeadline.getDate() + returnWindowDays);
      if (new Date() > returnDeadline) {
        throw new AppError(`Return window of ${returnWindowDays} day(s) has expired for this order`, 409);
      }

      const snapshots = [];
      const limits = [];
      const increments = {};
      for (const { productId, productVariant, quantity } of requested.values()) {
        const trackingKey = productVariant ? `${productId}_${productVariant}` : productId;
        const purchased = order.items
          .filter((item) =>
            String(item.product) === productId &&
            String(item.productVariant || "") === productVariant
          )
          .reduce((sum, item) => sum + item.qty, 0);
        if (!purchased) throw new AppError("Product is not part of this order", 409);
        const alreadyReturned =
          order.returnQuantities?.get(trackingKey) ||
          (!productVariant ? order.returnQuantities?.get(productId) : 0) ||
          0;
        if (alreadyReturned + quantity > purchased) {
          throw new AppError(`Return quantity exceeds unreturned quantity for product ${productId}`, 409);
        }
        limits.push({
          $lte: [
            { $add: [{ $ifNull: [`$returnQuantities.${trackingKey}`, alreadyReturned] }, quantity] },
            purchased,
          ],
        });
        increments[`returnQuantities.${trackingKey}`] = quantity;
        const itemSnapshot = order.items.find((item) =>
          String(item.product) === productId &&
          String(item.productVariant || "") === productVariant
        );
        if (!itemSnapshot) throw new AppError(`Product ${productId} is not part of this order`, 409);
        const requestedSerials = (items || []).find((entry) =>
          String(entry.product) === productId &&
          String(entry.productVariant || "") === productVariant
        );
        snapshots.push({
          product: itemSnapshot.product,
          productVariant: itemSnapshot.productVariant || undefined,
          name: itemSnapshot.name,
          quantity,
          unitPrice: Number(itemSnapshot.price) || 0,
          purchaseCost: Number(itemSnapshot.purchaseCost) || 0,
          sellableQuantity: 0,
          damagedQuantity: 0,
          rejectedQuantity: 0,
          inspectionNotes: "",
          serialNumbers: Array.isArray(requestedSerials?.serialNumbers) ? requestedSerials.serialNumbers : [],
        });
      }

      const reservedOrder = await Order.findOneAndUpdate(
        {
          _id: order._id,
          user: customer._id,
          orderStatus: "delivered",
          $expr: { $and: limits },
        },
        { $inc: increments },
        { returnDocument: "after", session }
      );
      if (!reservedOrder) throw new AppError("Return quantity exceeds the unreturned quantity on this order", 409);

      const created = await Return.create([{
        order: order._id,
        customer: customer._id,
        idempotencyKey,
        items: snapshots,
        reason: String(reason).trim(),
        description: String(description || "").trim(),
        images: Array.isArray(images) ? images : [],
        warehouse: order.warehouse,
        returnWindowDays,
        returnDeadline,
        statusHistory: [{
          status: "requested",
          note: "Return requested by customer",
          actor: customer._id,
          actorName: customer.name,
        }],
      }], { session });
      return created[0];
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    result = await Return.findOne({ customer: customer._id, idempotencyKey });
    if (!result) throw error;
    if (
      String(result.order) !== String(orderId) ||
      result.reason !== String(reason).trim() ||
      !matchesRequestedItems(result)
    ) {
      throw new AppError("idempotencyKey was already used for a different return", 409);
    }
    return result;
  }
  await auditLog({ user: customer, action: "return.request", entity: "Return", entityId: result._id, changes: { order: result.order, items: result.items }, req });
  return result;
};

export const listReturns = async (q = {}, user) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.resolution) filter.resolution = q.resolution;
  if (user.role === "user") filter.customer = user._id;
  else if (user.role !== "admin") {
    filter.warehouse = { $in: await getAssignedWarehouseIds(user) };
  }
  const page = Math.max(Number.parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(Number.parseInt(q.limit, 10) || 20, 100);
  const [items, total] = await Promise.all([
    Return.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("customer", "name email phone")
      .populate("order", "orderNumber paymentStatus orderStatus")
      .populate("resolvedBy", "name role employeeId")
      .populate("inspectedBy", "name role employeeId"),
    Return.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getReturn = async (id, user) => {
  const returnCase = await Return.findById(id)
    .populate("customer", "name email phone")
    .populate("order", "orderNumber paymentStatus orderStatus shippingAddress")
    .populate("resolvedBy", "name role employeeId")
    .populate("inspectedBy", "name role employeeId");
  if (!returnCase) throw new AppError("Return not found", 404);
  if (user.role === "user" && String(returnCase.customer) !== String(user._id)) {
    throw new AppError("Not authorized to view this return", 403);
  }
  if (user.role !== "admin" && user.role !== "user") {
    const warehouseIds = await getAssignedWarehouseIds(user);
    if (!warehouseIds.includes(returnCase.warehouse)) {
      throw new AppError("Not authorized for this return's warehouse", 403);
    }
  }
  return returnCase;
};

export const updateReturnStatus = async (id, { status, note }, employee, req = null) => {
  if (!Object.keys(RETURN_TRANSITIONS).includes(status)) {
    throw new AppError(`Invalid return status: ${status}`, 400);
  }
  const result = await withTransaction(async (session) => {
    const returnCase = await Return.findById(id).session(session);
    if (!returnCase) throw new AppError("Return not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, returnCase.warehouse, session);

    const validNext = RETURN_TRANSITIONS[returnCase.status];
    if (!validNext || !validNext.includes(status)) {
      throw new AppError(`Cannot change return from ${returnCase.status} to ${status}`, 409);
    }

    const order = await Order.findById(returnCase.order).session(session);
    if (!order) throw new AppError("Return order not found", 404);

    // On rejection, decrement returnQuantities
    if (status === "rejected") {
      const decrement = {};
      for (const item of returnCase.items) {
        const key = item.productVariant
          ? `${item.product}_${item.productVariant}`
          : String(item.product);
        decrement[`returnQuantities.${key}`] = -item.quantity;
      }
      await Order.updateOne({ _id: order._id }, { $inc: decrement }, { session });
    }

    // Push status history
    returnCase.statusHistory.push({
      status,
      note,
      actor: employee._id,
      actorName: employee.name,
    });

    returnCase.status = status;
    if (status === "rejected" || status === "closed") {
      returnCase.resolvedBy = employee._id;
      returnCase.resolvedAt = new Date();
    }
    if (status === "closed") {
      returnCase.resolution = null;
    }
    await returnCase.save({ session });

    // Update order status
    if (status === "closed") {
      order.orderStatus = "returned";
      await order.save({ session });
      await OrderStatusHistory.create([{
        order: order._id,
        status: "returned",
        note: `Return ${returnCase._id} closed`,
        actor: employee._id,
        actorName: employee.name,
        sourceEventId: returnCase._id,
      }], { session });
    }

    return returnCase;
  });
  await auditLog({ user: employee, action: "return.status.change", entity: "Return", entityId: result._id, changes: { status, note }, req });
  return result;
};

export const processQualityInspection = async (id, { inspectedBy, items, notes }, employee, req = null) => {
  const result = await withTransaction(async (session) => {
    const returnCase = await Return.findById(id).session(session);
    if (!returnCase) throw new AppError("Return not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, returnCase.warehouse, session);
    if (returnCase.status !== "received") {
      throw new AppError(`Return must be in 'received' status for quality inspection, currently ${returnCase.status}`, 409);
    }

    // Validate items match
    const itemMap = new Map(returnCase.items.map((it) => [String(it._id), it]));
    let totalSellable = 0, totalDamaged = 0, totalRejected = 0;
    for (const inspItem of items) {
      const existing = itemMap.get(String(inspItem.itemId));
      if (!existing) throw new AppError(`Return item ${inspItem.itemId} not found`, 404);
      if (Array.isArray(inspItem.serialNumbers)) {
        const declared = [...existing.serialNumbers || []].map(String).sort();
        const inspected = inspItem.serialNumbers.map(String).sort();
        if (JSON.stringify(declared) !== JSON.stringify(inspected)) {
          throw new AppError(`Inspected serial numbers do not match the returned item`, 409);
        }
      }
      const sellable = Number(inspItem.sellableQuantity || 0);
      const damaged = Number(inspItem.damagedQuantity || 0);
      const rejected = Number(inspItem.rejectedQuantity || 0);
      if (sellable + damaged + rejected !== existing.quantity) {
        throw new AppError(`Item ${existing.name}: sellable + damaged + rejected must equal returned quantity ${existing.quantity}`, 400);
      }
      existing.sellableQuantity = sellable;
      existing.damagedQuantity = damaged;
      existing.rejectedQuantity = rejected;
      existing.inspectionNotes = String(inspItem.notes || "").trim();
      totalSellable += sellable;
      totalDamaged += damaged;
      totalRejected += rejected;
    }

    // Restock sellable items into inventory (variant aware, real previous/new quantities)
    const returnOrder = await Order.findById(returnCase.order).session(session);
    for (const existing of returnCase.items) {
      if (Array.isArray(existing.serialNumbers) && existing.serialNumbers.length > 0) {
        const serialized = await SerializedItem.find({
          company: returnOrder.company,
          order: returnOrder._id,
          customer: returnOrder.user,
          product: existing.product,
          serialNumber: { $in: existing.serialNumbers },
          status: "sold",
        }).session(session);
        if (serialized.length !== existing.serialNumbers.length) {
          throw new AppError(`Serialized items do not match sold order ownership for ${existing.name}`, 409);
        }
        await SerializedItem.updateMany(
          { _id: { $in: serialized.map((item) => item._id) } },
          { $set: { status: existing.sellableQuantity > 0 ? "available" : "in-repair", warehouse: returnCase.warehouse }, $push: { history: { action: "returned", referenceType: "Return", referenceId: returnCase._id, performedBy: employee._id } } },
          { session },
        );
      }
      if (existing.sellableQuantity > 0) {
        const inventoryFilter = {
          product: existing.product,
          productVariant: existing.productVariant || null,
          warehouse: returnCase.warehouse,
        };
        let inventory = await Inventory.findOne(inventoryFilter).session(session);
        if (!inventory) {
          const created = await Inventory.create([{
            product: existing.product,
            productVariant: existing.productVariant || null,
            warehouse: returnCase.warehouse,
            physicalStock: existing.sellableQuantity,
            reservedStock: 0,
          }], { session });
          inventory = created[0];
        } else {
          await Inventory.updateOne(
            { _id: inventory._id },
            { $inc: { physicalStock: existing.sellableQuantity } },
            { session }
          );
        }
        await Product.updateOne(
          { _id: existing.product },
          { $inc: { stock: existing.sellableQuantity } },
          { session }
        );
        if (existing.productVariant) {
          await ProductVariant.updateOne(
            { _id: existing.productVariant },
            { $inc: { stock: existing.sellableQuantity } },
            { session }
          );
        }
        const previous = Math.max(0, Number(inventory.physicalStock) - existing.sellableQuantity);
        await StockMovement.create([{
          product: existing.product,
          productVariant: existing.productVariant || null,
          warehouse: returnCase.warehouse,
          previousQuantity: Math.max(previous, 0),
          changedQuantity: existing.sellableQuantity,
          newQuantity: Math.max(previous, 0) + existing.sellableQuantity,
          operation: "returned",
          referenceType: "adjustment",
          referenceId: returnCase._id,
          referenceNumber: returnOrder?.orderNumber || "",
          idempotencyKey: `return-inspect:${returnCase._id}:${existing.product}:${existing.productVariant || ""}`,
          employee: employee._id,
          employeeName: employee.name,
          reason: `Quality inspection: ${existing.sellableQuantity} sellable units restocked`,
        }], { session });
      }
      if (existing.damagedQuantity > 0) {
        await Inventory.updateOne(
          {
            product: existing.product,
            productVariant: existing.productVariant || null,
            warehouse: returnCase.warehouse,
          },
          { $inc: { damagedStock: existing.damagedQuantity } },
          { session }
        );
      }
    }

    returnCase.inspectedBy = employee._id;
    returnCase.inspectedAt = new Date();
    returnCase.inspectionNotes = String(notes || "").trim();
    returnCase.totalSellableQuantity = totalSellable;
    returnCase.totalDamagedQuantity = totalDamaged;
    returnCase.totalRejectedQuantity = totalRejected;
    returnCase.status = "quality-inspection";
    returnCase.statusHistory.push({
      status: "quality-inspection",
      note: `Quality inspection completed: ${totalSellable} sellable, ${totalDamaged} damaged, ${totalRejected} rejected`,
      actor: employee._id,
      actorName: employee.name,
    });
    await returnCase.save({ session });

    return returnCase;
  });
  await auditLog({ user: employee, action: "return.quality-inspection", entity: "Return", entityId: result._id, changes: { sellable: result.totalSellableQuantity, damaged: result.totalDamagedQuantity, rejected: result.totalRejectedQuantity }, req });
  return result;
};

export const processResolution = async (id, { resolution, refundAmount, note }, employee, req = null) => {
  if (!["refund", "replacement", "exchange", "store-credit"].includes(resolution)) {
    throw new AppError("Invalid resolution type", 400);
  }
  const result = await withTransaction(async (session) => {
    const returnCase = await Return.findById(id).session(session);
    if (!returnCase) throw new AppError("Return not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, returnCase.warehouse, session);
    if (returnCase.status !== "quality-inspection") {
      throw new AppError(`Return must be in 'quality-inspection' status for resolution, currently ${returnCase.status}`, 409);
    }

    const order = await Order.findById(returnCase.order).session(session);
    if (!order) throw new AppError("Return order not found", 404);

    let financialAmount = 0;
    if (resolution === "refund") {
      // The refund goes through the Refund workflow: it is capped by the money
      // actually received AND the value of the returned items, and the ledger
      // entry is only written when the refund is completed.  [B4]
      financialAmount = Number(refundAmount) || RESOLUTION_REFUND_AMOUNT(returnCase);
      if (financialAmount <= 0) throw new AppError("Refund amount must be greater than zero", 400);
      const refund = await refundService.createRefundRequest({
        orderId: order._id,
        amount: financialAmount,
        reason: `Return ${returnCase._id}: ${note || "refund approved"}`,
        items: returnCase.items.map((i) => ({
          product: i.product,
          productVariant: i.productVariant,
          name: i.name,
          qty: i.quantity,
          unitPrice: i.unitPrice,
        })),
        method: order.paymentMethod === "COD" ? "cash" : "original_payment",
        returnId: returnCase._id,
        actor: employee,
        req,
      });
      returnCase.refund = refund._id;
      returnCase.refundStatus = "requested";
    } else if (resolution === "exchange" || resolution === "replacement") {
      // Create a linked replacement order for the sellable (exchangeable) items.
      const replacementItems = returnCase.items
        .filter((i) => (i.sellableQuantity || 0) > 0)
        .map((i) => ({
          product: i.product,
          productVariant: i.productVariant,
          name: i.name,
          qty: i.sellableQuantity,
          price: Number(i.unitPrice) || 0,
          unitPrice: i.unitPrice,
          purchaseCost: i.purchaseCost,
        }));
      if (replacementItems.length === 0) {
        throw new AppError("No sellable items available for exchange", 400);
      }
      const replacementTotal = replacementItems.reduce(
        (sum, i) => sum + Number(i.unitPrice) * i.qty,
        0,
      );
      const replacementOrder = await Order.create(
        [
          {
            orderNumber: `RX-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            company: order.company,
            branch: order.branch,
            user: order.user,
            warehouse: returnCase.warehouse || order.warehouse,
            paymentMethod: order.paymentMethod,
            paymentStatus: "pending",
            orderStatus: "pending",
            currency: order.currency,
            exchangeRate: order.exchangeRate,
            items: replacementItems,
            shippingAddress: order.shippingAddress,
            subtotal: replacementTotal,
            shippingFee: order.shippingFee,
            discount: 0,
            total: replacementTotal,
            isReplacement: true,
            replacementOf: returnCase._id,
          },
        ],
        { session },
      );
      returnCase.replacementOrder = replacementOrder[0]._id;
      financialAmount = replacementTotal;
    }

    returnCase.refundAmount = financialAmount;
    returnCase.resolution = resolution;
    returnCase.status = "resolved";
    returnCase.resolvedBy = employee._id;
    returnCase.resolvedAt = new Date();
    returnCase.statusHistory.push({
      status: "resolved",
      note: `Resolution: ${resolution} ${note ? `- ${note}` : ""}`,
      actor: employee._id,
      actorName: employee.name,
    });
    await returnCase.save({ session });

    return returnCase;
  });
  await auditLog({ user: employee, action: "return.resolution", entity: "Return", entityId: result._id, changes: { resolution, refundAmount: result.refundAmount }, req });
  return result;
};

export const closeReturn = async (id, { note }, employee, req = null) => {
  const result = await withTransaction(async (session) => {
    const returnCase = await Return.findById(id).session(session);
    if (!returnCase) throw new AppError("Return not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, returnCase.warehouse, session);
    if (returnCase.status !== "resolved") {
      throw new AppError(`Return must be resolved before closing, currently ${returnCase.status}`, 409);
    }

    const order = await Order.findById(returnCase.order).session(session);
    if (!order) throw new AppError("Return order not found", 404);

    returnCase.status = "closed";
    returnCase.resolvedAt = new Date();
    returnCase.statusHistory.push({
      status: "closed",
      note: note || "Return closed",
      actor: employee._id,
      actorName: employee.name,
    });
    await returnCase.save({ session });

    order.orderStatus = "returned";
    await order.save({ session });

    await OrderStatusHistory.create([{
      order: order._id,
      status: "returned",
      note: `Return ${returnCase._id} closed`,
      actor: employee._id,
      actorName: employee.name,
      sourceEventId: returnCase._id,
    }], { session });

    return returnCase;
  });
  await auditLog({ user: employee, action: "return.close", entity: "Return", entityId: result._id, changes: { status: "closed", note }, req });
  return result;
};

/**
 * Return window configuration. [B3]
 * Read from SystemSettings (key "return.windowDays", legacy key
 * "returnWindowDays"), default 7 days.
 */
export const getReturnWindowConfig = async (session = null) => {
  let query = SystemSetting.findOne({ key: "return.windowDays", isActive: { $ne: false } }).lean();
  if (session) query = query.session(session);
  let doc = await query;
  if (!doc) {
    let legacy = SystemSetting.findOne({ key: "returnWindowDays", isActive: { $ne: false } }).lean();
    if (session) legacy = legacy.session(session);
    doc = await legacy;
  }
  const parsed = Number(doc?.value);
  const returnWindowDays = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RETURN_WINDOW_DAYS;
  return {
    returnWindowDays,
    defaultReturnWindowDays: returnWindowDays,
    maxReturnWindowDays: 365,
    source: doc ? "system-settings" : "default",
    nonReturnableCategories: [],
  };
};
