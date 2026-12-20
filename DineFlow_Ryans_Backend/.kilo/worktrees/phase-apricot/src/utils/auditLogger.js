import AuditLog from "../model/AuditLog.js";

// Logs an administrative/business action for audit trail.
// Safe to call: failures never throw.
export const auditLog = async ({
  user,
  action,
  entity,
  entityId,
  changes,
  req,
}) => {
  try {
    const u = user || (req && req.user);
    await AuditLog.create({
      user: u ? u._id : null,
      userName: u ? u.name : null,
      userRole: u ? u.role : null,
      action,
      entity,
      entityId: entityId ? entityId : null,
      changes: changes || null,
      ip: req && typeof req.ip === "string" ? (req.ip || req.headers["x-forwarded-for"] || "") : null,
      userAgent: req && req.headers ? req.headers["user-agent"] || null : null,
    });
  } catch (err) {
    console.error("Audit log write failed:", err.message);
  }
};
