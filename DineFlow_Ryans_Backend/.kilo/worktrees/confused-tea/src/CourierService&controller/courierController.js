import catchAsync from "../utils/catchAsync.js";
import * as s from "./courierService.js";

export const listCourierProviders = catchAsync(async (req, res) => {
  const result = await s.listCourierProviders(req.query);
  res.json({ status: "success", data: result });
});

export const getCourierProvider = catchAsync(async (req, res) => {
  const data = await s.getCourierProvider(req.params.id);
  res.json({ status: "success", data });
});

export const createCourierProvider = catchAsync(async (req, res) => {
  const data = await s.createCourierProvider(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const updateCourierProvider = catchAsync(async (req, res) => {
  const data = await s.updateCourierProvider(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const deleteCourierProvider = catchAsync(async (req, res) => {
  await s.deleteCourierProvider(req.params.id, req.user, req);
  res.json({ status: "success", message: "Courier provider deleted" });
});

export const getCourierConfig = catchAsync(async (req, res) => {
  const provider = await s.getCourierProvider(req.params.id);
  const config = s.checkProviderConfig(provider);
  res.json({ status: "success", data: config });
});
