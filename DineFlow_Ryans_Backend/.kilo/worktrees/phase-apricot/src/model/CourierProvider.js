import mongoose from "mongoose";

const courierProviderSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, index: true },
    displayName: { type: String, trim: true },
    type: { type: String, enum: ["api", "manual"], default: "manual", index: true },
    isActive: { type: Boolean, default: true, index: true },
    // Env var names required for API integration (UI display only, never stored)
    requiredEnvVars: [{ type: String, trim: true }],
    contactPhone: { type: String, trim: true },
    contactEmail: { type: String, lowercase: true, trim: true },
    website: { type: String, trim: true },
    supportsCOD: { type: Boolean, default: true },
    supportsTracking: { type: Boolean, default: false },
    // Computed at request time from env vars - never persisted
    isConfigured: { type: Boolean, default: false },
  },
  { timestamps: true }
);

courierProviderSchema.index({ type: 1, isActive: 1 });

export default mongoose.model("CourierProvider", courierProviderSchema);
