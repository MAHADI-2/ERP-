import catchAsync from "../utils/catchAsync.js";
import * as s from "./supplierPaymentService.js";

export const listSupplierPayments = catchAsync(async (req, res) => {
  const result = await s.listSupplierPayments(req.query);
  res.json({ status: "success", data: result });
});
export const createSupplierPayment = catchAsync(async (req, res) => {
  const data = await s.createSupplierPayment(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getSupplierPayment = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getSupplierPayment(req.params.id) });
});
export const updateSupplierPayment = catchAsync(async (req, res) => {
  const data = await s.updateSupplierPayment(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSupplierPayment = catchAsync(async (req, res) => {
  await s.deleteSupplierPayment(req.params.id, req.user, req);
  res.json({ status: "success", message: "Supplier payment deleted" });
});
export const supplierPaymentSummary = catchAsync(async (req, res) => {
  const data = await s.supplierPaymentSummary(req.query);
  res.json({ status: "success", data });
});
