import mongoose from "mongoose";

const taxConfigurationSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true, index: true },
    type: { type: String, enum: ["percent", "fixed"], required: true, default: "percent" },
    taxNature: { type: String, enum: ["VAT", "AIT", "CUSTOM"], default: "VAT", index: true },
    value: { type: Number, min: 0 },
    vatRate: { type: Number, min: 0 },
    aitRate: { type: Number, min: 0 },
    vatRegistrationNumber: { type: String, trim: true },
    mushakCode: { type: String, trim: true },
    aitWithholdingType: { type: String, enum: ["none", "source", "advance"], default: "none" },
    collectAitAtCheckout: { type: Boolean, default: false },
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

taxConfigurationSchema.pre("validate", function () {
  const explicitRate = this.taxNature === "AIT" ? this.aitRate : this.vatRate;
  if (explicitRate !== undefined && explicitRate !== null) this.value = explicitRate;
  if (this.value === undefined || this.value === null || !Number.isFinite(Number(this.value)) || Number(this.value) < 0) {
    this.invalidate("value", "A non-negative tax value or nature-specific rate is required");
    return;
  }
  if (this.taxNature === "AIT" && this.aitRate === undefined) this.aitRate = this.value;
  if (this.taxNature === "VAT" && this.vatRate === undefined) this.vatRate = this.value;
});

taxConfigurationSchema.index({ company: 1, code: 1 }, { unique: true });
taxConfigurationSchema.index({ company: 1, country: 1, division: 1, district: 1 });

export default mongoose.model("TaxConfiguration", taxConfigurationSchema);
