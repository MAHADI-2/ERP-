import catchAsync from "../utils/catchAsync.js";
import * as s from "./operationsControlService.js";

export const assignUnassignedOrder = catchAsync(async (req, res) => {
  const data = await s.assignUnassignedOrder(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const bulkAssignUnassignedOrders = catchAsync(async (req, res) => {
  const data = await s.bulkAssignUnassignedOrders(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const assignShipmentToCoordinator = catchAsync(async (req, res) => {
  const data = await s.assignShipmentToCoordinator({ ...req.body, shipmentId: req.params.id }, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const decideFailedDelivery = catchAsync(async (req, res) => {
  const data = await s.decideFailedDelivery(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const delegateWarehouseWork = catchAsync(async (req, res) => {
  const data = await s.delegateWarehouseWork({ ...req.body, parentTaskId: req.params.parentTaskId }, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const bulkDelegateWarehouseWork = catchAsync(async (req, res) => {
  const data = await s.bulkDelegateWarehouseWork(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
