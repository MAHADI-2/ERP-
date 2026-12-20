import catchAsync from "../utils/catchAsync.js";
import * as s from "./wholesalePricingService.js";

export const listWholesalePricing = catchAsync(async (req, res) => {
  const result = await s.listWholesalePricing(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createWholesalePricing = catchAsync(async (req, res) => {
  const data = await s.createWholesalePricing(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateWholesalePricing = catchAsync(async (req, res) => {
  const data = await s.updateWholesalePricing(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteWholesalePricing = catchAsync(async (req, res) => {
  await s.deleteWholesalePricing(req.params.id, req.user, req);
  res.json({ status: "success", message: "Wholesale pricing deleted" });
});
export const setCustomerCreditProfile = catchAsync(async (req, res) => {
  const data = await s.setCustomerCreditProfile(req.params.customerId, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const recordCustomerCreditPayment = catchAsync(async (req, res) => {
  const data = await s.recordCustomerCreditPayment(req.params.orderId, req.body, req.user, req);
  res.json({ status: "success", data });
});
