import catchAsync from "../utils/catchAsync.js";
import * as brandService from "./brandService.js";

// ----- public -----
export const getBrands = catchAsync(async (req, res) => {
  const data = await brandService.getBrands(req.query);
  res.json({ status: "success", ...data });
});

export const getTopBrands = catchAsync(async (req, res) => {
  const data = await brandService.getTopBrands(req.query.limit);
  res.json({ status: "success", count: data.length, data });
});

export const getFeaturedBrands = catchAsync(async (req, res) => {
  const data = await brandService.getFeaturedBrands(req.query.limit);
  res.json({ status: "success", count: data.length, data });
});

export const getBrandsByCategory = catchAsync(async (req, res) => {
  const data = await brandService.getBrandsByCategory(req.params.categorySlug);
  res.json({ status: "success", data });
});

export const getBrand = catchAsync(async (req, res) => {
  const data = await brandService.getBrand(req.params.idOrSlug);
  res.json({ status: "success", data });
});

export const getBrandProducts = catchAsync(async (req, res) => {
  const data = await brandService.getBrandProducts(req.params.idOrSlug, req.query);
  res.json({ status: "success", ...data });
});

// ----- admin -----
export const getAllBrandsAdmin = catchAsync(async (req, res) => {
  const data = await brandService.getBrands(req.query, { admin: true });
  res.json({ status: "success", ...data });
});

export const getBrandStats = catchAsync(async (req, res) => {
  const data = await brandService.getBrandStats();
  res.json({ status: "success", data });
});

export const createBrand = catchAsync(async (req, res) => {
  const data = await brandService.createBrand(req.body);
  res.status(201).json({ status: "success", data });
});

export const bulkCreateBrands = catchAsync(async (req, res) => {
  const data = await brandService.bulkCreateBrands(req.body.brands);
  res.status(201).json({ status: "success", data });
});

export const updateBrand = catchAsync(async (req, res) => {
  const data = await brandService.updateBrand(req.params.id, req.body);
  res.json({ status: "success", data });
});

export const toggleActive = catchAsync(async (req, res) => {
  const data = await brandService.toggleActive(req.params.id);
  res.json({ status: "success", data });
});

export const toggleFeatured = catchAsync(async (req, res) => {
  const data = await brandService.toggleFeatured(req.params.id);
  res.json({ status: "success", data });
});

export const deleteBrand = catchAsync(async (req, res) => {
  const data = await brandService.deleteBrand(req.params.id, req.query.force === "true");
  res.json({ status: "success", message: "Brand deleted", data });
});
