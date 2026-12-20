import catchAsync from "../utils/catchAsync.js";
import * as s from "./bannerService.js";

export const getBanners = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getBanners(req.query.position) }));
export const create = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createBanner(req.body) }));
export const update = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateBanner(req.params.id, req.body) }));
export const remove = catchAsync(async (req, res) => {
  await s.deleteBanner(req.params.id);
  res.json({ status: "success", message: "Banner deleted" });
});
