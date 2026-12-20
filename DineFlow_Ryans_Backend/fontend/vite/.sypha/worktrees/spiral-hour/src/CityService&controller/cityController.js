import catchAsync from "../utils/catchAsync.js";
import * as s from "./cityService.js";

export const listCities = catchAsync(async (req, res) => {
  const result = await s.listCities(req.query);
  res.json({ status: "success", data: result });
});
export const createCity = catchAsync(async (req, res) => {
  const data = await s.createCity(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCity = catchAsync(async (req, res) => {
  const data = await s.updateCity(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCity = catchAsync(async (req, res) => {
  await s.deleteCity(req.params.id, req.user, req);
  res.json({ status: "success", message: "City deleted" });
});
