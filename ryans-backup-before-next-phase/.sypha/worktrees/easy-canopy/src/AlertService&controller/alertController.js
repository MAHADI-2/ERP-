import catchAsync from "../utils/catchAsync.js";
import * as s from "./alertService.js";

export const subscribe = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.subscribe(req.user._id, req.body) }));
export const myAlerts = catchAsync(async (req, res) => res.json({ status: "success", data: await s.myAlerts(req.user._id) }));
export const remove = catchAsync(async (req, res) => {
  await s.remove(req.user._id, req.params.id);
  res.json({ status: "success", message: "Alert removed" });
});
