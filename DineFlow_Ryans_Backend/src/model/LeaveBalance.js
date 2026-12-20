import mongoose from "mongoose";

const leaveBalanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    year: { type: Number, required: true },
    leaveType: { type: String, enum: ["annual", "sick", "casual"], required: true },
    allocatedDays: { type: Number, required: true, min: 0 },
    usedDays: { type: Number, default: 0, min: 0 },
    configuredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

leaveBalanceSchema.index({ employee: 1, year: 1, leaveType: 1 }, { unique: true });

export default mongoose.model("LeaveBalance", leaveBalanceSchema);
