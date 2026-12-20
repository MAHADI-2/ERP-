import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as refundService from "./refundService.js";

export const listRefunds = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await refundService.listRefunds(req.query, req.user),
  });
});

export const getRefund = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await refundService.getRefund(req.params.id),
  });
});

export const getRefundCap = catchAsync(async (req, res) => {
  res.json({
    status: "success",
    data: await refundService.getRefundCap(req.params.id),
  });
});

export const createRefund = catchAsync(async (req, res) => {
  const { orderId, amount, reason, method, items, returnId } = req.body;
  if (!orderId) throw new AppError("orderId is required", 400);
  const data = await refundService.createRefundRequest({
    orderId,
    amount,
    reason,
    items,
    method,
    returnId,
    actor: req.user,
    req,
  });
  res.status(201).json({ status: "success", data });
});

export const approveRefund = catchAsync(async (req, res) => {
  const data = await refundService.approveRefund(
    req.params.id,
    req.user,
    { note: req.body?.note },
    req,
  );
  res.json({ status: "success", data });
});

export const rejectRefund = catchAsync(async (req, res) => {
  const data = await refundService.rejectRefund(
    req.params.id,
    req.user,
    { reason: req.body.reason },
    req,
  );
  res.json({ status: "success", data });
});

export const startProcessing = catchAsync(async (req, res) => {
  const data = await refundService.startRefundProcessing(
    req.params.id,
    req.user,
    req.body,
    req,
  );
  res.json({ status: "success", data });
});

export const completeRefund = catchAsync(async (req, res) => {
  const data = await refundService.completeRefund(
    req.params.id,
    req.user,
    req.body,
    req,
  );
  res.json({ status: "success", data });
});

export const failRefund = catchAsync(async (req, res) => {
  const data = await refundService.failRefund(
    req.params.id,
    req.user,
    { reason: req.body.reason },
    req,
  );
  res.json({ status: "success", data });
});
