import mongoose from "mongoose";

// Saved "CC Camera System Builder" build. Items are a list so one build can hold e.g. 4 cameras.
const itemSchema = new mongoose.Schema(
  {
    slot: { type: String, required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    qty: { type: Number, default: 1, min: 1 },
  },
  { _id: false }
);

const ccBuildSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, default: "My CC Camera System" },
    items: [itemSchema],
    shareCode: { type: String, unique: true, index: true },
    isPublic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("CCBuild", ccBuildSchema);
