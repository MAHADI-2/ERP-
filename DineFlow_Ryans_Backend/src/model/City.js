import mongoose from "mongoose";

const citySchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    name: { type: String, required: true, trim: true, index: true },
    code: { type: String, trim: true, uppercase: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    postalCode: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

citySchema.index({ company: 1, name: 1 }, { unique: true });
citySchema.index({ division: 1, district: 1, upazila: 1 });

export default mongoose.model("City", citySchema);
