import mongoose from "mongoose";

const chartOfAccountSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["asset", "liability", "equity", "revenue", "expense"],
      required: true,
      index: true,
    },
    subtype: { type: String, trim: true },
    currency: { type: String, default: "BDT", uppercase: true, trim: true, required: true },
    parentAccount: { type: mongoose.Schema.Types.ObjectId, ref: "ChartOfAccount", index: true },
    description: { type: String, default: "", trim: true },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    openingBalance: { type: Number, default: 0, set: (value) => Math.round(Number(value) * 100) / 100 },
    openingBalanceDate: Date,
  },
  { timestamps: true }
);

chartOfAccountSchema.index({ company: 1, code: 1 }, { unique: true });
chartOfAccountSchema.index({ company: 1, type: 1 });

export default mongoose.model("ChartOfAccount", chartOfAccountSchema);
