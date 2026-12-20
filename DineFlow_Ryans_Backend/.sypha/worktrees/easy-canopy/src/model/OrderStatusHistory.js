import mongoose from "mongoose";

const orderStatusHistorySchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    status: { type: String, required: true },
    note: { type: String, trim: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorName: String,
    occurredAt: { type: Date, default: Date.now, required: true },
    sourceEventId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true, collection: "orderStatusHistories" }
);

orderStatusHistorySchema.index({ order: 1, occurredAt: 1 });

export default mongoose.model("OrderStatusHistory", orderStatusHistorySchema);
