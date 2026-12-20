import catchAsync from "../utils/catchAsync.js";
import * as s from "./reviewService.js";

export const addReview = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.addReview(req.user._id, req.body) }));
export const getProductReviews = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.getProductReviews(req.params.productId, req.query)) }));
export const toggleHelpful = catchAsync(async (req, res) => res.json({ status: "success", data: await s.toggleHelpful(req.user._id, req.params.id) }));
export const deleteReview = catchAsync(async (req, res) => {
  await s.deleteReview(req.user, req.params.id);
  res.json({ status: "success", message: "Review deleted" });
});
