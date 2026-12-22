import catchAsync from "../utils/catchAsync.js";
import * as s from "./cartService.js";
import { emitCartEvent } from "../NotificationService&controller/notificationStream.js";

export const getCart = catchAsync(async (req, res) => {
  // Optional destination params let the cart show the real shipping fee
  // computed by the shared pricing service.
  const { district, city, division } = req.query;
  const userId = req.user?._id;
  const cartId = req.query.cartId;
  res.json({ status: "success", data: await s.getCart(userId || cartId, { district, city, division }) });
});
export const addItem = catchAsync(async (req, res) => {
  const data = await s.addItem({ userId: req.user?._id, cartId: req.body.cartId }, req.body);
  try { emitCartEvent(String(req.user._id), { id: req.body.product, title: "Item added to cart", count: data?.itemCount || 0 }); } catch { /* ignore */ }
  res.json({ status: "success", data });
});
export const updateQty = catchAsync(async (req, res) => {
  const data = await s.updateQty({ userId: req.user?._id, cartId: req.body.cartId }, req.params.productId, req.body.qty, req.body.productVariant);
  try { emitCartEvent(String(req.user._id), { id: req.params.productId, title: "Cart quantity updated", count: data?.itemCount || 0 }); } catch { /* ignore */ }
  res.json({ status: "success", data });
});
export const removeItem = catchAsync(async (req, res) =>
  res.json({
    status: "success",
    data: await s.removeItem({ userId: req.user?._id, cartId: req.body?.cartId || req.query.cartId }, req.params.productId, req.body?.productVariant || req.query.productVariant),
  })
);
export const clear = catchAsync(async (req, res) => {
  await s.clear({ userId: req.user?._id, cartId: req.body?.cartId || req.query.cartId });
  try { emitCartEvent(String(req.user._id), { id: "all", title: "Cart cleared", count: 0 }); } catch { /* ignore */ }
  res.json({ status: "success", message: "Cart cleared" });
});
