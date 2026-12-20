import catchAsync from "../utils/catchAsync.js";
import * as s from "./categoryService.js";

export const createCategory = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createCategory(req.body) }));

export const createBulkCategories = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createBulkCategories(req.body) }));

export const getCategories = catchAsync(async (req, res) => {
  const data = await s.getCategories();
  res.json({ status: "success", count: data.length, data });
});
export const getTopCategories = catchAsync(async (req, res) => {
  const data = await s.getTopCategories();
  res.json({ status: "success", count: data.length, data });
});
export const getCategoryTree = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getCategoryTree() }));
export const getCategoryMenu = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getCategoryMenu() }));
export const updateCategory = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateCategory(req.params.id, req.body) }));
export const deleteCategory = catchAsync(async (req, res) => {
  await s.deleteCategory(req.params.id);
  res.json({ status: "success", message: "Category deleted" });
});
