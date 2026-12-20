import mongoose from "mongoose";

const financialTransactionSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    type: {
      type: String,
      enum: [
        "sale",
        "payment_collection",
        "refund",
        "return",
        "expense",
        "expense_reversal",
        "settlement_adjustment",
        "cod_collection",
        "courier_settlement",
        "supplier_payment",
        "customer_payment",
      ],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", required: true },
    // Exchange rate snapshot used for conversion (immutable).
    exchangeRate: { type: Number, min: 0 },
    paymentMethod: {
      type: String,
      enum: ["cash", "cod", "bank-transfer", "mobile-banking", "check", "other", "sslcommerz", "emi"],
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "verified", "failed", "reversed"],
      default: "pending",
      index: true,
    },
    occurredAt: { type: Date, default: Date.now, required: true, index: true },
    sourceType: { type: String, required: true, index: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", index: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentTransaction" },
    expense: { type: mongoose.Schema.Types.ObjectId, ref: "Expense" },
    return: { type: mongoose.Schema.Types.ObjectId, ref: "Return" },
    shipment: { type: mongoose.Schema.Types.ObjectId, ref: "Shipment" },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    courierProvider: { type: mongoose.Schema.Types.ObjectId, ref: "CourierProvider", index: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    idempotencyKey: { type: String, required: true, unique: true },
    description: { type: String, trim: true },
    referenceNumber: { type: String, trim: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: Date,
    runningBalance: { type: Number, default: 0 },
  },
  { timestamps: true, collection: "financialTransactions" }
);

financialTransactionSchema.index({ sourceType: 1, sourceId: 1 });
financialTransactionSchema.index({ type: 1, occurredAt: -1 });
financialTransactionSchema.index({ customer: 1, occurredAt: -1 });
financialTransactionSchema.index({ supplier: 1, occurredAt: -1 });
financialTransactionSchema.index({ courierProvider: 1, occurredAt: -1 });
financialTransactionSchema.index({ branch: 1, occurredAt: -1 });
financialTransactionSchema.index({ paymentMethod: 1, occurredAt: -1 });
financialTransactionSchema.index({ paymentStatus: 1, occurredAt: -1 });

export default mongoose.model("FinancialTransaction", financialTransactionSchema);
