import jwt from "jsonwebtoken";
import Notification from "../model/Notification.js";
import { employeeWarehouseFilter, employeeRegionFilter } from "../utils/employeeRegionAccess.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

// Map of userId → Set of SSE response objects
const clients = new Map();

/* ────────────────────────────────────────────────────────────
   SSE stream endpoint handler
   Auth: JWT via ?token= query param (EventSource cannot set headers)
   ──────────────────────────────────────────────────────────── */
export const notificationsStream = (req, res) => {
  let token = req.query.token;
  if (!token && req.headers.authorization) {
    const m = req.headers.authorization.match(/^Bearer\s+(.+)$/i);
    if (m) token = m[1];
  }
  if (!token) {
    res.writeHead(401, { "Content-Type": "text/plain" });
    res.end("Unauthorized");
    return;
  }

  let decoded;
  try { decoded = jwt.verify(token, JWT_SECRET); } catch {
    res.writeHead(401, { "Content-Type": "text/plain" });
    res.end("Invalid token");
    return;
  }

  const userId = String(decoded._id || decoded.id || decoded.userId || "");
  if (!userId) {
    res.writeHead(401, { "Content-Type": "text/plain" });
    res.end("Invalid token payload");
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });

  // Heartbeat + initial unread count
  res.write(`event: connected\ndata: {"userId":"${userId}"}\n\n`);

  const clientId = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let clientSet = clients.get(userId);
  if (!clientSet) { clientSet = new Set(); clients.set(userId, clientSet); }
  clientSet.add(res);

  const cleanup = () => {
    clientSet.delete(res);
    if (clientSet.size === 0) clients.delete(userId);
    res.end();
  };

  res.on("close", cleanup);
  res.on("error", cleanup);

  // Send a heartbeat every 25 seconds to keep the connection alive
  const hb = setInterval(() => {
    try { res.write(":heartbeat\n\n"); } catch { cleanup(); clearInterval(hb); }
  }, 25000);
  res.on("close", () => clearInterval(hb));
};

/* ────────────────────────────────────────────────────────────
   Emit a notification event to all SSE connections for a user
   ──────────────────────────────────────────────────────────── */
export const emitNotificationEvent = (userId, notification) => {
  const clientSet = clients.get(String(userId));
  if (!clientSet || clientSet.size === 0) return;
  const payload = JSON.stringify({
    type: "notification",
    id: notification._id || notification.id,
    title: notification.title || "",
    message: notification.message || "",
    link: notification.url || "",
    relatedId: notification.relatedId || null,
    relatedModel: notification.relatedModel || null,
    createdAt: notification.createdAt || notification.at || new Date().toISOString(),
  });
  const data = `event: notification\ndata: ${payload}\n\n`;
  clientSet.forEach((res) => {
    try { res.write(data); } catch { /* ignore dead client */ }
  });
};

/* ────────────────────────────────────────────────────────────
   Emit a generic real-time event (for scope-based broadcast)
   ──────────────────────────────────────────────────────────── */
export const emitEvent = (userId, event) => {
  const clientSet = clients.get(String(userId));
  if (!clientSet || clientSet.size === 0) return;
  const data = `event: ${event.type || "update"}\ndata: ${JSON.stringify(event.payload || {})}\n\n`;
  clientSet.forEach((res) => {
    try { res.write(data); } catch { /* ignore dead client */ }
  });
};

/* ────────────────────────────────────────────────────────────
   Typed emit helpers (payload carries only type, id, title, link)
   ──────────────────────────────────────────────────────────── */
const emitToUser = (userId, { type, id, title, link, ...rest }) => {
  emitEvent(userId, {
    type,
    payload: { id, title, link: link || "", ...rest },
  });
};

export const emitCartEvent = (userId, event) => emitToUser(userId, { type: "cart", ...event });
export const emitWishlistEvent = (userId, event) => emitToUser(userId, { type: "wishlist", ...event });
export const emitCompareEvent = (userId, event) => emitToUser(userId, { type: "compare", ...event });
export const emitOrderEvent = (userId, event) => emitToUser(userId, { type: "order", ...event });
export const emitPaymentEvent = (userId, event) => emitToUser(userId, { type: "payment", ...event });
export const emitSupportEvent = (userId, event) => emitToUser(userId, { type: "support", ...event });
export const emitTaskEvent = (userId, event) => emitToUser(userId, { type: "task", ...event });
export const emitStockEvent = (userId, event) => emitToUser(userId, { type: "stock", ...event });
export const emitDeliveryEvent = (userId, event) => emitToUser(userId, { type: "delivery", ...event });
export const emitCODEvent = (userId, event) => emitToUser(userId, { type: "cod", ...event });
export const emitAttendanceEvent = (userId, event) => emitToUser(userId, { type: "attendance", ...event });
export const emitApprovalEvent = (userId, event) => emitToUser(userId, { type: "approval", ...event });

/* ────────────────────────────────────────────────────────────
   Get connected user count (for debugging / health)
   ──────────────────────────────────────────────────────────── */
export const getConnectedUserCount = () => clients.size;

export default { notificationsStream, emitNotificationEvent, emitEvent, getConnectedUserCount };
