import mongoose from "mongoose";

const supportAgentPresenceSchema = new mongoose.Schema(
  {
    agent: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    isAvailable: { type: Boolean, default: false, index: true },
    activeCall: { type: mongoose.Schema.Types.ObjectId, ref: "SupportCall", default: null, index: true },
    lastSeenAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

supportAgentPresenceSchema.index({ isAvailable: 1, activeCall: 1, lastSeenAt: 1 });

export default mongoose.model("SupportAgentPresence", supportAgentPresenceSchema);
