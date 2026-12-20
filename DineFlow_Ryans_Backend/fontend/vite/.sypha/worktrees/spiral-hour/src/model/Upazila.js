import mongoose from "mongoose";

const upazilaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, sparse: true, trim: true, uppercase: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", required: true, index: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

upazilaSchema.index({ name: 1, district: 1 }, { unique: true });

export default mongoose.model("Upazila", upazilaSchema);
