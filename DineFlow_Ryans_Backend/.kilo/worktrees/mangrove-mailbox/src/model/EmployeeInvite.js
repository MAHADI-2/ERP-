import mongoose from "mongoose";
import crypto from "crypto";
import { OFFICIAL_EMPLOYEE_ROLES } from "../utils/employeeRoles.js";

const employeeInviteSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true },
    role: {
      type: String,
      enum: OFFICIAL_EMPLOYEE_ROLES,
      required: true,
    },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    department: { type: String, trim: true, index: true },
    reportsTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    team: { type: String, trim: true, index: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "approved",
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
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
