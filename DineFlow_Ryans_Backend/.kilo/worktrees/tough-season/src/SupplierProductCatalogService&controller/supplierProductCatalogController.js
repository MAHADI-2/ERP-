import catchAsync from "../utils/catchAsync.js";
import * as s from "./supplierProductCatalogService.js";

export const listSupplierCatalogs = catchAsync(async (req, res) => {
  const result = await s.listSupplierCatalogs(req.query);
  res.json({ status: "success", data: result });
});
export const getSupplierCatalog = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getSupplierCatalog(req.params.id) });
});
export const createSupplierCatalog = catchAsync(async (req, res) => {
  const data = await s.createSupplierCatalog(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateSupplierCatalog = catchAsync(async (req, res) => {
  const data = await s.updateSupplierCatalog(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSupplierCatalog = catchAsync(async (req, res) => {
  await s.deleteSupplierCatalog(req.params.id, req.user, req);
  res.json({ status: "success", message: "Supplier catalog deleted" });
});
export const getSupplierProductCosts = catchAsync(async (req, res) => {
  const data = await s.getSupplierProductCosts(req.params.productId);
  res.json({ status: "success", data });
});
