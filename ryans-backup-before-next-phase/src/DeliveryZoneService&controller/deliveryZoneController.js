import catchAsync from "../utils/catchAsync.js";
import * as s from "./deliveryZoneService.js";

export const listDeliveryZones = catchAsync(async (req, res) => {
  const result = await s.listDeliveryZones(req.query);
  res.json({ status: "success", data: result });
});
export const createDeliveryZone = catchAsync(async (req, res) => {
  const data = await s.createDeliveryZone(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateDeliveryZone = catchAsync(async (req, res) => {
  const data = await s.updateDeliveryZone(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteDeliveryZone = catchAsync(async (req, res) => {
  await s.deleteDeliveryZone(req.params.id, req.user, req);
  res.json({ status: "success", message: "Delivery zone deleted" });
});
