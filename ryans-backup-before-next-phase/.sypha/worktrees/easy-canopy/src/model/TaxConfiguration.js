import mongoose from "mongoose";

const taxConfigurationSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true, index: true },
    type: { type: String, enum: ["percent", "fixed"], required: true, default: "percent" },
    value: { type: Number, required: true, min: 0 },
    appliesTo: {
      type: String,
      enum: ["all", "product-category", "product", "shipping", "services"],
      default: "all",
    },
    targetId: { type: mongoose.Schema.Types.ObjectId, index: true }, // category/product id when appliesTo is specific
    country: { type: String, trim: true, index: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    isInclusive: { type: Boolean, default: false },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: Date,
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

taxConfigurationSchema.index({ company: 1, code: 1 }, { unique: true });
taxConfigurationSchema.index({ company: 1, country: 1, division: 1, district: 1 });

export default mongoose.model("TaxConfiguration", taxConfigurationSchema);
