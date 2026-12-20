import catchAsync from "../utils/catchAsync.js";
import * as s from "./orderService.js";
import * as payment from "../PaymentService&controller/paymentService.js";

export const createOrder = catchAsync(async (req, res) => {
  const order = await s.createOrder(req.user?._id, req.body, req);
  let paymentUrl = null;
  if (order.paymentMethod === "SSLCOMMERZ") paymentUrl = (await payment.initPayment(order._id, req.user)).gatewayUrl;
  res.status(201).json({ status: "success", data: order, paymentUrl });
});
export const myOrders = catchAsync(async (req, res) => res.json({ status: "success", data: await s.myOrders(req.user._id) }));
export const getOrder = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getOrder(req.params.id, req.user) }));
export const getInvoice = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getInvoice(req.params.id, req.user) }));
export const getOrderHistory = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getOrderHistory(req.params.id, req.user) });
});
export const getOrderPayments = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getOrderPayments(req.params.id, req.user) });
});
export const cancelOrder = catchAsync(async (req, res) => {
  const { order, refund } = await s.cancelOrder(req.params.id, req.user, req.user);
  res.json({ status: "success", data: order, refund: refund || null });
});
export const payNow = catchAsync(async (req, res) => res.json({ status: "success", data: await payment.initPayment(req.params.id, req.user) }));

// COD payment collection (employee only)
export const collectCodPayment = catchAsync(async (req, res) => {
  const data = await s.collectCodPayment(req.params.id, req.user, req.body.amount);
  res.json({ status: "success", data });
});

// admin / employee
export const listAll = catchAsync(async (req, res) =>
  res.json({
    status: "success",
    ...(await s.listAll(req.query, req.user, req.userPermissions?.has("finance.view") === true)),
  })
);
export const updateStatus = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateStatus(req.params.id, req.body, req.user) }));
