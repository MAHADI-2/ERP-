import mongoose from "mongoose";

const supportCallSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    mode: { type: String, enum: ["human", "ai"], required: true },
    status: {
      type: String,
      enum: ["ringing", "active", "ai", "ended", "missed"],
      required: true,
      index: true,
    },
    offer: { type: mongoose.Schema.Types.Mixed, default: null },
    answer: { type: mongoose.Schema.Types.Mixed, default: null },
    iceCandidates: [
      {
        from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        candidate: { type: mongoose.Schema.Types.Mixed, required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    transcript: [
      {
        role: { type: String, enum: ["customer", "assistant"], required: true },
        text: { type: String, required: true, maxlength: 2000 },
        language: { type: String, enum: ["bn-BD", "en-US"], required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    aiProcessingConsentAt: { type: Date, default: null },
    ringExpiresAt: { type: Date, default: null, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

supportCallSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("SupportCall", supportCallSchema);
