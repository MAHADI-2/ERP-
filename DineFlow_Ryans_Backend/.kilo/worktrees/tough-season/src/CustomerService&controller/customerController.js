import catchAsync from "../utils/catchAsync.js";
import * as s from "./customerService.js";

export const listCustomers = catchAsync(async (req, res) => {
  const result = await s.listCustomers(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const getCustomer = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getCustomer(req.params.id, req.user) });
});
export const getCustomerOrders = catchAsync(async (req, res) => {
  const result = await s.getCustomerOrders(req.params.id, req.query, req.user);
  res.json({ status: "success", data: result });
});
export const toggleCustomerBlock = catchAsync(async (req, res) => {
  const data = await s.toggleCustomerBlock(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const updateCustomerAddress = catchAsync(async (req, res) => {
  const data = await s.updateCustomerAddress(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
