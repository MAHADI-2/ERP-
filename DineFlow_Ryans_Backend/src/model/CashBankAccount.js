import mongoose from "mongoose";

const cashBankAccountSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["cash", "bank"], required: true, index: true },
    accountNumber: { type: String, trim: true },
    bankName: { type: String, trim: true },
    branchName: { type: String, trim: true },
    currency: { type: String, default: "BDT", uppercase: true },
    openingBalance: { type: Number, default: 0, min: 0 },
    currentBalance: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
    chartOfAccount: { type: mongoose.Schema.Types.ObjectId, ref: "ChartOfAccount", index: true },
  },
  { timestamps: true }
);

cashBankAccountSchema.index({ company: 1, type: 1 });

export default mongoose.model("CashBankAccount", cashBankAccountSchema);
