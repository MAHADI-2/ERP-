import catchAsync from "../utils/catchAsync.js";
import * as s from "./auditLogService.js";

export const listAuditLogs = catchAsync(async (req, res) => {
  const result = await s.listAuditLogs(req.query, req.user);
  res.json({ status: "success", data: result });
});
