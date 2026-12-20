import mongoose from "mongoose";

const priceHistorySchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
  price: { type: Number, required: true }, // effective selling price at that time
  changedAt: { type: Date, default: Date.now, index: true },
});

export default mongoose.model("PriceHistory", priceHistorySchema);
