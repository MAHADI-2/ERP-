import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch" },
    workDate: { type: String, required: true },
    checkInAt: Date,
    checkOutAt: Date,
    checkInNote: { type: String, trim: true },
    checkOutNote: { type: String, trim: true },
    status: { type: String, enum: ["present", "late", "early-left", "absent", "on-leave"], default: "present", index: true },
    lateMinutes: { type: Number, min: 0, default: 0 },
    earlyLeaveMinutes: { type: Number, min: 0, default: 0 },
    absenceReason: { type: String, trim: true },
    leaveRequest: { type: mongoose.Schema.Types.ObjectId, ref: "LeaveRequest" },
  },
  { timestamps: true },
);

attendanceSchema.index({ employee: 1, workDate: 1 }, { unique: true });
attendanceSchema.index({ company: 1, workDate: 1, employee: 1 });

export default mongoose.model("Attendance", attendanceSchema);
