import mongoose from "mongoose";

const recentViewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  viewedAt: { type: Date, default: Date.now },
});

recentViewSchema.index({ user: 1, product: 1 }, { unique: true });

export default mongoose.model("RecentView", recentViewSchema);
