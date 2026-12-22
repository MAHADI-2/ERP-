import catchAsync from "../utils/catchAsync.js";
import * as s from "./wishlistService.js";
import { emitWishlistEvent } from "../NotificationService&controller/notificationStream.js";

export const getWishlist = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getWishlist(req.user._id) }));
export const toggle = catchAsync(async (req, res) => {
  const data = await s.toggle(req.user._id, req.params.productId);
  try { emitWishlistEvent(String(req.user._id), { id: req.params.productId, title: data.added ? "Added to wishlist" : "Removed from wishlist", count: data.count, added: data.added }); } catch { /* ignore */ }
  res.json({ status: "success", data });
});
