import mongoose from "mongoose";

const smsLogSchema = new mongoose.Schema(
  {
    to: { type: String, required: true, trim: true },
    messageFingerprint: { type: String, required: true },
    messageLength: { type: Number, required: true, min: 0 },
    provider: { type: String, enum: ["twilio", "generic", null], default: null },
    providerMessageId: String,
    status: { type: String, enum: ["sent", "failed"], required: true, index: true },
    error: String,
    sourceType: { type: String, trim: true },
    sourceId: mongoose.Schema.Types.ObjectId,
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    sentAt: Date,
  },
  { timestamps: true, collection: "smsLogs" }
);

smsLogSchema.index({ sourceType: 1, sourceId: 1 });
smsLogSchema.index({ createdAt: -1 });

export default mongoose.model("SmsLog", smsLogSchema);
