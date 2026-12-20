import catchAsync from "../utils/catchAsync.js";
import * as s from "./supplierService.js";

export const listSuppliers = catchAsync(async (req, res) => {
  const result = await s.listSuppliers(req.query);
  res.json({ status: "success", data: result });
});
export const getSupplier = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getSupplier(req.params.id) });
});
export const createSupplier = catchAsync(async (req, res) => {
  const data = await s.createSupplier(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateSupplier = catchAsync(async (req, res) => {
  const data = await s.updateSupplier(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSupplier = catchAsync(async (req, res) => {
  await s.deleteSupplier(req.params.id, req.user, req);
  res.json({ status: "success", message: "Supplier deleted" });
});
export const supplierPurchaseHistory = catchAsync(async (req, res) => {
  const data = await s.supplierPurchaseHistory(req.params.id);
  res.json({ status: "success", data });
});
export const recordSupplierPayment = catchAsync(async (req, res) => {
  const data = await s.recordSupplierPayment(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getSupplierOutstanding = catchAsync(async (req, res) => {
  const data = await s.getSupplierOutstanding(req.params.id);
  res.json({ status: "success", data });
});
