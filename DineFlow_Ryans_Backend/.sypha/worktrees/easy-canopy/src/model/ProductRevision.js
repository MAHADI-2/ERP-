import mongoose from "mongoose";

const productRevisionSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    action: {
      type: String,
      enum: ["create", "update", "approve", "publish", "reject", "archive", "suspend", "reactivate"],
      required: true,
      index: true,
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    actorName: { type: String, trim: true },
    previousStatus: { type: String },
    newStatus: { type: String },
    changes: { type: mongoose.Schema.Types.Mixed, default: {} }, // field-level diff { field: { before, after } }
    snapshot: { type: mongoose.Schema.Types.Mixed, default: {} }, // full product snapshot at time of change
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }, // additional context (ip, userAgent, etc.)
  },
  { timestamps: true, collection: "productRevisions" }
);

productRevisionSchema.index({ product: 1, createdAt: -1 });
productRevisionSchema.index({ action: 1, createdAt: -1 });
productRevisionSchema.index({ actor: 1, createdAt: -1 });

export default mongoose.model("ProductRevision", productRevisionSchema);
