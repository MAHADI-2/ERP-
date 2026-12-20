import mongoose from "mongoose";

const refundSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    orderNumber: { type: String, trim: true, index: true },
    // When the refund comes from a return workflow.
    return: { type: mongoose.Schema.Types.ObjectId, ref: "Return", index: true },
    refundTransaction: { type: mongoose.Schema.Types.ObjectId, ref: "FinancialTransaction" },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerName: String,
    customerEmail: String,
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", uppercase: true },
    // Exchange rate snapshot captured from the order at refund-request time
    // (immutable — multi-currency refunds always use the ORIGINAL rate).
    exchangeRate: { type: Number, min: 0 },
    method: {
      type: String,
      enum: ["original_payment", "bank_transfer", "cash", "mobile_banking", "store_credit"],
      default: "original_payment",
    },
    status: {
      type: String,
      enum: ["requested", "approved", "processing", "completed", "rejected", "failed"],
      default: "requested",
      index: true,
    },
    reason: { type: String, trim: true },
    approvalNote: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
    failureReason: { type: String, trim: true },
    processingNotes: { type: String, trim: true },
    completionNotes: { type: String, trim: true },
    approver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approverName: String,
    approvedAt: Date,
    processor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    processorName: String,
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    processedAt: Date,
    completedAt: Date,
    transactionId: String, // external payment gateway refund transaction id
    referenceNumber: { type: String, trim: true, unique: true, sparse: true, index: true },
    idempotencyKey: { type: String, trim: true, unique: true, sparse: true, index: true },
    // Refund completion integrity fields
    gatewayVerified: { type: Boolean, default: false, index: true },
    verificationEvidence: { type: String, trim: true },
    verificationMethod: { type: String, enum: ["gateway", "manual"], trim: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: Date,
    items: [{
      product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
      productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
      name: String,
      sku: String,
      qty: { type: Number, min: 1 },
      unitPrice: { type: Number, min: 0 },
      refundAmount: { type: Number, min: 0 },
    }],
  },
  { timestamps: true }
);

refundSchema.index({ order: 1, status: 1 });
refundSchema.index({ customer: 1, status: 1 });
refundSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model("Refund", refundSchema);
