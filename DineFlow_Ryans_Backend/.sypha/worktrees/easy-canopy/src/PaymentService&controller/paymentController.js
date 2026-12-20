import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as s from "./paymentService.js";

const transactionId = (req) => {
  const tranId = req.params.tranId || req.body?.tran_id;
  if (!tranId) throw new AppError("Missing transaction ID", 400);
  if (req.params.tranId && req.body?.tran_id && req.params.tranId !== req.body.tran_id) {
    throw new AppError("Invalid payment transaction", 400);
  }
  return tranId;
};

export const init = catchAsync(async (req, res) => {
  const { gatewayUrl } = await s.startPayment(req.user._id, req.body);
  res.status(201).json({ gatewayUrl, data: { gatewayUrl } });
});

export const success = catchAsync(async (req, res) => {
  const tranId = transactionId(req);
  await s.handleSuccess(tranId, req.body);
  res.redirect(`${s.getClientUrl()}/payment/success?tranId=${encodeURIComponent(tranId)}`);
});

export const fail = catchAsync(async (req, res) => {
  const tranId = transactionId(req);
  await s.handleFailure(tranId);
  res.redirect(`${s.getClientUrl()}/payment/fail`);
});

export const cancel = catchAsync(async (req, res) => {
  const tranId = transactionId(req);
  await s.handleFailure(tranId, true);
  res.redirect(`${s.getClientUrl()}/payment/cancel`);
});

export const ipn = catchAsync(async (req, res) => {
  const signature = req.headers["x-webhook-signature"] || req.body?.signature;
  const webhookSecret = req.body?.webhookSecret || undefined;
  await s.handleIpn(req.body, { signature, webhookSecret });
  res.status(200).send("OK");
});
