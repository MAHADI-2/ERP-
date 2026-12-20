import mongoose from "mongoose";
import crypto from "crypto";

const employeeInviteSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true },
    role: {
      type: String,
      enum: ["admin", "manager", "sr", "marketing", "business-owner", "branch-manager", "operations-manager", "product-manager", "procurement-manager", "warehouse-manager", "warehouse-operator", "sales-representative", "marketing-manager", "accountant", "customer-support-agent", "delivery-coordinator"],
      required: true,
    },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    department: { type: String, trim: true, index: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    acceptedAt: { type: Date },
    isUsed: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: "employeeInvites" }
);

employeeInviteSchema.index({ email: 1, isUsed: 1 });
employeeInviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL index

export const generateInviteToken = () => crypto.randomBytes(32).toString("hex");

export default mongoose.model("EmployeeInvite", employeeInviteSchema);
