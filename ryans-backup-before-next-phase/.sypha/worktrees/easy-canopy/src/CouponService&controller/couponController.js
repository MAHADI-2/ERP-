import catchAsync from "../utils/catchAsync.js";
import * as s from "./couponService.js";

// customer: preview discount before placing the order
export const validate = catchAsync(async (req, res) => {
  const { discount, coupon } = await s.evaluate(req.body.code, Number(req.body.subtotal), req.user?._id);
  res.json({ status: "success", data: { code: coupon.code, discount } });
});
export const create = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createCoupon(req.body) }));
export const list = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listCoupons() }));
export const update = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateCoupon(req.params.id, req.body) }));
export const remove = catchAsync(async (req, res) => {
  await s.deleteCoupon(req.params.id);
  res.json({ status: "success", message: "Coupon deleted" });
});
