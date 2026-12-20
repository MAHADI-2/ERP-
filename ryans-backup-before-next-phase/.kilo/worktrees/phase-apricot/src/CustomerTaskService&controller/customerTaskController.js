import catchAsync from "../utils/catchAsync.js";
import * as s from "./customerTaskService.js";

export const listCustomerTasks = catchAsync(async (req, res) => {
  const result = await s.listCustomerTasks(req.query);
  res.json({ status: "success", data: result });
});
export const createCustomerTask = catchAsync(async (req, res) => {
  const data = await s.createCustomerTask(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getCustomerTask = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getCustomerTask(req.params.id) });
});
export const updateCustomerTask = catchAsync(async (req, res) => {
  const data = await s.updateCustomerTask(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCustomerTask = catchAsync(async (req, res) => {
  await s.deleteCustomerTask(req.params.id, req.user, req);
  res.json({ status: "success", message: "Customer task deleted" });
});
