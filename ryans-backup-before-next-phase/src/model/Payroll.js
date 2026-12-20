import mongoose from "mongoose";

const payrollItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const payrollSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    period: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    currency: { type: String, default: "BDT", uppercase: true, trim: true, required: true },
    basicSalary: { type: Number, required: true, min: 0 },
    allowances: { type: [payrollItemSchema], default: [] },
    deductions: { type: [payrollItemSchema], default: [] },
    grossSalary: { type: Number, required: true, min: 0 },
    totalDeductions: { type: Number, required: true, min: 0 },
    netSalary: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["generated", "paid", "void"], default: "generated", index: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    generatedAt: { type: Date, default: Date.now, required: true },
    journalEntry: { type: mongoose.Schema.Types.ObjectId, ref: "JournalEntry" },
  },
  { timestamps: true },
);

payrollSchema.index({ employee: 1, period: 1 }, { unique: true });
payrollSchema.index({ company: 1, period: 1, status: 1 });

export default mongoose.model("Payroll", payrollSchema);
