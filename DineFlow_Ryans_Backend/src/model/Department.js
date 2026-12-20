import mongoose from "mongoose";

const departmentSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    description: { type: String, default: "", trim: true },
    head: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

departmentSchema.index({ company: 1, code: 1 }, { unique: true });
departmentSchema.index({ company: 1, isActive: 1 });

export default mongoose.model("Department", departmentSchema);
