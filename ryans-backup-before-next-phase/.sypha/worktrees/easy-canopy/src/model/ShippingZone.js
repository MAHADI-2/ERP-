import mongoose from "mongoose";

const shippingZoneSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    description: { type: String, default: "", trim: true },
    countries: [{ type: String, uppercase: true, trim: true }],
    divisions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Division" }],
    districts: [{ type: mongoose.Schema.Types.ObjectId, ref: "District" }],
    postalCodes: [{ type: String, trim: true }],
    shippingCost: { type: Number, default: 0, min: 0 },
    freeShippingThreshold: { type: Number, default: 0, min: 0 },
    estimatedDeliveryDays: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

shippingZoneSchema.index({ company: 1, code: 1 }, { unique: true });

export default mongoose.model("ShippingZone", shippingZoneSchema);
