import mongoose from "mongoose";

const grnItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    purchaseOrderItem: { type: mongoose.Schema.Types.ObjectId },
    name: String,
    sku: String,
    orderedQuantity: { type: Number, required: true, min: 1 },
    receivedQuantity: { type: Number, required: true, min: 0 },
    damagedQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    acceptedQuantity: { type: Number, default: 0, min: 0 },
    unitPurchaseCost: { type: Number, required: true, min: 0 },
    serialNumbers: [String],
    batchNumber: String,
    expiryDate: Date,
    manufactureDate: Date,
    supplierReference: String,
    qualityInspection: {
      status: { type: String, enum: ["pending", "passed", "failed"], default: "pending" },
      inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      inspectedAt: Date,
      notes: String,
    },
    lineTotal: { type: Number, default: 0 },
  },
  { _id: false }
);

const goodsReceivedNoteSchema = new mongoose.Schema(
  {
    grnNumber: { type: String, unique: true, index: true },
    purchaseOrder: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseOrder", required: true, index: true },
    poNumber: String,
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    warehouseName: String,
    items: [grnItemSchema],
    totalReceivedQuantity: { type: Number, default: 0, min: 0 },
    totalAcceptedQuantity: { type: Number, default: 0, min: 0 },
    totalDamagedQuantity: { type: Number, default: 0, min: 0 },
    totalRejectedQuantity: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    receivedByName: String,
    receivedAt: Date,
    status: {
      type: String,
      enum: ["draft", "pending-quality-inspection", "completed", "cancelled"],
      default: "draft",
      index: true,
    },
    deliveryDocuments: [String],
    notes: String,
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

goodsReceivedNoteSchema.index({ purchaseOrder: 1, status: 1 });
goodsReceivedNoteSchema.index({ warehouse: 1, status: 1 });
goodsReceivedNoteSchema.index({ warehouse: 1, status: 1, updatedAt: 1 });
goodsReceivedNoteSchema.index({ supplier: 1, status: 1 });

export default mongoose.model("GoodsReceivedNote", goodsReceivedNoteSchema);
