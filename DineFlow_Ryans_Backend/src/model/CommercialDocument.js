import mongoose from "mongoose";

const itemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
  name: { type: String, required: true, trim: true },
  sku: String,
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  taxAmount: { type: Number, default: 0, min: 0 },
  serialNumbers: [String],
  batchNumber: String,
  lineTotal: { type: Number, required: true, min: 0 },
}, { _id: false });

const commercialDocumentSchema = new mongoose.Schema({
  documentType: { type: String, enum: ["quotation", "direct-invoice"], required: true, index: true },
  documentNumber: { type: String, required: true, unique: true, index: true },
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  customerSnapshot: {
    name: { type: String, required: true, trim: true },
    phone: String,
    email: String,
  },
  items: { type: [itemSchema], required: true, validate: (items) => items.length > 0 },
  currency: { type: String, default: "BDT", uppercase: true },
  subtotal: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  taxAmount: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ["draft", "sent", "accepted", "rejected", "expired", "converted", "issued", "paid", "partial", "cancelled"],
    default: "draft",
    index: true,
  },
  validUntil: Date,
  revisionOf: { type: mongoose.Schema.Types.ObjectId, ref: "CommercialDocument" },
  revisions: [{
    revisionNumber: { type: Number, required: true },
    snapshot: { type: Object, required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  }],
  convertedOrder: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  paymentStatus: { type: String, enum: ["pending", "partial", "paid"], default: "pending" },
  paidAmount: { type: Number, default: 0, min: 0 },
  notes: String,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, unique: true, sparse: true },
}, { timestamps: true });

commercialDocumentSchema.index({ company: 1, documentType: 1, createdAt: -1 });

export default mongoose.model("CommercialDocument", commercialDocumentSchema);
