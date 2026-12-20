import mongoose from "mongoose";

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    legalName: { type: String, trim: true },
    tradingName: { type: String, trim: true },
    registrationNumber: { type: String, trim: true }, // e.g. RJSC, trade license
    taxId: { type: String, trim: true }, // e.g. TIN, VAT registration
    logo: { type: String, default: "" },
    contactEmail: { type: String, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    website: { type: String, trim: true },
    address: {
      street: String,
      division: { type: mongoose.Schema.Types.ObjectId, ref: "Division" },
      district: { type: mongoose.Schema.Types.ObjectId, ref: "District" },
      upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila" },
      city: String,
      postalCode: String,
    },
    defaultCurrency: { type: String, default: "BDT", uppercase: true },
    supportedCurrencies: [{ type: String, uppercase: true }],
    defaultTimezone: { type: String, default: "Asia/Dhaka" },
    country: { type: String, default: "Bangladesh", trim: true },
    language: { type: String, default: "en", trim: true },
    phoneFormat: { type: String, default: "+880XXXXXXXXX", trim: true },
    addressFormat: { type: String, default: "division-district-upazila-city-street", trim: true },
    // International geography (additive, backward compatible).
    // country (ISO 3166-1 alpha-2, e.g. "BD", "US", "GB", "SA") defaults to "Bangladesh"
    // to preserve existing installations. countryId links to the Country collection
    // when the configurable geography system is in use.
    country: { type: String, default: "Bangladesh", trim: true, index: true },
    countryCode: { type: String, uppercase: true, trim: true, index: true }, // ISO code e.g. "BD"
    countryId: { type: mongoose.Schema.Types.ObjectId, ref: "Country", index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

companySchema.index({ registrationNumber: 1 }, { unique: true, sparse: true });
companySchema.index({ taxId: 1 }, { unique: true, sparse: true });

export default mongoose.model("Company", companySchema);
