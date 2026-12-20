import * as s from "./posService.js";
import catchAsync from "../utils/catchAsync.js";

export const openSession = catchAsync(async (req, res) => res.status(201).json({
  status: "success",
  data: await s.openSession(req.body, req.user),
}));
export const closeSession = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.closeSession(req.body, req.user),
}));
export const getSession = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.getSession(req.user, req.params.id),
}));
export const sessionSummary = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.sessionSummary(req.user, req.params.id),
}));
