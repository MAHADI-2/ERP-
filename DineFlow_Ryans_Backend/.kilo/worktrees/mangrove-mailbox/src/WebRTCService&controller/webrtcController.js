import catchAsync from "../utils/catchAsync.js";
import * as s from "./webrtcService.js";
import AppError from "../utils/AppError.js";

export const createCall = catchAsync(async (req, res) => {
  const { receiverId } = req.body;
  if (!receiverId) throw new AppError("receiverId is required", 400);
  const call = await s.createCall({ callerId: req.user._id, receiverId });
  res.status(201).json({ status: "success", data: call });
});

export const getCall = catchAsync(async (req, res) => {
  const call = await s.getCall(req.params.id, req.user._id);
  if (!call) throw new AppError("Call not found", 404);
  // only participants can view
  res.json({ status: "success", data: call });
});

export const setOffer = catchAsync(async (req, res) => {
  const { offer } = req.body;
  if (!offer) throw new AppError("offer is required", 400);
  const call = await s.setOffer(req.params.id, req.user._id, offer);
  if (!call) throw new AppError("Call not found", 404);
  res.json({ status: "success", data: call });
});

export const setAnswer = catchAsync(async (req, res) => {
  const { answer } = req.body;
  if (!answer) throw new AppError("answer is required", 400);
  const call = await s.setAnswer(req.params.id, req.user._id, answer);
  if (!call) throw new AppError("Call not found", 404);
  res.json({ status: "success", data: call });
});

export const addIceCandidate = catchAsync(async (req, res) => {
  const { candidate } = req.body;
  if (!candidate) throw new AppError("candidate is required", 400);
  const call = await s.addIceCandidate(req.params.id, req.user._id, candidate);
  if (!call) throw new AppError("Call not found", 404);
  res.json({ status: "success", data: call });
});

export const setCallStatus = catchAsync(async (req, res) => {
  const { status } = req.body;
  if (!["accepted", "rejected", "ended"].includes(status)) throw new AppError("Invalid status", 400);
  const call = await s.setStatus(req.params.id, req.user._id, status);
  if (!call) throw new AppError("Call not found", 404);
  res.json({ status: "success", data: call });
});

export const listCalls = catchAsync(async (req, res) => {
  const calls = await s.listCalls(req.user._id);
  res.json({ status: "success", data: calls });
});
