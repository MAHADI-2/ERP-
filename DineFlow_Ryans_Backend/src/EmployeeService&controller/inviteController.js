import catchAsync from "../utils/catchAsync.js";
import * as s from "./inviteService.js";

export const createInvite = catchAsync(async (req, res) => {
  const data = await s.createInvite(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const acceptInvite = catchAsync(async (req, res) => {
  const data = await s.acceptInvite(req.body);
  res.status(201).json({ status: "success", data });
});
export const listInvites = catchAsync(async (req, res) => {
  const result = await s.listInvites(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const approveInvite = catchAsync(async (req, res) => {
  const data = await s.approveInvite(req.params.id, req.user);
  res.json({ status: "success", data });
});
export const rejectInvite = catchAsync(async (req, res) => {
  const data = await s.rejectInvite(req.params.id, req.user, req.body.reason);
  res.json({ status: "success", data });
});
export const revokeInvite = catchAsync(async (req, res) => {
  const data = await s.revokeInvite(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
