import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as s from "./codSettlementService.js";
import { parseCsv } from "./codSettlementService.js";

export const listSettlements = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await s.listSettlements(req.query, req.user),
  });
});

export const listPendingCod = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await s.listPendingCod(req.query, req.user),
  });
});

export const getSettlement = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await s.getSettlement(req.params.id, req.user),
  });
});

export const createSettlement = catchAsync(async (req, res) => {
  const data = await s.createSettlement(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});

export const recordRemittance = catchAsync(async (req, res) => {
  const data = await s.recordRemittance(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const verifySettlement = catchAsync(async (req, res) => {
  const data = await s.verifySettlement(
    req.params.id,
    req.user,
    req.body || {},
    req,
  );
  res.json({ status: "success", data });
});

export const disputeSettlement = catchAsync(async (req, res) => {
  const data = await s.disputeSettlement(
    req.params.id,
    req.user,
    { reason: req.body.reason },
    req,
  );
  res.json({ status: "success", data });
});

export const reconcileCodSettlements = catchAsync(async (req, res) => {
  if (!req.file) throw new AppError("CSV settlement file is required", 400);
  const text = req.file.buffer.toString("utf8");
  const { rows } = parseCsv(text);
  if (!rows.length) throw new AppError("CSV file contains no data rows", 400);
  const tolerance = req.body.tolerance !== undefined ? Number(req.body.tolerance) : 0.01;
  const data = await s.reconcileCodSettlements({ rows, actor: req.user, tolerance, req });
  res.json({ status: "success", data });
});
