import mongoose from "mongoose";

const accountingPeriodSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true }, // e.g. "January 2026"
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ["open", "closed", "reopened"],
      default: "open",
      index: true,
    },
    closedAt: Date,
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    closedByName: String,
    reopenedAt: Date,
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reopenedByName: String,
    closureNote: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

accountingPeriodSchema.index({ company: 1, startDate: 1, endDate: 1 }, { unique: true });
accountingPeriodSchema.index({ company: 1, status: 1 });

export default mongoose.model("AccountingPeriod", accountingPeriodSchema);
