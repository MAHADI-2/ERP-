import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as s from "./productService.js";
import * as emi from "../EMIService&controller/emiService.js";

export const createProduct = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.createProduct(req.body, req.user, req) }));
export const uploadProductImages = catchAsync(async (req, res) => {
  if (!req.files?.length) throw new AppError("No product images uploaded", 400);
  res.status(201).json({
    status: "success",
    data: req.files.map((file) => ({ url: file.path, publicId: file.filename })),
  });
});
export const getProducts = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.getProducts(req.query, req.user)) }));
export const lookupBarcode = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await s.lookupBarcode(req.query.value) })
);
export const assignProductBarcode = catchAsync(async (req, res) =>
  res.json({
    status: "success",
    data: await s.assignProductBarcode(req.params.id, req.body, req.user, req),
  })
);
export const getCategoryPrices = catchAsync(async (req, res) =>
  res.json({ status: "success", ...(await s.getCategoryPrices(req.params.categoryName, req.query)) })
);
export const getFilters = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getFilters(req.query.category) }));
export const getCollections = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getCollections(req.query.limit) }));
export const suggest = catchAsync(async (req, res) => res.json({ status: "success", data: await s.suggest(req.query.q) }));
export const getFlashSales = catchAsync(async (req, res) => {
  const data = await s.getFlashSales();
  res.json({ status: "success", count: data.length, data });
});
export const getRecentlyViewed = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getRecentlyViewed(req.user?._id) }));
export const getProduct = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getProduct(req.params.idOrSlug, req.user?._id) }));
export const getPriceHistory = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getPriceHistory(req.params.id) }));
export const updateProduct = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateProduct(req.params.id, req.body, req.user, req) }));
export const setFlashSale = catchAsync(async (req, res) => res.json({ status: "success", data: await s.setFlashSale(req.params.id, req.body) }));
export const removeFlashSale = catchAsync(async (req, res) => res.json({ status: "success", data: await s.removeFlashSale(req.params.id) }));
export const deleteProduct = catchAsync(async (req, res) => {
  await s.deleteProduct(req.params.id);
  res.json({ status: "success", message: "Product deleted" });
});

// Product approval workflow
export const submitProductForApproval = catchAsync(async (req, res) => {
  const data = await s.submitProductForApproval(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const approveProduct = catchAsync(async (req, res) => {
  const data = await s.approveProduct(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const publishProduct = catchAsync(async (req, res) => {
  const data = await s.publishProduct(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const rejectProduct = catchAsync(async (req, res) => {
  const data = await s.rejectProduct(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const archiveProduct = catchAsync(async (req, res) => {
  const data = await s.archiveProduct(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const suspendProduct = catchAsync(async (req, res) => {
  const data = await s.suspendProduct(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const reactivateProduct = catchAsync(async (req, res) => {
  const data = await s.reactivateProduct(req.params.id, req.user, req);
  res.json({ status: "success", data });
});

// Bulk operations
export const bulkUpdateProducts = catchAsync(async (req, res) => {
  const data = await s.bulkUpdateProducts(req.body.ids || [], req.body.updates || {}, req.user, req);
  res.json({ status: "success", data });
});

// Product analytics
export const getProductSalesHistory = catchAsync(async (req, res) => {
  const data = await s.getProductSalesHistory(req.params.id);
  res.json({ status: "success", data });
});
export const getProductProfitMargin = catchAsync(async (req, res) => {
  const data = await s.getProductProfitMargin(req.params.id);
  res.json({ status: "success", data });
});

// EMI
export const emiBanks = catchAsync(async (req, res) => res.json({ status: "success", data: emi.banks() }));
export const emiCalculate = catchAsync(async (req, res) => res.json({ status: "success", data: emi.calculate(req.query) }));
