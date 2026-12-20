import mongoose from "mongoose";

const granularRoleSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    name: { type: String, required: true, trim: true, index: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, default: "", trim: true },
    isSystem: { type: Boolean, default: false }, // system roles cannot be deleted
    isActive: { type: Boolean, default: true, index: true },
    permissions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Permission" }],
  },
  { timestamps: true }
);

granularRoleSchema.index({ company: 1, code: 1 }, { unique: true, sparse: true });
granularRoleSchema.index({ code: 1 }, { unique: true, sparse: true, partialFilterExpression: { company: { $exists: false } } });

export default mongoose.model("GranularRole", granularRoleSchema);
