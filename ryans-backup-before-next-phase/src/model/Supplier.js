import mongoose from "mongoose";

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    companyName: { type: String, required: true, trim: true },
    contactPerson: { type: String, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    businessAddress: { type: String, trim: true },
    businessId: { type: String, trim: true }, // e.g. TIN, VAT, trade license
    paymentTerms: { type: String, default: "Net 30", trim: true },
    creditLimit: { type: Number, default: 0, min: 0 },
    openingBalance: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["active", "inactive", "suspended", "blacklisted"],
      default: "active",
      index: true,
    },
    notes: { type: String, default: "" },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
  },
  { timestamps: true }
);

supplierSchema.index({ name: 1, companyName: 1 }, { unique: true });
supplierSchema.index({ email: 1 }, { unique: true, sparse: true });

export default mongoose.model("Supplier", supplierSchema);
