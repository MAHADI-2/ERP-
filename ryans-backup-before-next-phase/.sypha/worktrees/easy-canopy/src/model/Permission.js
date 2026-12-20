import mongoose from "mongoose";

const permissionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, index: true },
    displayName: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    resource: { type: String, required: true, trim: true, index: true }, // e.g. "product", "order", "inventory"
    action: { type: String, required: true, trim: true, index: true }, // e.g. "create", "view", "approve"
    category: { type: String, default: "general", trim: true }, // e.g. "products", "orders", "finance"
    isSystem: { type: Boolean, default: false }, // system permissions cannot be deleted
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

permissionSchema.index({ resource: 1, action: 1 }, { unique: true });

export default mongoose.model("Permission", permissionSchema);
