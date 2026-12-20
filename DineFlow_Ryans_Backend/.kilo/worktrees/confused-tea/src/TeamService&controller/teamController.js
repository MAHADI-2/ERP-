import catchAsync from "../utils/catchAsync.js";
import * as teamService from "./teamService.js";

export const getTeam = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getTeam(req.query, req.user) });
});

export const getWorkOverview = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getWorkOverview(req.query, req.user) });
});

export const getMyWork = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getMyWork(req.query, req.user) });
});

export const getTeamDetail = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getTeamDetail(req.params.employeeId, req.query, req.user) });
});

export const getStuckWork = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getTeamStuckWork(req.query, req.user) });
});

export const getOverdueWork = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getOverdueWork(req.query, req.user) });
});

export const getApprovals = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.getTeamApprovals(req.query, req.user) });
});

export const reassignWork = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.reassignWork(req.params.taskId, req.body, req.user, req.query, req) });
});

export const remindWork = catchAsync(async (req, res) => {
  res.status(201).json({ status: "success", data: await teamService.remindWork(req.params.taskId, req.user, req.query, req) });
});

export const addWorkNote = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.addWorkNote(req.params.taskId, req.body, req.user, req.query, req) });
});

export const escalateWork = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await teamService.escalateWork(req.params.taskId, req.body, req.user, req.query, req) });
});

export const approvePurchaseRequest = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await teamService.approveTeamPurchaseRequest(req.params.requestId, req.user, req.query, req),
  });
});
