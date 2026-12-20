import mongoose from "mongoose";

const campaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    type: { type: String, enum: ["promo", "seasonal", "launch", "clearance", "other"], default: "promo", index: true },
    status: { type: String, enum: ["draft", "active", "scheduled", "completed", "paused"], default: "draft", index: true },
    startDate: { type: Date, required: true, index: true },
    endDate: { type: Date, required: true, index: true },
    budget: { type: Number, default: 0, min: 0 },
    spent: { type: Number, default: 0, min: 0 },
    targetAudience: { type: String, trim: true },
    divisions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Division" }],
    districts: [{ type: mongoose.Schema.Types.ObjectId, ref: "District" }],
    upazilas: [{ type: mongoose.Schema.Types.ObjectId, ref: "Upazila" }],
    warehouses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" }],
    coupons: [{ type: mongoose.Schema.Types.ObjectId, ref: "Coupon" }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

campaignSchema.index({ status: 1, startDate: 1, endDate: 1 });
campaignSchema.index({ createdBy: 1, createdAt: -1 });

export default mongoose.model("Campaign", campaignSchema);
