import mongoose from "mongoose";

const couponRedemptionSchema = new mongoose.Schema(
  {
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    discount: { type: Number, required: true, min: 0 },
    redeemedAt: { type: Date, default: Date.now, required: true },
    status: { type: String, enum: ["applied", "reversed"], default: "applied", index: true },
  },
  { timestamps: true, collection: "couponRedemptions" }
);

couponRedemptionSchema.index({ coupon: 1, order: 1 }, { unique: true });
couponRedemptionSchema.index({ coupon: 1, customer: 1 });

export default mongoose.model("CouponRedemption", couponRedemptionSchema);
