import mongoose from "mongoose";

const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    previousQuantity: { type: Number, required: true },
    changedQuantity: { type: Number, required: true },
    newQuantity: { type: Number, required: true },
    unitCost: { type: Number, min: 0 },
    operation: {
      type: String,
      enum: [
        "stock-in",
        "stock-out",
        "stock-transfer",
        "stock-adjustment",
        "reserve",
        "release",
        "damaged",
        "returned",
        "order-reserve",
        "order-release",
        "order-finalize",
        "transfer-dispatch",
        "transfer-receive",
        "transfer-discrepancy",
        "production-consume",
        "production-produce",
        "production-scrap",
      ],
      required: true,
      index: true,
    },
    referenceType: {
      type: String,
      enum: ["order", "transfer", "adjustment", "purchase", "manual", "production-order", null],
      default: null,
    },
    referenceId: { type: mongoose.Schema.Types.ObjectId, index: true },
    idempotencyKey: { type: String, trim: true, unique: true, sparse: true },
    referenceNumber: { type: String, trim: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    employeeName: String,
    reason: { type: String, trim: true },
    timestamp: { type: Date, default: Date.now, index: true },
    // Transfer discrepancy tracking
    discrepancyQuantity: { type: Number, default: 0, min: 0 },
    discrepancyReason: String,
    // Batch tracking
    batchNumber: String,
    expiryDate: Date,
  },
  { timestamps: true }
);

stockMovementSchema.index({ product: 1, warehouse: 1, timestamp: -1 });
stockMovementSchema.index({ operation: 1, timestamp: -1 });

export default mongoose.model("StockMovement", stockMovementSchema);
