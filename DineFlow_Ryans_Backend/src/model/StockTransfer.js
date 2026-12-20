import mongoose from "mongoose";

const stockTransferItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: { type: String, required: true },
    sku: { type: String, trim: true },
    barcode: { type: String, trim: true },
    orderedQuantity: { type: Number, required: true, min: 1 },
    dispatchedQuantity: { type: Number, default: 0, min: 0 },
    receivedQuantity: { type: Number, default: 0, min: 0 },
    damagedQuantity: { type: Number, default: 0, min: 0 },
    // units that never arrived (dispatched - received)
    shortQuantity: { type: Number, default: 0, min: 0 },
    // signed total anomaly: short + damaged (always >= 0)
    discrepancyQuantity: { type: Number, default: 0, min: 0 },
    discrepancyReason: { type: String, trim: true },
    unitCost: { type: Number, default: 0, min: 0 },
    serialNumbers: [String],
  },
  { _id: false }
);

const stockTransferSchema = new mongoose.Schema(
  {
    transferNumber: { type: String, unique: true, index: true },
    fromWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    toWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    items: [stockTransferItemSchema],
    status: {
      type: String,
      enum: ["requested", "approved", "dispatched", "in-transit", "received", "completed", "cancelled"],
      default: "requested",
      index: true,
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestedByName: String,
    requestedAt: { type: Date, default: Date.now },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedByName: String,
    approvedAt: Date,
    dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    dispatchedByName: String,
    dispatchedAt: Date,
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    receivedByName: String,
    receivedAt: Date,
    completedAt: Date,
    notes: { type: String, trim: true },
    discrepancyQuantity: { type: Number, default: 0 },
    discrepancyReason: { type: String, trim: true },
    // full step-by-step audit trail
    history: [
      {
        status: { type: String, required: true },
        note: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        byName: String,
        at: { type: Date, default: Date.now },
      },
    ],
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

stockTransferSchema.index({ fromWarehouse: 1, status: 1 });
stockTransferSchema.index({ toWarehouse: 1, status: 1 });
stockTransferSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model("StockTransfer", stockTransferSchema);
