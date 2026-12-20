import catchAsync from "../utils/catchAsync.js";
import * as s from "./cartService.js";

export const getCart = catchAsync(async (req, res) => {
  // Optional destination params let the cart show the real shipping fee
  // computed by the shared pricing service.
  const { district, city, division } = req.query;
  const userId = req.user?._id;
  const cartId = req.query.cartId;
  res.json({ status: "success", data: await s.getCart(userId || cartId, { district, city, division }) });
});
export const addItem = catchAsync(async (req, res) => res.json({ status: "success", data: await s.addItem({ userId: req.user?._id, cartId: req.body.cartId }, req.body) }));
export const updateQty = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateQty({ userId: req.user?._id, cartId: req.body.cartId }, req.params.productId, req.body.qty, req.body.productVariant) }));
export const removeItem = catchAsync(async (req, res) =>
  res.json({
    status: "success",
    data: await s.removeItem({ userId: req.user?._id, cartId: req.body?.cartId || req.query.cartId }, req.params.productId, req.body?.productVariant || req.query.productVariant),
  })
);
export const clear = catchAsync(async (req, res) => {
  await s.clear({ userId: req.user?._id, cartId: req.body?.cartId || req.query.cartId });
  res.json({ status: "success", message: "Cart cleared" });
});
