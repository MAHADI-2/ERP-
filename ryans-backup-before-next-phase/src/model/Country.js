import mongoose from "mongoose";

/**
 * Country - configurable national context for the buyer's company.
 *
 * One company operates under one primary country, but the system supports
 * multiple country configurations so the same installation can be adapted
 * to different countries (Bangladesh, United States, United Kingdom,
 * Saudi Arabia, ...). Existing Bangladesh installations keep working
 * unchanged; this model is purely additive.
 */
const countrySchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxLength: 2, // ISO 3166-1 alpha-2 e.g. BD, US, GB, SA
    },
    name: { type: String, required: true, trim: true },
    isoNumeric: { type: String, trim: true, maxLength: 3 },
    currency: { type: String, uppercase: true, trim: true, index: true }, // default currency e.g. BDT, USD, GBP, SAR
    currencyPrecision: { type: Number, default: 2, min: 0, max: 6 },
    defaultTimezone: { type: String, trim: true, index: true }, // IANA tz e.g. Asia/Dhaka, America/New_York
    language: { type: String, default: "en", trim: true }, // ISO 639-1 e.g. en, bn, ar
    phoneFormat: { type: String, default: "", trim: true }, // e.g. +880XXXXXXXXX
    addressFormat: {
      type: String,
      default: "",
      trim: true, // token order e.g. "division-district-upazila-city-street-postalCode"
    },
    postalCodePattern: { type: String, default: "", trim: true }, // regex hint for validation
    isActive: { type: Boolean, default: true, index: true },
    isDefault: { type: Boolean, default: false }, // default country for new companies
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true }, // company-level data isolation
  },
  { timestamps: true }
);

countrySchema.index(
  { company: 1, code: 1 },
  { unique: true, partialFilterExpression: { company: { $type: "objectId" } } }
);
countrySchema.index(
  { company: 1, name: 1 },
  { unique: true, partialFilterExpression: { company: { $type: "objectId" }, isActive: true } }
);
countrySchema.index(
  { company: 1, isDefault: 1 },
  { unique: true, partialFilterExpression: { company: { $type: "objectId" }, isDefault: true } }
);

export default mongoose.model("Country", countrySchema);
