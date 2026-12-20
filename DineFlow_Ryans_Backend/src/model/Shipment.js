import mongoose from "mongoose";

const deliveryAttemptSchema = new mongoose.Schema(
  {
    attemptedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ["attempted", "delivered", "failed", "returned"], required: true },
    note: String,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    recordedByName: String,
    location: String,
  },
  { _id: false }
);

const customerContactLogSchema = new mongoose.Schema(
  {
    outcome: {
      type: String,
      enum: ["resolved", "no-answer", "rescheduled", "waiting-customer"],
      required: true,
    },
    note: { type: String, required: true, trim: true },
    nextFollowUpAt: Date,
    contactedAt: { type: Date, default: Date.now },
    contactedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    contactedByName: String,
  },
  { _id: false }
);

const shipmentSchema = new mongoose.Schema(
  {
    shipmentNumber: { type: String, unique: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    orderNumber: { type: String, index: true },
    courierProvider: { type: mongoose.Schema.Types.ObjectId, ref: "CourierProvider", index: true },
    courierProviderName: String,
    courierReference: { type: String, trim: true, index: true },
    trackingNumber: { type: String, trim: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    status: {
      type: String,
      enum: ["booked", "picked-up", "in-transit", "out-for-delivery", "delivered", "failed-delivery", "cancelled", "returned"],
      default: "booked",
      index: true,
    },
    shippedAt: Date,
    deliveredAt: Date,
    failedAt: Date,
    deliveryAttempts: [deliveryAttemptSchema],
    customerContactStatus: {
      type: String,
      enum: ["needed", "no-answer", "scheduled", "waiting-customer", "resolved"],
      index: true,
    },
    customerContactLogs: { type: [customerContactLogSchema], default: [] },
    // COD tracking
    codAmountExpected: { type: Number, default: 0, min: 0 },
    codAmountCollected: { type: Number, default: 0, min: 0 },
    codSettlementStatus: { type: String, enum: ["pending", "settled", "partial", "failed", "disputed"], default: "pending", index: true },
    codSettlementDate: Date,
    codSettlementReference: { type: String, trim: true },
    // Financial
    shippingCharge: { type: Number, default: 0, min: 0 },
    courierCost: { type: Number, default: 0, min: 0 },
    // Address snapshot
    deliveryAddress: {
      name: String,
      phone: String,
      address: String,
      division: String,
      district: String,
      city: String,
      area: String,
    },
    notes: String,
    failureReason: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: String,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedByName: String,
    // Idempotency
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

shipmentSchema.index({ order: 1, status: 1 });
shipmentSchema.index({ warehouse: 1, status: 1, createdAt: 1 });
shipmentSchema.index({ warehouse: 1, customerContactStatus: 1, updatedAt: -1 });
shipmentSchema.index({ courierProvider: 1, status: 1 });
shipmentSchema.index({ trackingNumber: 1 }, { sparse: true });

export default mongoose.model("Shipment", shipmentSchema);
