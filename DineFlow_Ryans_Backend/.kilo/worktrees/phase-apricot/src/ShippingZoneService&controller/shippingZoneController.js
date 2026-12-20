import catchAsync from "../utils/catchAsync.js";
import * as s from "./shippingZoneService.js";

export const listShippingZones = catchAsync(async (req, res) => {
  const result = await s.listShippingZones(req.query);
  res.json({ status: "success", data: result });
});
export const createShippingZone = catchAsync(async (req, res) => {
  const data = await s.createShippingZone(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateShippingZone = catchAsync(async (req, res) => {
  const data = await s.updateShippingZone(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteShippingZone = catchAsync(async (req, res) => {
  await s.deleteShippingZone(req.params.id, req.user, req);
  res.json({ status: "success", message: "Shipping zone deleted" });
});
