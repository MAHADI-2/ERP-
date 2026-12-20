import catchAsync from "../utils/catchAsync.js";
import * as hrService from "./hrService.js";

export const checkIn = catchAsync(async (req, res) => {
  const data = await hrService.checkIn(req.user, req.body);
  res.status(201).json({ status: "success", data });
});

export const checkOut = catchAsync(async (req, res) => {
  const data = await hrService.checkOut(req.user, req.body);
  res.json({ status: "success", data });
});

export const listAttendance = catchAsync(async (req, res) => {
  const data = await hrService.listAttendance(req.query, req.user);
  res.json({ status: "success", data });
});

export const myAttendance = catchAsync(async (req, res) => {
  const data = await hrService.listAttendance(req.query, req.user, true);
  res.json({ status: "success", data });
});

export const generatePayroll = catchAsync(async (req, res) => {
  const data = await hrService.generatePayroll(req.body, req.user);
  res.status(201).json({ status: "success", data });
});

export const listPayroll = catchAsync(async (req, res) => {
  const data = await hrService.listPayroll(req.query, req.user);
  res.json({ status: "success", data });
});

export const myPayslips = catchAsync(async (req, res) => {
  const data = await hrService.listPayroll(req.query, req.user, true);
  res.json({ status: "success", data });
});
