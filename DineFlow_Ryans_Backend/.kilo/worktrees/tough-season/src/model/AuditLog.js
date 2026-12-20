import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    userName: String,
    userRole: String,
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    action: { type: String, required: true, trim: true, index: true },
    entity: { type: String, trim: true, index: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, index: true },
    changes: { type: mongoose.Schema.Types.Mixed },
    ip: String,
    userAgent: String,
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

auditLogSchema.index({ user: 1, timestamp: -1 });
auditLogSchema.index({ branch: 1, user: 1, timestamp: -1 });
auditLogSchema.index({ company: 1, user: 1, timestamp: -1 });
auditLogSchema.index({ entity: 1, entityId: 1 });
auditLogSchema.index({ action: 1, timestamp: -1 });

export default mongoose.model("AuditLog", auditLogSchema);
