import mongoose from "mongoose";

const deliveryZoneSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    description: { type: String, default: "", trim: true },
    city: { type: mongoose.Schema.Types.ObjectId, ref: "City", index: true },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    postalCodes: [{ type: String, trim: true }],
    shippingCost: { type: Number, default: 0, min: 0 },
    freeShippingThreshold: { type: Number, default: 0, min: 0 },
    estimatedDeliveryDays: { type: Number, default: 0, min: 0 },
    isServiceable: { type: Boolean, default: true, index: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

deliveryZoneSchema.index({ company: 1, code: 1 }, { unique: true });
deliveryZoneSchema.index({ city: 1, isServiceable: 1 });

export default mongoose.model("DeliveryZone", deliveryZoneSchema);
