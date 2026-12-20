import mongoose from "mongoose";
import Review from "../model/Review.js";
import Order from "../model/Order.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";

const refreshRating = async (productId) => {
  const agg = await Review.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(productId) } },
    { $group: { _id: "$product", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne(
    { _id: productId },
    { ratingAvg: agg[0] ? Math.round(agg[0].avg * 10) / 10 : 0, ratingCount: agg[0] ? agg[0].count : 0 }
  );
};

export const addReview = async (userId, { product, rating, title, comment }) => {
  if (!(await Product.exists({ _id: product }))) throw new AppError("Product not found", 404);
  const bought = await Order.exists({ user: userId, orderStatus: "delivered", "items.product": product });
  try {
    const r = await Review.create({ user: userId, product, rating, title, comment, isVerifiedPurchase: !!bought });
    await refreshRating(product);
    return r;
  } catch (e) {
    if (e.code === 11000) throw new AppError("You already reviewed this product", 409);
    throw e;
  }
};

export const getProductReviews = async (productId, q = {}) => {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 10, 50);
  const oid = new mongoose.Types.ObjectId(productId);
  const [reviews, total, dist] = await Promise.all([
    Review.find({ product: productId }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("user", "name"),
    Review.countDocuments({ product: productId }),
    Review.aggregate([{ $match: { product: oid } }, { $group: { _id: "$rating", count: { $sum: 1 } } }]),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  dist.forEach((d) => (distribution[d._id] = d.count));
  return { reviews, total, page, pages: Math.ceil(total / limit), distribution };
};

export const deleteReview = async (user, id) => {
  const r = await Review.findById(id);
  if (!r) throw new AppError("Review not found", 404);
  if (user.role !== "admin" && String(r.user) !== String(user._id)) throw new AppError("Not allowed", 403);
  await r.deleteOne();
  await refreshRating(r.product);
};

export const toggleHelpful = async (userId, id) => {
  const r = await Review.findById(id);
  if (!r) throw new AppError("Review not found", 404);
  const i = r.helpful.findIndex((u) => String(u) === String(userId));
  if (i >= 0) r.helpful.splice(i, 1); else r.helpful.push(userId);
  await r.save();
  return { helpfulCount: r.helpful.length };
};
