import mongoose from "mongoose";

const purchaseOrderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: String,
    sku: String,
    orderedQuantity: { type: Number, required: true, min: 1 },
    receivedQuantity: { type: Number, default: 0, min: 0 },
    unitPurchaseCost: { type: Number, required: true, min: 0.01 },
    tax: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, default: 0 },
  },
  { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    poNumber: { type: String, unique: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    items: [purchaseOrderItemSchema],
    subtotal: { type: Number, default: 0, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    shippingCost: { type: Number, default: 0, min: 0 },
    totalPurchaseAmount: { type: Number, default: 0, min: 0 },
    expectedDeliveryDate: Date,
    destinationWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    paymentTerms: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
    purchaseRequest: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseRequest" },
    status: {
      type: String,
      enum: ["draft", "pending-approval", "approved", "sent-to-supplier", "partially-received", "fully-received", "cancelled"],
      default: "draft",
      index: true,
    },
    submittedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    rejectionReason: String,
    sentAt: Date,
    notes: String,
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ supplier: 1, status: 1 });
purchaseOrderSchema.index({ destinationWarehouse: 1, status: 1 });
purchaseOrderSchema.index({ createdBy: 1, status: 1 });

export default mongoose.model("PurchaseOrder", purchaseOrderSchema);
