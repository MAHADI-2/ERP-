import mongoose from "mongoose";

// type "price": notify when effective price <= targetPrice | type "stock": notify when back in stock
const alertSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    type: { type: String, enum: ["price", "stock"], required: true },
    targetPrice: Number,
    notified: { type: Boolean, default: false },
    notifiedAt: Date,
  },
  { timestamps: true }
);

alertSchema.index({ user: 1, product: 1, type: 1 }, { unique: true });

export default mongoose.model("Alert", alertSchema);
