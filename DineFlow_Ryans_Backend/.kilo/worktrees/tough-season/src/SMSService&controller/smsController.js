import catchAsync from "../utils/catchAsync.js";
import * as s from "./smsService.js";
import AppError from "../utils/AppError.js";

export const getSmsConfig = catchAsync(async (req, res) => {
  res.json({ status: "success", data: s.getSmsConfig() });
});
export const sendSms = catchAsync(async (req, res) => {
  const { to, message } = req.body;
  if (typeof to !== "string" || !to.trim() || typeof message !== "string" || !message.trim()) {
    throw new AppError("to and message are required", 400);
  }
  const data = await s.sendSms({
    to,
    message,
    initiatedBy: req.user._id,
    sourceType: req.body.sourceType,
    sourceId: req.body.sourceId,
  });
  if (!data.success) {
    return res.status(503).json({ status: "fail", data, message: data.error || "SMS delivery failed" });
  }
  res.json({ status: "success", data });
});
