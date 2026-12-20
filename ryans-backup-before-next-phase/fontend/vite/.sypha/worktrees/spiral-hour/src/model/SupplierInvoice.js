import mongoose from "mongoose";

const supplierInvoiceItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: String,
    sku: String,
    quantity: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, default: 0 },
    receivedQuantity: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const supplierInvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    purchaseOrder: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseOrder" },
    poNumber: String,
    grn: { type: mongoose.Schema.Types.ObjectId, ref: "GoodsReceivedNote" },
    grnNumber: String,
    items: [supplierInvoiceItemSchema],
    subtotal: { type: Number, default: 0, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    shippingCost: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    amountOutstanding: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["draft", "sent", "paid", "partially-paid", "cancelled"],
      default: "draft",
      index: true,
    },
    invoiceDate: { type: Date, default: Date.now },
    dueDate: Date,
    currency: { type: String, default: "BDT", uppercase: true },
    paymentTerms: String,
    notes: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: String,
    // Three-way matching results (PO <-> GRN <-> Invoice)
    matchingResult: {
      poNumber: String,
      grnNumber: String,
      items: [{ product: mongoose.Schema.Types.ObjectId, quantity: Number, unitCost: Number, variances: [String] }],
      poSubtotal: { type: Number, default: 0 },
      invoiceSubtotal: { type: Number, default: 0 },
      totalVariancePct: { type: Number, default: 0 },
      mismatchReasons: [String],
      matched: { type: Boolean, default: true },
    },
    requiresApproval: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

supplierInvoiceSchema.index({ supplier: 1, status: 1 });
supplierInvoiceSchema.index({ purchaseOrder: 1 });
supplierInvoiceSchema.index({ grn: 1 });
supplierInvoiceSchema.index({ dueDate: 1 });

export default mongoose.model("SupplierInvoice", supplierInvoiceSchema);
