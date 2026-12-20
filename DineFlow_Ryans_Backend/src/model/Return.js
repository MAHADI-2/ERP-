import mongoose from "mongoose";

const returnItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    purchaseCost: { type: Number, required: true, min: 0 },
    // Quality inspection results per item
    sellableQuantity: { type: Number, default: 0, min: 0 },
    damagedQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    inspectionNotes: { type: String, default: "" },
    serialNumbers: [String],
  },
  { _id: false }
);

const returnStatusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: String,
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorName: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const returnSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    idempotencyKey: { type: String, required: true, trim: true },
    items: { type: [returnItemSchema], required: true },
    reason: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    images: [{ type: String }],
    status: {
      type: String,
      enum: [
        "requested",
        "under-review",
        "approved",
        "rejected",
        "pickup-scheduled",
        "received",
        "quality-inspection",
        "resolved",
        "closed",
      ],
      default: "requested",
      index: true,
    },
    resolution: {
      type: String,
      enum: ["refund", "replacement", "exchange", "store-credit", null],
      default: null,
    },
    refundAmount: { type: Number, default: 0, min: 0 },
    refund: { type: mongoose.Schema.Types.ObjectId, ref: "Refund" },
    refundStatus: {
      type: String,
      enum: ["requested", "approved", "processing", "completed", "rejected", "failed", null],
      default: null,
    },
    refundTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: "FinancialTransaction" },
    // Exchange / replacement: links the return to its replacement order.
    replacementOrder: { type: mongoose.Schema.Types.ObjectId, ref: "Order", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" },
    // Return window
    returnWindowDays: { type: Number, default: 7 },
    returnDeadline: { type: Date },
    requestedAt: { type: Date, default: Date.now, required: true },
    resolvedAt: Date,
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    statusHistory: [returnStatusHistorySchema],
    // Quality inspection
    inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    inspectedAt: Date,
    inspectionNotes: { type: String, default: "" },
    totalSellableQuantity: { type: Number, default: 0, min: 0 },
    totalDamagedQuantity: { type: Number, default: 0, min: 0 },
    totalRejectedQuantity: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: "returns" }
);

returnSchema.index({ order: 1, createdAt: -1 });
returnSchema.index({ status: 1, createdAt: -1 });
returnSchema.index({ warehouse: 1, status: 1, updatedAt: 1 });
returnSchema.index({ order: 1, status: 1, updatedAt: 1 });
returnSchema.index({ customer: 1, idempotencyKey: 1 }, { unique: true });

export default mongoose.model("Return", returnSchema);
