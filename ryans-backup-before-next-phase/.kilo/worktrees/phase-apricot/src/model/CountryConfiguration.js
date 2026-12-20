import mongoose from "mongoose";

const countryConfigurationSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true, index: true }, // ISO 3166-1 alpha-2 e.g. BD, US
    name: { type: String, required: true, trim: true },
    phoneFormat: { type: String, default: "", trim: true },
    addressFormat: { type: String, default: "", trim: true },
    language: { type: String, default: "en", trim: true },
    currency: { type: String, uppercase: true, trim: true, index: true },
    taxRegime: { type: String, default: "standard", trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

countryConfigurationSchema.index({ company: 1, code: 1 }, { unique: true });

export default mongoose.model("CountryConfiguration", countryConfigurationSchema);
