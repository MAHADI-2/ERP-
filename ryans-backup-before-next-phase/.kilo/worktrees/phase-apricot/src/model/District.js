import mongoose from "mongoose";

const districtSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, sparse: true, trim: true, uppercase: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", required: true, index: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

districtSchema.index({ name: 1, division: 1 }, { unique: true });

export default mongoose.model("District", districtSchema);
