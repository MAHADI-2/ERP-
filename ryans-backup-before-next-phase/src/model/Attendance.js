import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch" },
    workDate: { type: String, required: true },
    checkInAt: { type: Date, required: true },
    checkOutAt: Date,
    checkInNote: { type: String, trim: true },
    checkOutNote: { type: String, trim: true },
  },
  { timestamps: true },
);

attendanceSchema.index({ employee: 1, workDate: 1 }, { unique: true });
attendanceSchema.index({ company: 1, workDate: 1, employee: 1 });

export default mongoose.model("Attendance", attendanceSchema);
