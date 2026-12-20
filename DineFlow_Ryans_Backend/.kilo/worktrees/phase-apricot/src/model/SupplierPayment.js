import mongoose from "mongoose";

const supplierPaymentSchema = new mongoose.Schema(
  {
    paymentNumber: { type: String, unique: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    purchaseOrder: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseOrder" },
    poNumber: String,
    amount: { type: Number, required: true, min: 0 },
    paymentDate: { type: Date, required: true, index: true },
    paymentMethod: { type: String, enum: ["cash", "bank-transfer", "mobile-banking", "check", "other"], default: "bank-transfer" },
    referenceNumber: String,
    notes: String,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    recordedByName: String,
  },
  { timestamps: true }
);

supplierPaymentSchema.index({ supplier: 1, paymentDate: -1 });
supplierPaymentSchema.index({ purchaseOrder: 1 });

export default mongoose.model("SupplierPayment", supplierPaymentSchema);
