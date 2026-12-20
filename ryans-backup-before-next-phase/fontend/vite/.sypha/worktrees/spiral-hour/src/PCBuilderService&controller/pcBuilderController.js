import catchAsync from "../utils/catchAsync.js";
import * as s from "./pcBuilderService.js";

export const check = catchAsync(async (req, res) => res.json({ status: "success", data: await s.check(req.body.parts) }));
export const options = catchAsync(async (req, res) => res.json({ status: "success", data: await s.options(req.params.slot, req.body.parts) }));
export const save = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.saveBuild(req.user._id, req.body) }));
export const mine = catchAsync(async (req, res) => res.json({ status: "success", data: await s.myBuilds(req.user._id) }));
export const shared = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getShared(req.params.code) }));
export const addToCart = catchAsync(async (req, res) => res.json({ status: "success", data: await s.addToCart(req.user._id, req.params.id) }));
export const remove = catchAsync(async (req, res) => {
  await s.deleteBuild(req.user._id, req.params.id);
  res.json({ status: "success", message: "Build deleted" });
});
