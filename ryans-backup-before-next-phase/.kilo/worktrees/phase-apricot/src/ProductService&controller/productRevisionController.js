import catchAsync from "../utils/catchAsync.js";
import * as s from "../ProductService&controller/productService.js";
import ProductRevision from "../model/ProductRevision.js";

export const getProductRevisions = catchAsync(async (req, res) => {
  const { id } = req.params;
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [revisions, total] = await Promise.all([
    ProductRevision.find({ product: id })
      .populate("actor", "name email role")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    ProductRevision.countDocuments({ product: id }),
  ]);

  res.json({
    status: "success",
    data: revisions,
    total,
    page,
    pages: Math.ceil(total / limit),
  });
});
