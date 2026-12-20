import mongoose from "mongoose";

/**
 * COD SETTLEMENT  (Stage B / B6)
 *
 * One document per shipment/courier remittance. Key invariant:
 *
 *   expected COD = what the customer owes on delivery
 *   courierCollected = what the courier says it collected
 *   courierFee = courier delivery/COD fee deducted from the remittance
 *   settledAmount = cash the company actually received
 *   discrepancy = courierCollected - courierFee - settledAmount
 *
 * status:
 *   pending  -> nothing received yet
 *   partial  -> some cash received, still short
 *   settled  -> cash received covers (courierCollected - courierFee)
 *   disputed -> shortfall / overpayment confirmed and escalated
 *
 * Only transition to "settled" (or a verified partial with an explicit
 * decision) creates the cash-received FinancialTransaction - and exactly once.
 */
const codSettlementSchema = new mongoose.Schema(
  {
    settlementNumber: { type: String, unique: true, index: true },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    orderNumber: { type: String, trim: true, index: true },
    shipment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipment",
      index: true,
    },
    shipmentNumber: { type: String, trim: true },
    courierProvider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CourierProvider",
      index: true,
    },
    courierProviderName: { type: String, trim: true },
    warehouse: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      index: true,
    },
    currency: { type: String, default: "BDT", uppercase: true },

    expectedCod: { type: Number, required: true, min: 0, default: 0 },
    courierCollected: { type: Number, required: true, min: 0, default: 0 },
    courierFee: { type: Number, required: true, min: 0, default: 0 },
    settledAmount: { type: Number, required: true, min: 0, default: 0 },
    discrepancy: { type: Number, default: 0 }, // collected - fee - settled (signed)

    status: {
      type: String,
      enum: ["pending", "partial", "settled", "disputed"],
      default: "pending",
      index: true,
    },

    settlementDate: Date,
    settlementReference: { type: String, trim: true },
    notes: { type: String, trim: true },
    discrepancyReason: { type: String, trim: true },

    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    receivedByName: String,
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedByName: String,
    verifiedAt: Date,
    financialTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FinancialTransaction",
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: String,
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true, collection: "codSettlements" },
);

codSettlementSchema.index({ status: 1, createdAt: -1 });
codSettlementSchema.index({ courierProvider: 1, status: 1 });
codSettlementSchema.index({ order: 1, createdAt: -1 });

export default mongoose.model("CodSettlement", codSettlementSchema);
