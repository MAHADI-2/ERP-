import catchAsync from "../utils/catchAsync.js";
import * as s from "./wishlistService.js";

export const getWishlist = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getWishlist(req.user._id) }));
export const toggle = catchAsync(async (req, res) => res.json({ status: "success", data: await s.toggle(req.user._id, req.params.productId) }));
