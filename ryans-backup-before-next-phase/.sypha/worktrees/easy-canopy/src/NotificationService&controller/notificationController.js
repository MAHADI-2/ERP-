import catchAsync from "../utils/catchAsync.js";
import * as s from "./notificationService.js";

export const listNotifications = catchAsync(async (req, res) => {
  const result = await s.listNotifications(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const markNotificationRead = catchAsync(async (req, res) => {
  const data = await s.markNotificationRead(req.params.id, req.user);
  res.json({ status: "success", data });
});
export const markAllNotificationsRead = catchAsync(async (req, res) => {
  const data = await s.markAllNotificationsRead(req.user);
  res.json({ status: "success", data });
});
