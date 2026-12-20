import mongoose from "mongoose";

const warehouseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, unique: true, sparse: true, trim: true, uppercase: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", required: true, index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", required: true, index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, lowercase: true, trim: true },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    contactPerson: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    // International geography (additive, backward compatible).
    country: { type: String, trim: true, index: true },
    countryCode: { type: String, uppercase: true, trim: true, index: true },
    countryId: { type: mongoose.Schema.Types.ObjectId, ref: "Country", index: true },
  },
  { timestamps: true }
);

warehouseSchema.index({ division: 1, district: 1, upazila: 1 });
warehouseSchema.index({ company: 1, isActive: 1 });
warehouseSchema.index({ branch: 1, isActive: 1 });

export default mongoose.model("Warehouse", warehouseSchema);
