import catchAsync from "../utils/catchAsync.js";
import * as s from "./customerGroupService.js";

export const listCustomerGroups = catchAsync(async (req, res) => {
  const result = await s.listCustomerGroups(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createCustomerGroup = catchAsync(async (req, res) => {
  const data = await s.createCustomerGroup(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCustomerGroup = catchAsync(async (req, res) => {
  const data = await s.updateCustomerGroup(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCustomerGroup = catchAsync(async (req, res) => {
  await s.deleteCustomerGroup(req.params.id, req.user, req);
  res.json({ status: "success", message: "Customer group deleted" });
});
