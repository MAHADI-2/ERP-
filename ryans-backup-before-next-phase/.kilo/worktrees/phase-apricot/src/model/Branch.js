import mongoose from "mongoose";

const branchSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    legalName: { type: String, trim: true },
    registrationNumber: { type: String, trim: true, index: true },
    taxId: { type: String, trim: true, index: true },
    contactEmail: { type: String, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    address: {
      street: String,
      division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", required: true },
      district: { type: mongoose.Schema.Types.ObjectId, ref: "District", required: true },
      upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila" },
      city: { type: String, required: true },
      postalCode: String,
    },
    defaultCurrency: { type: String, default: "BDT", uppercase: true },
    defaultTimezone: { type: String, default: "Asia/Dhaka" },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    defaultWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    // International geography (additive, backward compatible).
    country: { type: String, trim: true, index: true },
    countryCode: { type: String, uppercase: true, trim: true, index: true },
    countryId: { type: mongoose.Schema.Types.ObjectId, ref: "Country", index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

branchSchema.index({ company: 1, code: 1 }, { unique: true });
branchSchema.index({ company: 1, isActive: 1 });
branchSchema.index({ manager: 1 });

export default mongoose.model("Branch", branchSchema);
