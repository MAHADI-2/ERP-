import mongoose from "mongoose";
import CodSettlement from "../model/CodSettlement.js";
import Shipment from "../model/Shipment.js";
import Order from "../model/Order.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { auditLog } from "../utils/auditLogger.js";
import {
  getAssignedWarehouseIds,
  assertWarehouseAccess,
} from "../utils/employeeRegionAccess.js";
import { postDeliveredOrderJournal } from "../utils/operationalJournalPosting.js";

/**
 * COD SETTLEMENT WORKFLOW  (Stage B / B6)
 *
 * expected COD      = shipment.codAmountExpected (defaults to order.total)
 * courierCollected  = what the courier reports it collected from the customer
 * courierFee        = courier fee deducted before remittance
 * settledAmount     = cash actually received by the company
 * discrepancy       = courierCollected - courierFee - settledAmount
 *
 * status: pending | partial | settled | disputed
 *
 * Rules:
 *  - A delivered order does NOT mean money received.
 *  - The cash-received FinancialTransaction (type cod_collection) is created
 *    only when the settlement is verified, exactly once (unique idempotencyKey
 *    + atomic status claim).
 *  - Multiple settlements per shipment are allowed (partial payments); each
 *    verified settlement writes its own ledger entry keyed by settlement id.
 *  - Overpayments / shortfalls are recorded as a discrepancy, never silently
 *    dropped.
 */

const money = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
};

const settlementNo = () =>
  "COD-" +
  Date.now().toString(36).toUpperCase() +
  Math.random().toString(36).slice(2, 5).toUpperCase();

const sumVerified = async (filter, session) => {
  const rows = await CodSettlement.aggregate(
    [
      { $match: { ...filter, status: "settled" } },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $convert: {
                input: "$settledAmount",
                to: "double",
                onError: 0,
                onNull: 0,
              },
            },
          },
        },
      },
    ],
    { session: session || undefined },
  );
  return rows[0]?.total || 0;
};

const accessFilter = async (user) => {
  if (!user || user.role === "admin") return {};
  const ids = (await getAssignedWarehouseIds(user)) || [];
  return { warehouse: { $in: ids } };
};

/**
 * Creates (or returns the existing) COD settlement for a shipment/order.
 */
export const createSettlement = async (body, actor, req = null) => {
  const {
    orderId,
    shipmentId,
    courierCollected,
    courierFee,
    expectedCod,
    settlementReference,
    notes,
    idempotencyKey,
  } = body;

  return withTransaction(async (session) => {
    const key = String(idempotencyKey || "").trim();
    if (key) {
      const existing = await CodSettlement.findOne({
        idempotencyKey: key,
      }).session(session);
      if (existing) return existing;
    }

    let shipment = null;
    let order = null;
    if (shipmentId)
      shipment = await Shipment.findById(shipmentId).session(session);
    if (orderId) order = await Order.findById(orderId).session(session);
    if (shipment && !order)
      order = await Order.findById(shipment.order).session(session);
    if (!order) throw new AppError("Order (or shipment) is required", 400);
    if (!shipment)
      shipment = await Shipment.findOne({ order: order._id }).session(session);

    if (actor.role !== "admin") {
      await assertWarehouseAccess(actor, order.warehouse, session);
    }
    if (order.paymentMethod !== "COD") {
      throw new AppError("Only COD orders have a courier cash settlement", 400);
    }
    if (order.orderStatus !== "delivered") {
      throw new AppError("COD can only be settled for delivered orders", 409);
    }

    const expected =
      money(expectedCod ?? shipment?.codAmountExpected ?? order.total) ?? 0;
    const collected = money(courierCollected ?? expected) ?? 0;
    const fee = money(courierFee ?? shipment?.courierCost ?? 0) ?? 0;
    if (collected < 0 || fee < 0 || expected < 0) {
      throw new AppError("COD amounts must be non-negative numbers", 400);
    }
    if (collected > expected + 0.01) {
      throw new AppError(
        `Courier collected ${collected} which exceeds the expected COD ${expected}`,
        400,
      );
    }

    const created = await CodSettlement.create(
      [
        {
          settlementNumber: settlementNo(),
          order: order._id,
          orderNumber: order.orderNumber,
          shipment: shipment?._id,
          shipmentNumber: shipment?.shipmentNumber,
          courierProvider: shipment?.courierProvider,
          courierProviderName: shipment?.courierProviderName,
          warehouse: order.warehouse,
          expectedCod: expected,
          courierCollected: collected,
          courierFee: fee,
          settledAmount: 0,
          discrepancy: collected - fee,
          status: "pending",
          settlementReference,
          notes,
          createdBy: actor._id,
          createdByName: actor.name,
          idempotencyKey:
            key || `cod-settlement-create:${order._id}:${Date.now()}`,
        },
      ],
      { session },
    );

    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          courierFee: fee,
          codSettlementStatus:
            order.codSettlementStatus === "settled" ? "settled" : "pending",
        },
      },
      { session },
    );

    try {
      await auditLog({
        user: actor,
        action: "cod-settlement.create",
        entity: "CodSettlement",
        entityId: created[0]._id,
        changes: { orderNumber: order.orderNumber, expected, collected, fee },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return created[0];
  });
};

/**
 * Records the cash actually received and decides the settlement status.
 * Does NOT create the financial record - verification does that.
 */
export const recordRemittance = async (
  id,
  {
    settledAmount,
    settlementReference,
    settlementDate,
    discrepancyReason,
    notes,
  },
  actor,
  req = null,
) => {
  return withTransaction(async (session) => {
    const settlement = await CodSettlement.findById(id).session(session);
    if (!settlement) throw new AppError("COD settlement not found", 404);
    if (actor.role !== "admin")
      await assertWarehouseAccess(actor, settlement.warehouse, session);
    if (["settled", "disputed"].includes(settlement.status)) {
      throw new AppError(`Settlement is already ${settlement.status}`, 409);
    }

    const received = money(settledAmount);
    if (received === null || received < 0)
      throw new AppError("Settled amount must be a non-negative number", 400);

    // Cumulative across settlements for the same shipment/order.
    const already = await sumVerified({ order: settlement.order }, session);
    const cumulative = Math.round((already + received) * 100) / 100;
    if (cumulative > settlement.courierCollected + 0.01) {
      throw new AppError(
        `Settled amount ${cumulative} exceeds what the courier collected (${settlement.courierCollected})`,
        400,
      );
    }

    const netDue =
      Math.round((settlement.courierCollected - settlement.courierFee) * 100) /
      100;
    const discrepancy = Math.round((netDue - cumulative) * 100) / 100;

    settlement.settledAmount = received;
    settlement.discrepancy = discrepancy;
    settlement.settlementReference =
      settlementReference || settlement.settlementReference;
    settlement.settlementDate = settlementDate
      ? new Date(settlementDate)
      : new Date();
    if (notes) settlement.notes = notes;
    if (discrepancyReason) settlement.discrepancyReason = discrepancyReason;

    if (cumulative >= netDue - 0.01) settlement.status = "settled";
    else if (cumulative > 0) settlement.status = "partial";
    else settlement.status = "pending";

    await settlement.save({ session });
    await syncShipmentAndOrder(session, settlement);

    try {
      await auditLog({
        user: actor,
        action: "cod-settlement.remittance",
        entity: "CodSettlement",
        entityId: settlement._id,
        changes: {
          received,
          cumulative,
          discrepancy,
          status: settlement.status,
        },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return settlement;
  });
};

const syncShipmentAndOrder = async (session, settlement) => {
  const totals = await CodSettlement.aggregate(
    [
      { $match: { order: settlement.order } },
      {
        $group: {
          _id: null,
          received: {
            $sum: {
              $cond: [
                { $eq: ["$status", "settled"] },
                {
                  $convert: {
                    input: "$settledAmount",
                    to: "double",
                    onError: 0,
                    onNull: 0,
                  },
                },
                0,
              ],
            },
          },
          anyPartial: {
            $max: { $cond: [{ $eq: ["$status", "partial"] }, 1, 0] },
          },
          anyDisputed: {
            $max: { $cond: [{ $eq: ["$status", "disputed"] }, 1, 0] },
          },
        },
      },
    ],
    { session },
  );
  const agg = totals[0] || { received: 0, anyPartial: 0, anyDisputed: 0 };

  const order = await Order.findById(settlement.order).session(session);
  if (!order) return;
  const netDue =
    Math.round((settlement.courierCollected - settlement.courierFee) * 100) /
    100;

  let orderStatus = "pending";
  if (agg.received >= netDue - 0.01) orderStatus = "settled";
  else if (agg.anyPartial || agg.received > 0) orderStatus = "partial";
  if (agg.anyDisputed && orderStatus !== "settled") orderStatus = "disputed";

  order.codSettlementStatus = orderStatus;
  order.codSettledAmount = Math.round(agg.received * 100) / 100;
  order.courierFee = settlement.courierFee;
  // Money is only "paid" once the courier settlement is fully verified.
  if (orderStatus === "settled") {
    order.paymentStatus = "paid";
    order.codPaymentCollected = true;
    order.codPaymentCollectedAt = new Date();
    order.codPaymentCollectedAmount = Math.round(agg.received * 100) / 100;
    order.codSettledAt = new Date();
  } else if (order.paymentStatus === "paid" && order.paymentMethod === "COD") {
    // never downgrade a manually settled order
  }
  await order.save({ session });

  if (settlement.shipment) {
    const shipmentStatus =
      orderStatus === "settled"
        ? "settled"
        : orderStatus === "disputed"
          ? "disputed"
          : orderStatus === "partial"
            ? "partial"
            : "pending";
    await Shipment.updateOne(
      { _id: settlement.shipment },
      {
        $set: {
          codAmountCollected: Math.round(agg.received * 100) / 100,
          codSettlementStatus: shipmentStatus,
          codSettlementDate: settlement.settlementDate,
          codSettlementReference: settlement.settlementReference,
        },
      },
      { session },
    );
  }
  return orderStatus;
};

/**
 * Verifies a settlement: creates the cash-received ledger entry exactly once.
 * Call after recordRemittance (status settled/partial).
 */
export const verifySettlement = async (
  id,
  verifier,
  { force = false, discrepancyReason } = {},
  req = null,
) => {
  return withTransaction(async (session) => {
    const settlement = await CodSettlement.findById(id).session(session);
    if (!settlement) throw new AppError("COD settlement not found", 404);
    if (verifier.role !== "admin")
      await assertWarehouseAccess(verifier, settlement.warehouse, session);
    if (settlement.verifiedAt && settlement.financialTransaction) {
      return settlement; // already verified - idempotent
    }
    if (settlement.status === "pending") {
      throw new AppError(
        "Record the remitted amount before verifying the settlement",
        409,
      );
    }
    if (settlement.status === "disputed" && !force) {
      throw new AppError(
        "Settlement is disputed; resolve the discrepancy first",
        409,
      );
    }

    const idempotencyKey = `cod-settlement:${settlement._id}`;
    let tx = await FinancialTransaction.findOne({ idempotencyKey }).session(
      session,
    );
    if (!tx) {
      const created = await FinancialTransaction.create(
        [
          {
            type: "cod_collection",
            amount: settlement.settledAmount,
            currency: settlement.currency || "BDT",
            paymentMethod: "cod",
            paymentStatus: "verified",
            sourceType: "cod_settlement",
            sourceId: settlement._id,
            order: settlement.order,
            shipment: settlement.shipment || undefined,
            warehouse: settlement.warehouse,
            courierProvider: settlement.courierProvider || undefined,
            referenceNumber: settlement.settlementReference,
            occurredAt: settlement.settlementDate || new Date(),
            idempotencyKey,
            description: `COD cash received for ${settlement.orderNumber} (${settlement.settlementNumber})`,
          },
        ],
        { session },
      );
      tx = created[0];
    } else if (tx.paymentStatus !== "verified") {
      tx.paymentStatus = "verified";
      await tx.save({ session });
    }

    settlement.verifiedBy = verifier._id;
    settlement.verifiedByName = verifier.name;
    settlement.verifiedAt = new Date();
    settlement.financialTransaction = tx._id;
    if (discrepancyReason) settlement.discrepancyReason = discrepancyReason;
    await settlement.save({ session });
    await syncShipmentAndOrder(session, settlement);
    const settledOrder = await Order.findById(settlement.order).session(session);
    if (settledOrder?.orderStatus === "delivered" && ["paid", "collected"].includes(settledOrder.paymentStatus)) {
      await postDeliveredOrderJournal({ order: settledOrder, actor: verifier, session });
    }

    try {
      await auditLog({
        user: verifier,
        action: "cod-settlement.verify",
        entity: "CodSettlement",
        entityId: settlement._id,
        changes: {
          amount: settlement.settledAmount,
          status: settlement.status,
          financialTransaction: tx._id,
        },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return settlement;
  });
};

export const disputeSettlement = async (
  id,
  actor,
  { reason } = {},
  req = null,
) => {
  if (!String(reason || "").trim())
    throw new AppError("A discrepancy reason is required", 400);
  return withTransaction(async (session) => {
    const settlement = await CodSettlement.findById(id).session(session);
    if (!settlement) throw new AppError("COD settlement not found", 404);
    if (actor.role !== "admin")
      await assertWarehouseAccess(actor, settlement.warehouse, session);
    if (settlement.status === "settled")
      throw new AppError("A settled settlement cannot be disputed", 409);

    settlement.status = "disputed";
    settlement.discrepancyReason = reason;
    await settlement.save({ session });
    await syncShipmentAndOrder(session, settlement);
    try {
      await auditLog({
        user: actor,
        action: "cod-settlement.dispute",
        entity: "CodSettlement",
        entityId: settlement._id,
        changes: { reason },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return settlement;
  });
};

export const listSettlements = async (q = {}, user = null) => {
  const filter = { ...(await accessFilter(user)) };
  if (q.status) filter.status = q.status;
  if (q.courierProvider) filter.courierProvider = q.courierProvider;
  if (q.order) filter.order = q.order;
  if (q.search) {
    filter.$or = [
      { settlementNumber: { $regex: q.search, $options: "i" } },
      { orderNumber: { $regex: q.search, $options: "i" } },
      { settlementReference: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    CodSettlement.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("order", "orderNumber total paymentStatus orderStatus")
      .populate("courierProvider", "name"),
    CodSettlement.countDocuments(filter),
  ]);

  const summaryAgg = await CodSettlement.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        expected: {
          $sum: {
            $convert: {
              input: "$expectedCod",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        collected: {
          $sum: {
            $convert: {
              input: "$courierCollected",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        fees: {
          $sum: {
            $convert: {
              input: "$courierFee",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        settled: {
          $sum: {
            $convert: {
              input: "$settledAmount",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  return {
    items,
    total,
    page,
    pages: Math.ceil(total / limit),
    summary: summaryAgg[0] || {
      expected: 0,
      collected: 0,
      fees: 0,
      settled: 0,
      count: 0,
    },
  };
};

export const getSettlement = async (id, user) => {
  const settlement = await CodSettlement.findById(id)
    .populate(
      "order",
      "orderNumber total paymentMethod paymentStatus orderStatus shippingAddress",
    )
    .populate(
      "shipment",
      "shipmentNumber trackingNumber courierProviderName status",
    )
    .populate("courierProvider", "name");
  if (!settlement) throw new AppError("COD settlement not found", 404);
  if (user && user.role !== "admin") {
    const ids = (await getAssignedWarehouseIds(user)) || [];
    if (!ids.some((wid) => String(wid) === String(settlement.warehouse))) {
      throw new AppError("Not authorized for this settlement", 403);
    }
  }
  return settlement;
};

/**
 * Delivered COD orders/shipments that still have no settlement document.
 * Used by the admin page as a work queue.
 */
export const listPendingCod = async (q = {}, user = null) => {
  const filter = {
    ...(await accessFilter(user)),
    paymentMethod: "COD",
    orderStatus: "delivered",
  };
  if (q.search) filter.orderNumber = { $regex: q.search, $options: "i" };
  const orders = await Order.find(filter)
    .sort({ deliveredAt: -1 })
    .limit(200)
    .lean();
  const settledOrderIds = await CodSettlement.distinct("order", {
    order: { $in: orders.map((o) => o._id) },
  });
  const settled = new Set(settledOrderIds.map(String));
  const pending = orders
    .filter((o) => !settled.has(String(o._id)))
    .map((o) => ({
      orderId: o._id,
      orderNumber: o.orderNumber,
      total: o.total,
      deliveredAt: o.deliveredAt,
      paymentStatus: o.paymentStatus,
      warehouse: o.warehouse,
      customer: o.shippingAddress?.name,
    }));
  return { items: pending, total: pending.length };
};

/**
 * Minimal CSV parser (no external dependency). Handles quoted fields and
 * embedded commas/newlines within quotes.
 */
const parseCsvLine = (line) => {
  const fields = [];
  let i = 0;
  let cur = "";
  let inQuotes = false;
  while (i < line.length) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cur += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      fields.push(cur);
      cur = "";
      i++;
      continue;
    }
    cur += ch;
    i++;
  }
  fields.push(cur);
  return fields;
};

const parseCsv = (text) => {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (vals[idx] || "").trim();
    });
    return obj;
  });
  return { headers, rows };
};

/**
 * Reconcile a courier COD settlement file (CSV) against delivered COD orders.
 *
 * For each row: orderNumber, courierCollected, courierFee, [settlementReference].
 *  - order not found / not a delivered COD order   -> unmatched (exception)
 *  - |(collected - fee) - expected| <= tolerance   -> matched  (settled)
 *  - otherwise                                     -> disputed (exception)
 *
 * Unmatched and disputed rows are returned as exceptions for the Business Owner
 * to review. Matched settlements are created/updated and marked "settled".
 * Everything is idempotent per order (re-running reconciles the same rows).
 */
export const reconcileCodSettlements = async (
  { rows, actor, tolerance = 0.01, req = null },
  session = null
) => {
  return withTransaction(async (txSession) => {
    const tol = Number(tolerance);
    if (!Number.isFinite(tol) || tol < 0) throw new AppError("Tolerance must be a non-negative number", 400);

    const results = {
      matched: 0,
      unmatched: 0,
      disputed: 0,
      processed: 0,
      exceptions: [],
    };

    for (const row of rows) {
      const orderNumber = String(row.orderNumber || "").trim();
      const collected = Number(row.courierCollected);
      const fee = Number(row.courierFee);
      const reference = String(row.settlementReference || "").trim();

      if (!orderNumber || !Number.isFinite(collected) || !Number.isFinite(fee) || collected < 0 || fee < 0) {
        results.unmatched += 1;
        results.exceptions.push({ orderNumber, reason: "invalid row", row });
        continue;
      }

      const order = await Order.findOne({
        orderNumber,
        paymentMethod: "COD",
        orderStatus: "delivered",
      }).session(txSession);
      if (!order) {
        results.unmatched += 1;
        results.exceptions.push({ orderNumber, reason: "no delivered COD order found", row });
        continue;
      }

      const expected = Number(order.total || 0);
      const netDue = Math.round((collected - fee) * 100) / 100;
      const discrepancy = Math.round((netDue - expected) * 100) / 100;
      const matched = Math.abs(discrepancy) <= tol;

      let settlement = await CodSettlement.findOne({ order: order._id }).sort({ createdAt: -1 }).session(txSession);
      if (!settlement) {
        const created = await CodSettlement.create([
          {
            settlementNumber: settlementNo(),
            order: order._id,
            orderNumber: order.orderNumber,
            warehouse: order.warehouse,
            expectedCod: expected,
            courierCollected: collected,
            courierFee: fee,
            settledAmount: matched ? expected : 0,
            discrepancy,
            status: matched ? "settled" : "disputed",
            settlementReference: reference || null,
            createdBy: actor._id,
            createdByName: actor.name,
            idempotencyKey: `cod-reconcile:${order._id}:${Date.now()}`,
          },
        ], { session: txSession });
        settlement = created[0];
      } else {
        settlement.courierCollected = collected;
        settlement.courierFee = fee;
        settlement.discrepancy = discrepancy;
        settlement.status = matched ? "settled" : "disputed";
        if (matched) settlement.settledAmount = expected;
        settlement.settlementReference = reference || settlement.settlementReference;
        await settlement.save({ session: txSession });
      }

      if (matched) results.matched += 1;
      else {
        results.disputed += 1;
        results.exceptions.push({
          orderNumber,
          reason: "COD mismatch",
          expected,
          collected,
          fee,
          discrepancy,
        });
      }
      results.processed += 1;
    }

    try {
      await auditLog({
        user: actor,
        action: "cod-settlement.reconcile",
        entity: "CodSettlement",
        entityId: null,
        changes: { matched: results.matched, unmatched: results.unmatched, disputed: results.disputed },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return results;
  }, session);
};

export default {
  createSettlement,
  recordRemittance,
  verifySettlement,
  disputeSettlement,
  listSettlements,
  getSettlement,
  listPendingCod,
  reconcileCodSettlements,
};

export { parseCsv };
