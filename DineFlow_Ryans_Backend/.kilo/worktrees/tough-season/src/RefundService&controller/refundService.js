import mongoose from "mongoose";
import SerializedItem from "../model/SerializedItem.js";
import Refund from "../model/Refund.js";
import Order from "../model/Order.js";
import Return from "../model/Return.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { auditLog } from "../utils/auditLogger.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { getSettingValue } from "../utils/systemSettings.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import Warehouse from "../model/Warehouse.js";

/**
 * REFUND WORKFLOW (Stage B / B4)
 *
 *   requested -> approved -> processing -> completed
 *                                       -> failed
 *   requested|approved -> rejected
 *
 * Rules enforced here:
 *  - A refund can never exceed the money actually received for the order
 *    (order.total for paid online/COD-collected orders, or the recorded COD
 *    amount) AND never exceed the value of the returned items.
 *  - The FinancialTransaction ledger entry is created ONLY when the refund
 *    reaches "completed", exactly once (idempotencyKey + unique index).
 *  - Approving/processing does not move money, so it never writes the ledger.
 */

const REFUND_STATUSES = [
  "requested",
  "approved",
  "processing",
  "completed",
  "rejected",
  "failed",
];

const toAmount = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const totalCompletedRefunded = async (orderId, session) => {
  const result = await Refund.aggregate(
    [
      { $match: { order: orderId, status: "completed" } },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $convert: {
                input: "$amount",
                to: "double",
                onError: 0,
                onNull: 0,
              },
            },
          },
        },
      },
    ],
    { session },
  );
  return result.length > 0 ? result[0].total : 0;
};

/** Money actually received from the customer for this order. */
export const amountPaidForOrder = (order) => {
  if (
    order.paymentStatus === "paid" ||
    order.paymentStatus === "refund-pending"
  ) {
    return toAmount(order.total);
  }
  if (order.codPaymentCollected || order.paymentStatus === "collected") {
    return toAmount(order.codPaymentCollectedAmount || order.total);
  }
  return 0;
};

/** SUM(unitPrice * qty) of the returned items (0 when no items are given). */
export const returnedItemsValue = (items = []) =>
  items.reduce(
    (sum, item) =>
      sum +
      toAmount(item.unitPrice ?? item.price) *
        toAmount(item.qty ?? item.quantity),
    0,
  );

/**
 * Validates a refund amount against the cap and the already-refunded total.
 * Returns a breakdown instead of throwing when `throwOnExceed` is false.
 */
export const checkRefundCap = async (
  order,
  amount,
  { items, session, throwOnExceed = true } = {},
) => {
  const requested = toAmount(amount);
  const amountPaid = amountPaidForOrder(order);
  const alreadyRefunded = await totalCompletedRefunded(order._id, session);
  const itemsValue =
    items && items.length ? returnedItemsValue(items) : amountPaid;
  const cap = Math.max(0, Math.min(amountPaid, itemsValue));
  const remainingRefundable = Math.max(
    0,
    Math.round((cap - alreadyRefunded) * 100) / 100,
  );

  const result = {
    requested,
    amountPaid,
    itemsValue,
    cap,
    alreadyRefunded,
    remainingRefundable,
    exceeds: requested > remainingRefundable + 0.001,
  };

  if (result.exceeds && throwOnExceed) {
    throw new AppError(
      `Refund amount ${requested} exceeds the refundable amount ${remainingRefundable} ` +
        `(paid ${amountPaid}, returned items ${itemsValue}, already refunded ${alreadyRefunded})`,
      400,
    );
  }
  return result;
};

const normaliseItems = (items, order) => {
  if (Array.isArray(items) && items.length) {
    return items.map((item) => {
      const qty = Number(item.qty ?? item.quantity);
      if (!Number.isSafeInteger(qty) || qty < 1) {
        throw new AppError(
          "Refund item quantity must be a positive whole number",
          400,
        );
      }
      const unitPrice = toAmount(item.unitPrice ?? item.price);
      return {
        product: item.product,
        productVariant: item.productVariant || undefined,
        name: item.name || "",
        sku: item.sku || "",
        qty,
        unitPrice,
        refundAmount: toAmount(item.refundAmount) || unitPrice * qty,
      };
    });
  }
  return order.items.map((i) => ({
    product: i.product,
    productVariant: i.productVariant,
    name: i.name,
    sku: i.sku,
    qty: i.qty,
    unitPrice: toAmount(i.price),
    refundAmount: toAmount(i.price) * i.qty,
  }));
};

/**
 * Creates a refund request.
 * `idempotencyKey` (optional) makes retries safe; when absent one is derived
 * from order + amount + items so a double-click cannot create two refunds.
 */
export const createRefundRequest = async ({
  orderId,
  amount,
  reason,
  customer,
  items,
  method = "original_payment",
  currency = null,
  returnId = null,
  actor = null,
  req = null,
}) => {
  return withTransaction(async (session) => {
    const order = await Order.findById(orderId).session(session);
    if (!order) throw new AppError("Order not found", 404);

    const amountPaid = amountPaidForOrder(order);
    if (amountPaid <= 0) {
      throw new AppError("Order has no received payment to refund", 400);
    }

    const refundItems = normaliseItems(items, order);
    const requested =
      toAmount(amount) > 0 ? toAmount(amount) : returnedItemsValue(refundItems);
    if (requested <= 0)
      throw new AppError("Refund amount must be greater than zero", 400);

    await checkRefundCap(order, requested, { items: refundItems, session });

    // Multi-currency: capture the ORIGINAL exchange rate from the order
    // snapshot (immutable — never use today's rate).
    const refundCurrency = String(currency || order.currency || "BDT").toUpperCase();
    const refundExchangeRate =
      Number.isFinite(Number(order.exchangeRate)) && Number(order.exchangeRate) > 0
        ? Number(order.exchangeRate)
        : 1;

    const idempotencyKey =
      String(req?.body?.idempotencyKey || "").trim() ||
      `refund:${order._id}:${returnId || "order"}:${requested}:${refundItems
        .map((i) => `${i.product}:${i.productVariant || ""}:${i.qty}`)
        .sort()
        .join("|")}`;

    const existing = await Refund.findOne({ idempotencyKey }).session(session);
    if (existing) return existing;

    const created = await Refund.create(
      [
        {
          order: order._id,
          orderNumber: order.orderNumber,
          customer: customer?._id || order.user,
          customerName: customer?.name || order.shippingAddress?.name || "",
          customerEmail: customer?.email || order.shippingAddress?.email || "",
          amount: requested,
          currency: refundCurrency,
          exchangeRate: refundExchangeRate,
          method,
          status: "requested",
          reason: String(reason || "Refund requested").trim(),
          return: returnId || undefined,
          items: refundItems,
          idempotencyKey,
        },
      ],
      { session },
    );

    if (order.paymentStatus === "paid") {
      order.paymentStatus = "refund-pending";
      await order.save({ session });
    }

    if (returnId) {
      await Return.updateOne(
        { _id: returnId },
        { $set: { refund: created[0]._id, refundAmount: requested, refundStatus: "requested" } },
        { session },
      );
    }

    try {
      await auditLog({
        user: actor,
        action: "refund.request",
        entity: "Refund",
        entityId: created[0]._id,
        changes: {
          orderNumber: order.orderNumber,
          amount: requested,
          status: "requested",
        },
        req,
      });
    } catch {
      /* audit failure is non-fatal */
    }
    return created[0];
  });
};

export const approveRefund = async (
  refundId,
  approver,
  { note } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const refund = await Refund.findById(refundId).session(session);
    if (!refund) throw new AppError("Refund not found", 404);
    if (refund.status !== "requested")
      throw new AppError(`Refund is ${refund.status}, cannot approve`, 409);

    const order = await Order.findById(refund.order).session(session);
    if (!order) throw new AppError("Order not found", 404);
    await checkRefundCap(order, refund.amount, {
      items: refund.items,
      session,
    });

    // Config-based approval thresholds (no hardcoded numbers).
    const l1Max = await getSettingValue(order.company, "approval.refund.L1_MAX", 50000, session);
    const l2Max = await getSettingValue(order.company, "approval.refund.L2_MAX", 200000, session);
    const amount = Number(refund.amount || 0);
    const role = String(approver?.role || "").toLowerCase();
    let allowed = false;
    if (role === "branch-manager" && amount <= l1Max) allowed = true;
    else if (role === "accountant" && amount > l1Max && amount <= l2Max) allowed = true;
    else if (role === "business-owner" && amount > l2Max) allowed = true;
    else if (role === "admin") allowed = true; // super admin override
    if (!allowed) {
      throw new AppError(
        `${role || "this role"} is not authorized to approve refunds of BDT ${amount} (L1_MAX=${l1Max}, L2_MAX=${l2Max})`,
        403,
      );
    }

    refund.status = "approved";
    refund.approver = approver?._id;
    refund.approverName = approver?.name;
    refund.approvedAt = new Date();
    if (note) refund.approvalNote = note;
    await refund.save({ session });
    if (refund.return) {
      await Return.updateOne(
        { _id: refund.return },
        { $set: { refund: refund._id, refundStatus: "approved" } },
        { session },
      );
    }

    try {
      await auditLog({
        user: approver,
        action: "refund.approve",
        entity: "Refund",
        entityId: refund._id,
        changes: {
          orderNumber: order.orderNumber,
          amount: refund.amount,
          status: "approved",
        },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return refund;
  });
};

export const rejectRefund = async (
  refundId,
  approver,
  { reason } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const refund = await Refund.findById(refundId).session(session);
    if (!refund) throw new AppError("Refund not found", 404);
    if (!["requested", "approved"].includes(refund.status)) {
      throw new AppError(`Refund is ${refund.status}, cannot reject`, 409);
    }
    refund.status = "rejected";
    refund.approver = approver?._id;
    refund.approverName = approver?.name;
    refund.approvedAt = new Date();
    if (reason) refund.rejectionReason = reason;

    // Restore the order payment status when nothing else is pending/refunded.
    const order = await Order.findById(refund.order).session(session);
    if (order && order.paymentStatus === "refund-pending") {
      const otherOpen = await Refund.countDocuments({
        order: order._id,
        _id: { $ne: refund._id },
        status: { $in: ["requested", "approved", "processing"] },
      }).session(session);
      if (!otherOpen) {
        order.paymentStatus =
          amountPaidForOrder(order) > 0 ? "paid" : order.paymentStatus;
        await order.save({ session });
      }
    }

    await refund.save({ session });
    if (refund.return) {
      await Return.updateOne(
        { _id: refund.return },
        { $set: { refundStatus: "rejected" } },
        { session },
      );
    }
    try {
      await auditLog({
        user: approver,
        action: "refund.reject",
        entity: "Refund",
        entityId: refund._id,
        changes: { status: "rejected", reason },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return refund;
  });
};

/** approved -> processing (money is queued at the gateway/bank, still not moved). */
export const startRefundProcessing = async (
  refundId,
  processor,
  { transactionId, referenceNumber, notes, gatewayVerified, verificationEvidence } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const refund = await Refund.findById(refundId).session(session);
    if (!refund) throw new AppError("Refund not found", 404);
    if (refund.status !== "approved") {
      throw new AppError(
        `Refund is ${refund.status}, must be approved first`,
        409,
      );
    }
    refund.status = "processing";
    refund.processor = processor?._id;
    refund.processorName = processor?.name;
    refund.processedAt = new Date();
    if (transactionId) refund.transactionId = transactionId;
    if (referenceNumber) refund.referenceNumber = referenceNumber;
    if (notes) refund.processingNotes = notes;
    if (gatewayVerified !== undefined) refund.gatewayVerified = gatewayVerified;
    if (verificationEvidence) refund.verificationEvidence = verificationEvidence;
    if (gatewayVerified) refund.verificationMethod = "gateway";
    await refund.save({ session });
    if (refund.return) {
      await Return.updateOne(
        { _id: refund.return },
        { $set: { refundStatus: "processing" } },
        { session },
      );
    }

    try {
      await auditLog({
        user: processor,
        action: "refund.processing",
        entity: "Refund",
        entityId: refund._id,
        changes: { status: "processing", referenceNumber, gatewayVerified },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return refund;
  });
};

/**
 * processing -> completed. Creates the refund FinancialTransaction exactly once.
 *
 * Integrity rules:
 * - Online refunds (method === "original_payment") require independent gateway
 *   verification (gatewayVerified === true). Since no payment gateway is
 *   configured, online refunds remain in "processing" until a verified
 *   gateway webhook confirms the refund.
 * - Manual refunds require documented evidence (completionNotes) and
 *   appropriate authorization (Accountant role via requirePermission middleware).
 * - Duplicate execution is prevented by the status transition check and
 *   idempotencyKey on the FinancialTransaction.
 * - Financial ledger entries are created ONLY after valid completion evidence.
 */
export const completeRefund = async (
  refundId,
  processor,
  { transactionId, referenceNumber, notes, gatewayVerified, verificationEvidence } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const refund = await Refund.findById(refundId).session(session);
    if (!refund) throw new AppError("Refund not found", 404);
    if (refund.status === "completed") return refund; // idempotent
    if (refund.status !== "processing") {
      throw new AppError(
        `Refund is ${refund.status}, must be processing before completion`,
        409,
      );
    }

    // --- Verification evidence requirements ---
    const isOnlineRefund = refund.method === "original_payment";

    if (isOnlineRefund) {
      // Online refunds require independently verified payment gateway confirmation.
      if (!gatewayVerified) {
        throw new AppError(
          "Online refund requires verified payment gateway confirmation. " +
            "Refund remains in processing state until gateway verification is received.",
          409,
        );
      }
      refund.gatewayVerified = true;
      refund.verificationMethod = "gateway";
      refund.verificationEvidence = `Gateway-verified refund transaction: ${transactionId || referenceNumber || "gateway-reference"}`;
    } else {
      // Manual refunds require documented evidence (completion notes).
      if (!notes || notes.trim().length === 0) {
        throw new AppError(
          "Manual refund requires documented completion evidence (completion notes).",
          400,
        );
      }
      refund.verificationMethod = "manual";
      refund.verificationEvidence = notes.trim();
    }

    refund.verifiedBy = processor?._id;
    refund.verifiedAt = new Date();

    // Atomic transition so two concurrent completions cannot both pass.
    const claimed = await Refund.findOneAndUpdate(
      { _id: refund._id, status: "processing" },
      {
        $set: {
          status: "completed",
          completedAt: new Date(),
          completedBy: processor?._id,
          transactionId: transactionId || refund.transactionId,
          referenceNumber: referenceNumber || refund.referenceNumber,
          completionNotes: notes || refund.completionNotes,
          gatewayVerified: refund.gatewayVerified,
          verificationMethod: refund.verificationMethod,
          verificationEvidence: refund.verificationEvidence,
          verifiedBy: refund.verifiedBy,
          verifiedAt: refund.verifiedAt,
        },
      },
      { returnDocument: "after", session },
    );
    if (!claimed) throw new AppError("Refund was already completed", 409);

    const order = await Order.findById(claimed.order).session(session);
    if (!order) throw new AppError("Order not found", 404);

    const idempotencyKey = `refund-completed:${claimed._id}`;
    const existingTx = await FinancialTransaction.findOne({
      idempotencyKey,
    }).session(session);
    let financialTransaction = existingTx;
    if (!financialTransaction) {
      // Multi-currency immutability: convert using the ORIGINAL exchange rate
      // captured at refund-request time (from the order snapshot), never
      // today's rate.
      const refundExchangeRate =
        Number.isFinite(Number(claimed.exchangeRate)) && Number(claimed.exchangeRate) > 0
          ? Number(claimed.exchangeRate)
          : 1;
      const baseCurrencyAmount = Math.round((claimed.amount / refundExchangeRate) * 100) / 100;
      [financialTransaction] = await FinancialTransaction.create(
        [
          {
            type: "refund",
            amount: claimed.amount,
            currency: claimed.currency || "BDT",
            exchangeRate: refundExchangeRate,
            sourceType: "refund",
            sourceId: claimed._id,
            order: order._id,
            return: claimed.return || undefined,
            warehouse: order.warehouse,
            paymentMethod: claimed.method === "cash" ? "cash" : "other",
            idempotencyKey,
            occurredAt: new Date(),
            description: `Refund for order ${order.orderNumber} (${claimed.method})`,
          },
        ],
        { session },
      );
    }
    if (claimed.return) {
      const returnCase = await Return.findById(claimed.return).session(session);
      if (returnCase) {
        for (const item of returnCase.items || []) {
          if (Array.isArray(item.serialNumbers) && item.serialNumbers.length > 0) {
            const sellable = Number(item.sellableQuantity || 0) > 0;
            if (sellable) {
              await SerializedItem.updateMany(
                { company: order.company, order: order._id, serialNumber: { $in: item.serialNumbers }, status: "available" },
                { $push: { history: { action: "refunded", referenceType: "Refund", referenceId: claimed._id, performedBy: processor._id, note: "Sellable return retained available" } } },
                { session },
              );
            } else {
              await SerializedItem.updateMany(
                { company: order.company, order: order._id, serialNumber: { $in: item.serialNumbers } },
                { $set: { status: "disposed" }, $push: { history: { action: "refunded", referenceType: "Refund", referenceId: claimed._id, performedBy: processor._id, note: "Non-sellable return disposed" } } },
                { session },
              );
            }
          }
        }
      }
      await Return.updateOne(
        { _id: claimed.return },
        {
          $set: {
            refund: claimed._id,
            refundTransactionId: financialTransaction._id,
            refundStatus: "completed",
          },
        },
        { session },
      );
    }

    // Flip order-level payment status once every refund is completed.
    const open = await Refund.countDocuments({
      order: order._id,
      status: { $in: ["requested", "approved", "processing"] },
    }).session(session);
    if (!open) {
      const completedTotal = await totalCompletedRefunded(order._id, session);
      order.paymentStatus =
        completedTotal + 0.001 >= amountPaidForOrder(order)
          ? "refunded"
          : "paid";
      await order.save({ session });
    }

    const reversalCompany = order.company || (await Warehouse.findById(order.warehouse).select("company").session(session))?.company;
    if (reversalCompany) {
      await postOperationalJournal({
        company: reversalCompany,
        currency: claimed.currency || order.currency || "BDT",
        entryNumber: `AUTO-REFUND-${claimed._id}`,
        description: `Refund reversal for ${order.orderNumber}`,
        sourceType: "Refund",
        sourceId: claimed._id,
        sourceEvent: "completed-reversal",
        actor: processor,
        session,
        lines: [
          { account: "salesRevenue", debit: claimed.amount, description: "Sales revenue reversal" },
          { account: "cash", credit: claimed.amount, description: "Refund cash reversal" },
        ],
      });
    }

    try {
      await auditLog({
        user: processor,
        action: "refund.complete",
        entity: "Refund",
        entityId: claimed._id,
        changes: {
          orderNumber: order.orderNumber,
          amount: claimed.amount,
          transactionId,
          status: "completed",
          verificationMethod: refund.verificationMethod,
        },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return claimed;
  });
};

/**
 * Convenience used by the admin API: processing + completion in one step.
 */
export const processRefund = async (
  refundId,
  processor,
  { transactionId, referenceNumber, notes } = {},
  req = null,
) => {
  await startRefundProcessing(
    refundId,
    processor,
    { transactionId, referenceNumber, notes },
    req,
  );
  return completeRefund(
    refundId,
    processor,
    { transactionId, referenceNumber, notes },
    req,
  );
};

export const failRefund = async (
  refundId,
  processor,
  { reason } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const refund = await Refund.findById(refundId).session(session);
    if (!refund) throw new AppError("Refund not found", 404);
    if (refund.status !== "processing")
      throw new AppError(`Refund is ${refund.status}, cannot fail`, 409);
    refund.status = "failed";
    refund.processor = processor?._id;
    refund.processorName = processor?.name;
    refund.processedAt = new Date();
    if (reason) refund.failureReason = reason;
    await refund.save({ session });
    if (refund.return) {
      await Return.updateOne(
        { _id: refund.return },
        { $set: { refundStatus: "failed" } },
        { session },
      );
    }
    try {
      await auditLog({
        user: processor,
        action: "refund.fail",
        entity: "Refund",
        entityId: refund._id,
        changes: { status: "failed", reason },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return refund;
  });
};

export const listRefunds = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) {
    if (!REFUND_STATUSES.includes(q.status))
      throw new AppError("Invalid refund status", 400);
    filter.status = q.status;
  }
  if (q.order) filter.order = q.order;
  if (q.customer) filter.customer = q.customer;
  if (q.search) {
    filter.$or = [
      { orderNumber: { $regex: q.search, $options: "i" } },
      { customerName: { $regex: q.search, $options: "i" } },
    ];
  }
  if (user && user.isEmployee?.() && user.role !== "admin") {
    const assignedWarehouses = (await getAssignedWarehouseIds(user)) || [];
    const orderIds = await Order.find({
      warehouse: { $in: assignedWarehouses },
    }).distinct("_id");
    filter.order = { $in: orderIds };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Refund.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(
        "order",
        "orderNumber paymentStatus orderStatus total warehouse",
      )
      .populate("customer", "name email phone")
      .populate("approver", "name role")
      .populate("processor", "name role"),
    Refund.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getRefund = async (id) => {
  const refund = await Refund.findById(id)
    .populate(
      "order",
      "orderNumber paymentStatus orderStatus total items warehouse",
    )
    .populate("customer", "name email phone")
    .populate("approver", "name role")
    .populate("processor", "name role");
  if (!refund) throw new AppError("Refund not found", 404);
  return refund;
};

export const getRefundCap = async (orderId) => {
  const order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404);
  const breakdown = await checkRefundCap(order, 0, { throwOnExceed: false });
  return {
    orderId,
    orderNumber: order.orderNumber,
    amountPaid: breakdown.amountPaid,
    alreadyRefunded: breakdown.alreadyRefunded,
    remainingRefundable: breakdown.remainingRefundable,
    paymentStatus: order.paymentStatus,
  };
};

export default {
  createRefundRequest,
  approveRefund,
  rejectRefund,
  startRefundProcessing,
  completeRefund,
  processRefund,
  failRefund,
  listRefunds,
  getRefund,
  getRefundCap,
  checkRefundCap,
  amountPaidForOrder,
  returnedItemsValue,
};
