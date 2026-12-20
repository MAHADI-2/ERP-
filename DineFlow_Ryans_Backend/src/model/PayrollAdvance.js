import mongoose from "mongoose";

const payrollAdvanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, default: "BDT", uppercase: true, trim: true, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 2000 },
    recoveryPeriod: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    status: {
      type: String,
      enum: ["pending-manager", "pending-admin", "pending-accountant", "paid", "rejected"],
      default: "pending-admin",
      index: true,
    },
    managerForwardedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    managerForwardedAt: Date,
    managerComment: { type: String, trim: true, maxlength: 2000, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    adminComment: { type: String, trim: true, maxlength: 2000, default: "" },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    rejectedAt: Date,
    rejectionReason: { type: String, trim: true, maxlength: 2000 },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    paidAt: Date,
    paidAmount: { type: Number, min: 0 },
    paymentReference: { type: String, trim: true, maxlength: 120 },
    reservedAmount: { type: Number, min: 0, default: 0 },
    repaidAmount: { type: Number, min: 0, default: 0 },
    journalEntry: { type: mongoose.Schema.Types.ObjectId, ref: "JournalEntry" },
  },
  { timestamps: true },
);

payrollAdvanceSchema.index({ company: 1, status: 1, createdAt: -1 });
payrollAdvanceSchema.index({ employee: 1, recoveryPeriod: 1, status: 1 });
payrollAdvanceSchema.index({ manager: 1, status: 1, createdAt: -1 });

export default mongoose.model("PayrollAdvance", payrollAdvanceSchema);
