import catchAsync from "../utils/catchAsync.js";
import * as service from "./returnService.js";

export const requestReturn = catchAsync(async (req, res) => {
  const data = await service.requestReturn(req.user, req.body, req);
  res.status(201).json({ status: "success", data });
});

export const listReturns = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await service.listReturns(req.query, req.user) });
});

export const getReturn = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await service.getReturn(req.params.id, req.user) });
});

export const updateReturnStatus = catchAsync(async (req, res) => {
  const data = await service.updateReturnStatus(
    req.params.id,
    req.body,
    req.user,
    req
  );
  res.json({ status: "success", data });
});

export const processQualityInspection = catchAsync(async (req, res) => {
  const data = await service.processQualityInspection(
    req.params.id,
    req.body,
    req.user,
    req
  );
  res.json({ status: "success", data });
});

export const processResolution = catchAsync(async (req, res) => {
  const data = await service.processResolution(
    req.params.id,
    req.body,
    req.user,
    req
  );
  res.json({ status: "success", data });
});

export const closeReturn = catchAsync(async (req, res) => {
  const data = await service.closeReturn(
    req.params.id,
    req.body,
    req.user,
    req
  );
  res.json({ status: "success", data });
});

export const getReturnWindowConfig = catchAsync(async (req, res) => {
  const data = await service.getReturnWindowConfig();
  res.json({ status: "success", data });
});
