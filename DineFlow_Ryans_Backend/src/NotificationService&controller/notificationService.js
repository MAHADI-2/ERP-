import Notification from "../model/Notification.js";
import { auditLog } from "../utils/auditLogger.js";
import { emitNotificationEvent } from "./notificationStream.js";

export const listNotifications = async (q = {}, user) => {
  const filter = { user: user._id };
  if (q.isRead !== undefined) filter.isRead = q.isRead === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 200);
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: user._id, isRead: false }),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit), unread };
};

export const markNotificationRead = async (id, user) => {
  const n = await Notification.findOneAndUpdate(
    { _id: id, user: user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!n) throw new Error("Notification not found");
  return n;
};

export const markAllNotificationsRead = async (user) => {
  await Notification.updateMany({ user: user._id, isRead: false }, { $set: { isRead: true, readAt: new Date() } });
  return { message: "All notifications marked read" };
};

export const createNotification = async ({ user, title, message, type = "info", relatedId, relatedModel, url }, actor, req = null) => {
  const n = await Notification.create({ user, title, message, type, relatedId, relatedModel, url });
  try { await auditLog({ user: actor, action: "notification.create", entity: "Notification", entityId: n._id, changes: { user, title }, req }); } catch { /* ignore */ }
  try { emitNotificationEvent(user, n); } catch { /* SSE emit failure must not break the request */ }
  return n;
};
