import mongoose from "mongoose";

const leaveRequestSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch" },
    leaveType: { type: String, enum: ["annual", "sick", "casual", "unpaid"], required: true },
    fromDate: { type: String, required: true },
    toDate: { type: String, required: true },
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    reviewComment: { type: String, trim: true, maxlength: 2000, default: "" },
  },
  { timestamps: true },
);

leaveRequestSchema.index({ employee: 1, fromDate: 1, toDate: 1, status: 1 });
leaveRequestSchema.index({ company: 1, status: 1, createdAt: -1 });

export default mongoose.model("LeaveRequest", leaveRequestSchema);
