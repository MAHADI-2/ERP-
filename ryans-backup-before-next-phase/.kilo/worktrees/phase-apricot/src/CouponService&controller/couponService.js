import Coupon from "../model/Coupon.js";
import AppError from "../utils/AppError.js";

// returns { coupon, discount } or throws
export const evaluate = async (code, subtotal, userId) => {
  const c = await Coupon.findOne({ code: String(code || "").toUpperCase().trim(), isActive: true });
  if (!c) throw new AppError("Invalid coupon code", 400);
  if (c.expiresAt && c.expiresAt < new Date()) throw new AppError("Coupon expired", 400);
  if (c.usageLimit && c.usedCount >= c.usageLimit) throw new AppError("Coupon usage limit reached", 400);
  if (c.oncePerUser && userId && c.usedBy.some((u) => String(u) === String(userId))) throw new AppError("You already used this coupon", 400);
  if (subtotal < c.minOrder) throw new AppError(`Minimum order BDT ${c.minOrder} required`, 400);

  let discount = c.type === "percent" ? Math.round((subtotal * c.value) / 100) : c.value;
  if (c.type === "percent" && c.maxDiscount) discount = Math.min(discount, c.maxDiscount);
  discount = Math.min(discount, subtotal);
  return { coupon: c, discount };
};

export const markUsed = (couponId, userId) =>
  Coupon.updateOne({ _id: couponId }, { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } });

export const createCoupon = (body) => Coupon.create(body);
export const listCoupons = () => Coupon.find().sort({ createdAt: -1 });
export const updateCoupon = async (id, body) => {
  const c = await Coupon.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!c) throw new AppError("Coupon not found", 404);
  return c;
};
export const deleteCoupon = async (id) => {
  if (!(await Coupon.findByIdAndDelete(id))) throw new AppError("Coupon not found", 404);
};
