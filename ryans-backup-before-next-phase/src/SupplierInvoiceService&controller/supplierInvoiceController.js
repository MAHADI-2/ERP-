import catchAsync from "../utils/catchAsync.js";
import * as s from "./supplierInvoiceService.js";

export const listSupplierInvoices = catchAsync(async (req, res) => {
  const result = await s.listSupplierInvoices(req.query);
  res.json({ status: "success", data: result });
});
export const getSupplierInvoice = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getSupplierInvoice(req.params.id) });
});
export const createSupplierInvoice = catchAsync(async (req, res) => {
  const data = await s.createSupplierInvoice(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateSupplierInvoice = catchAsync(async (req, res) => {
  const data = await s.updateSupplierInvoice(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSupplierInvoice = catchAsync(async (req, res) => {
  await s.deleteSupplierInvoice(req.params.id, req.user, req);
  res.json({ status: "success", message: "Supplier invoice deleted" });
});
export const recordSupplierInvoicePayment = catchAsync(async (req, res) => {
  const data = await s.recordSupplierInvoicePayment(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const getSupplierInvoiceSummary = catchAsync(async (req, res) => {
  const data = await s.getSupplierInvoiceSummary(req.query);
  res.json({ status: "success", data });
});
export const approveSupplierInvoice = catchAsync(async (req, res) => {
  const data = await s.approveSupplierInvoice(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const rejectSupplierInvoice = catchAsync(async (req, res) => {
  const data = await s.rejectSupplierInvoice(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
