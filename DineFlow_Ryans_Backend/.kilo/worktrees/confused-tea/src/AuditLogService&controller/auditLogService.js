import AuditLog from "../model/AuditLog.js";

export const listAuditLogs = async (q = {}, user = null) => {
  const filter = {};
  if (q.user) filter.user = q.user;
  if (q.action) filter.action = { $regex: q.action, $options: "i" };
  if (q.entity) filter.entity = q.entity;
  if (q.from || q.to) {
    filter.timestamp = {};
    if (q.from) filter.timestamp.$gte = new Date(q.from);
    if (q.to) filter.timestamp.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 200);
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("user", "name role employeeId"),
    AuditLog.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};
