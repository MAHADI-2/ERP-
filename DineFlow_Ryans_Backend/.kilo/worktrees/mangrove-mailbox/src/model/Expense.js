import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    category: { type: String, required: true, trim: true, index: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "ExpenseCategory", index: true },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true },
    date: { type: Date, required: true, index: true },
    reference: { type: String, trim: true },
    referenceModel: { type: String, enum: ["Order", null], default: null },
    referenceId: { type: mongoose.Schema.Types.ObjectId, index: true },
    authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorizedByName: String,
    // Branch managers/accountants approve through L1_MAX; Business Owners approve above it.
    status: {
      type: String,
      enum: ["pending-approval", "approved", "rejected", "voided"],
      default: "pending-approval",
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedByName: String,
    approvedAt: Date,
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    rejectedByName: String,
    rejectedAt: Date,
    rejectionReason: String,
    isVoided: { type: Boolean, default: false, index: true },
    voidedAt: Date,
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
  },
  { timestamps: true }
);

expenseSchema.index({ date: -1 });
expenseSchema.index({ company: 1, status: 1, date: -1 });
expenseSchema.index({ category: 1, date: -1 });
expenseSchema.index({ branch: 1, date: -1 });

export default mongoose.model("Expense", expenseSchema);
