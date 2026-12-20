import mongoose from "mongoose";

const purchaseRequestItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: String,
    sku: String,
    quantity: { type: Number, required: true, min: 1 },
    expectedPurchasePrice: { type: Number, required: true, min: 0.01 },
    reason: String,
  },
  { _id: false }
);

const purchaseRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, unique: true, index: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    requestedByName: String,
    items: [purchaseRequestItemSchema],
    targetWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    preferredSupplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
    status: {
      type: String,
      enum: ["draft", "submitted", "approved", "rejected"],
      default: "draft",
      index: true,
    },
    submittedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    rejectionReason: String,
    notes: String,
    needsCorrection: { type: Boolean, default: false, index: true },
    correctionReason: String,
    correctionFlaggedAt: Date,
  },
  { timestamps: true }
);

purchaseRequestSchema.index({ requestedBy: 1, status: 1 });
purchaseRequestSchema.index({ targetWarehouse: 1, status: 1 });
purchaseRequestSchema.index({ targetWarehouse: 1, status: 1, submittedAt: 1 });

export default mongoose.model("PurchaseRequest", purchaseRequestSchema);
