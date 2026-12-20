import mongoose from "mongoose";

const serializedItemSchema = new mongoose.Schema({
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
  productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
  serialNumber: { type: String, required: true, trim: true },
  imei: { type: String, trim: true, index: true },
  status: {
    type: String,
    enum: ["received", "available", "reserved", "sold", "returned", "in-repair", "disposed"],
    default: "received",
    index: true,
  },
  batchNumber: String,
  grn: { type: mongoose.Schema.Types.ObjectId, ref: "GoodsReceivedNote" },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: "CommercialDocument" },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  warranty: { type: mongoose.Schema.Types.ObjectId, ref: "Warranty" },
  history: [{
    action: { type: String, required: true },
    fromWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" },
    toWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" },
    referenceType: String,
    referenceId: mongoose.Schema.Types.ObjectId,
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    performedAt: { type: Date, default: Date.now },
    note: String,
  }],
}, { timestamps: true });

serializedItemSchema.index({ serialNumber: 1, company: 1 }, { unique: true });
serializedItemSchema.index({ imei: 1, company: 1 }, { unique: true, sparse: true });
serializedItemSchema.index({ company: 1, warehouse: 1, product: 1, status: 1 });

export default mongoose.model("SerializedItem", serializedItemSchema);
