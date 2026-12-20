import mongoose from "mongoose";

const warrantyClaimSchema = new mongoose.Schema(
  {
    issue: { type: String, required: true },
    description: { type: String, default: "", trim: true },
    images: [{ type: String }],
    status: {
      type: String,
      enum: ["submitted", "under-review", "received", "in-repair", "replaced", "repaired", "rejected", "resolved"],
      default: "submitted",
    },
    adminNote: String,
    resolution: {
      type: String,
      enum: ["repair", "replacement", "rejection", null],
      default: null,
    },
    replacementProduct: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    replacementShipment: { type: mongoose.Schema.Types.ObjectId, ref: "Shipment" },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    resolvedAt: Date,
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolvedByName: String,
  },
  { _id: false }
);

const warrantySchema = new mongoose.Schema(
  {
    warrantyCode: { type: String, unique: true, index: true },
    serialNumber: { type: String, default: "", index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: String,
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    // Warranty duration and conditions
    warrantyMonths: { type: Number, required: true, min: 0 },
    conditions: { type: String, default: "", trim: true },
    claims: [warrantyClaimSchema],
  },
  { timestamps: true }
);

warrantySchema.index({ user: 1, expiresAt: 1 });
warrantySchema.index({ status: 1 });

export default mongoose.model("Warranty", warrantySchema);
