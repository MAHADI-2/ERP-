import mongoose from "mongoose";
import { OFFICIAL_EMPLOYEE_ROLES } from "../utils/employeeRoles.js";

const directiveSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["directive", "announcement", "instruction"],
      default: "directive",
      index: true,
    },
    priority: { type: String, enum: ["low", "medium", "high", "urgent"], default: "medium", index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    senderName: String,
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    }, // null = broadcast to region/role
    receiverRole: { type: String, enum: [...OFFICIAL_EMPLOYEE_ROLES, null], default: null },
    division: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: "District", index: true },
    upazila: { type: mongoose.Schema.Types.ObjectId, ref: "Upazila", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    readAt: { type: Map, of: Date },
    status: { type: String, enum: ["sent", "delivered", "read"], default: "sent", index: true },
    expiresAt: Date,
  },
  { timestamps: true }
);

directiveSchema.index({ createdAt: -1 });
directiveSchema.index({ receiver: 1, createdAt: -1 });

export default mongoose.model("Directive", directiveSchema);
