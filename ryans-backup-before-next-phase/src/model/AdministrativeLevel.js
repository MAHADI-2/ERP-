import mongoose from "mongoose";

/**
 * AdministrativeLevel - defines one level in a country's geographic hierarchy.
 *
 * A country configures an ordered list of levels. Examples:
 *   Bangladesh: Country -> Division -> District -> Upazila -> Union -> Locality
 *   United States: Country -> State -> County -> City -> Locality
 *   United Kingdom: Country -> Region -> County -> District -> Town
 *   Saudi Arabia: Country -> Region -> Governorate -> City -> Locality
 *
 * Levels are optional per country; a country may use as many or as few as
 * needed. The existing Division/District/Upazila collections continue to
 * serve the Bangladesh hierarchy; this model makes the hierarchy explicit
 * and configurable for any country.
 */
const administrativeLevelSchema = new mongoose.Schema(
  {
    country: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Country",
      required: true,
      index: true,
    },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true }, // company-level data isolation
    name: { type: String, required: true, trim: true, index: true }, // e.g. "Division", "State", "Region"
    code: { type: String, required: true, trim: true, uppercase: true, maxLength: 20 }, // e.g. "DIV", "STATE", "REGION"
    level: { type: Number, required: true, min: 0, index: true }, // 0 = country, 1 = first sub-level, ...
    isRequired: { type: Boolean, default: true }, // whether an address must include this level
    isGeographic: { type: Boolean, default: true }, // whether this level represents a real place
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

administrativeLevelSchema.index({ country: 1, level: 1 }, { unique: true });
administrativeLevelSchema.index({ country: 1, code: 1 }, { unique: true });

export default mongoose.model("AdministrativeLevel", administrativeLevelSchema);
