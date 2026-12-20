import catchAsync from "../utils/catchAsync.js";
import * as s from "./regionalService.js";

// Divisions
export const listDivisions = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listDivisions(req.query, req.user) }));
export const createDivision = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createDivision(req.body, req.user, req) }));
export const updateDivision = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateDivision(req.params.id, req.body, req.user, req) }));
export const deleteDivision = catchAsync(async (req, res) => {
  await s.deleteDivision(req.params.id, req.user, req);
  res.json({ status: "success", message: "Division deleted" });
});

// Districts
export const listDistricts = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listDistricts(req.query, req.user) }));
export const createDistrict = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createDistrict(req.body, req.user, req) }));
export const updateDistrict = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateDistrict(req.params.id, req.body, req.user, req) }));
export const deleteDistrict = catchAsync(async (req, res) => {
  await s.deleteDistrict(req.params.id, req.user, req);
  res.json({ status: "success", message: "District deleted" });
});

// Upazilas
export const listUpazilas = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listUpazilas(req.query, req.user) }));
export const createUpazila = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createUpazila(req.body, req.user, req) }));
export const updateUpazila = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateUpazila(req.params.id, req.body, req.user, req) }));
export const deleteUpazila = catchAsync(async (req, res) => {
  await s.deleteUpazila(req.params.id, req.user, req);
  res.json({ status: "success", message: "Upazila deleted" });
});

// Warehouses
export const listWarehouses = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listWarehouses(req.query, req.user) }));
export const getWarehouse = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getWarehouse(req.params.id, req.user) }));
export const createWarehouse = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createWarehouse(req.body, req.user, req) }));
export const updateWarehouse = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateWarehouse(req.params.id, req.body, req.user, req) }));
export const deleteWarehouse = catchAsync(async (req, res) => {
  await s.deleteWarehouse(req.params.id, req.user, req);
  res.json({ status: "success", message: "Warehouse deleted" });
});
export const assignWarehouseManager = catchAsync(async (req, res) => {
  const data = await s.assignWarehouseManager(req.params.id, req.body.managerId, req.user, req);
  res.json({ status: "success", data });
});
