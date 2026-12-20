import catchAsync from "../utils/catchAsync.js";
import * as s from "./courierService.js";

export const listShipments = catchAsync(async (req, res) => {
  const result = await s.listShipments(req.query, req.user);
  res.json({ status: "success", data: result });
});

export const listReadyShipmentOrders = catchAsync(async (req, res) => {
  const data = await s.listReadyShipmentOrders(req.user);
  res.json({ status: "success", data });
});

export const listCustomerContactFollowUps = catchAsync(async (req, res) => {
  const data = await s.listCustomerContactFollowUps(req.user, req.query);
  res.json({ status: "success", data });
});

export const recordCustomerContact = catchAsync(async (req, res) => {
  const data = await s.recordCustomerContact(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const getShipment = catchAsync(async (req, res) => {
  const data = await s.getShipment(req.params.id, req.user);
  res.json({ status: "success", data });
});

export const createShipment = catchAsync(async (req, res) => {
  const data = await s.createShipment(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const createShipmentsBulk = catchAsync(async (req, res) => {
  const data = await s.createShipmentsBulk(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const updateShipmentStatus = catchAsync(async (req, res) => {
  const data = await s.updateShipmentStatus(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const recordDeliveryAttempt = catchAsync(async (req, res) => {
  const data = await s.recordDeliveryAttempt(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const decideFailedDelivery = catchAsync(async (req, res) => {
  const data = await s.decideFailedDelivery(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const recordCODCollection = catchAsync(async (req, res) => {
  const data = await s.recordCODCollection(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const settleCOD = catchAsync(async (req, res) => {
  const data = await s.settleCOD(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const cancelShipment = catchAsync(async (req, res) => {
  const data = await s.cancelShipment(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const getShipmentAnalytics = catchAsync(async (req, res) => {
  const data = await s.getShipmentAnalytics(req.query, req.user);
  res.json({ status: "success", data });
});
