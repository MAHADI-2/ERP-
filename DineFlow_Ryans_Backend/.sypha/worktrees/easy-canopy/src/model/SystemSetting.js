import mongoose from "mongoose";

const systemSettingsSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    key: { type: String, required: true, trim: true, index: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    type: { type: String, enum: ["string", "number", "boolean", "json"], default: "string" },
    category: { type: String, default: "general", trim: true, index: true },
    description: { type: String, default: "", trim: true },
    isEditable: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

systemSettingsSchema.index({ company: 1, key: 1 }, { unique: true });

export default mongoose.model("SystemSetting", systemSettingsSchema);
