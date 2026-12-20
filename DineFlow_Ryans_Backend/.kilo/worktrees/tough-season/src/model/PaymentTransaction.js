import mongoose from "mongoose";

const paymentTransactionSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    attemptNumber: { type: Number, required: true, min: 1, default: 1 },
    tranId: { type: String, unique: true, sparse: true, index: true },
    valId: { type: String, sparse: true, unique: true },
    method: {
      type: String,
      enum: ["SSLCOMMERZ", "BKASH", "NAGAD", "CARD", "INTERNATIONAL", "COD", "EMI"],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", uppercase: true },
    // Exchange-rate snapshot captured at payment time (immutable).
    originalAmount: { type: Number, min: 0 },
    convertedAmount: { type: Number, min: 0 },
    exchangeRate: { type: Number, min: 0 },
    status: {
      type: String,
      enum: [
        "pending",     // Initiated
        "authorized",  // Authorized by the gateway
        "captured",    // Captured / funds received
        "failed",      // Failed
        "refunded",    // Refunded
        "cancelled",   // Cancelled by user
        "duplicate",   // Duplicate / already-processed attempt
      ],
      default: "pending",
      index: true,
    },
    // Idempotency key per payment attempt - a payment is processed at most once.
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
    cardType: String,
    cardNo: String,
    bankTranId: String,
    storeAmount: String,
    riskLevel: String,
    riskTitle: String,
    gatewayResponse: { type: mongoose.Schema.Types.Mixed },
    // Webhook signature verification (Immutable after first webhook).
    signatureVerified: { type: Boolean, default: false },
    webhookReceivedAt: Date,
    webhookPayload: { type: mongoose.Schema.Types.Mixed },
    validatedAt: Date,
    validatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    collectedAt: Date,
    collectedAmount: { type: Number, min: 0 },
  },
  { timestamps: true }
);

paymentTransactionSchema.index({ order: 1, status: 1 });
paymentTransactionSchema.index({ order: 1, attemptNumber: 1 }, { unique: true });
paymentTransactionSchema.index(
  { order: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["pending", "authorized"] } },
  }
);
paymentTransactionSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("PaymentTransaction", paymentTransactionSchema);
