import mongoose from "mongoose";

const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cartId: { type: String },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
        qty: { type: Number, default: 1, min: 1 },
      },
    ],
  },
  { timestamps: true }
);

cartSchema.index({ user: 1 }, { unique: true, sparse: true });
cartSchema.index({ cartId: 1 }, { unique: true, sparse: true });

export default mongoose.model("Cart", cartSchema);
