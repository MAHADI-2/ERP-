import mongoose from "mongoose";

const callSessionSchema = new mongoose.Schema(
  {
    caller: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    offer: mongoose.Schema.Types.Mixed,
    answer: mongoose.Schema.Types.Mixed,
    iceCandidates: [{ candidate: mongoose.Schema.Types.Mixed, at: { type: Date, default: Date.now } }],
    status: {
      type: String,
      enum: ["waiting", "offered", "answered", "active", "ended", "rejected"],
      default: "waiting",
      index: true,
    },
    endedAt: Date,
    expiresAt: { type: Date, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true, collection: "callSessions" }
);

callSessionSchema.index({ caller: 1, createdAt: -1 });
callSessionSchema.index({ receiver: 1, createdAt: -1 });

export default mongoose.model("CallSession", callSessionSchema);
