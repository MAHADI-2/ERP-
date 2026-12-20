import mongoose from "mongoose";

/**
 * AdministrativeUnit - a concrete geographic unit (Division, State, District,
 * County, Upazila, City, Union, Town, Locality, ...) belonging to a country
 * and a configured administrative level.
 *
 * Units form a tree via parentUnit. A country's hierarchy is described by
 * AdministrativeLevel documents; units are the actual places.
 *
 * Existing Bangladesh Division/District/Upazila collections are preserved
 * and unchanged. This model is additive and enables any country's hierarchy.
 */
const administrativeUnitSchema = new mongoose.Schema(
  {
    country: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Country",
      required: true,
      index: true,
    },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true }, // company-level data isolation
    level: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdministrativeLevel",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, index: true },
    code: { type: String, trim: true, uppercase: true, index: true },
    parentUnit: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdministrativeUnit",
      index: true,
      default: null,
    }, // null for top-level units directly under the country
    postalCode: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

administrativeUnitSchema.index({ country: 1, level: 1, name: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
administrativeUnitSchema.index({ country: 1, code: 1 }, { unique: true, sparse: true });
administrativeUnitSchema.index({ parentUnit: 1, isActive: 1 });

export default mongoose.model("AdministrativeUnit", administrativeUnitSchema);
