import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import { COMPARE_MAX } from "../utils/constants.js";
import { decorate } from "../ProductService&controller/productService.js";

const num = (v) => {
  const m = String(v || "").match(/[\d.]+/);
  return m ? parseFloat(m[0]) : null;
};

// Smart compare: side-by-side specs, highlights only differing specs, and picks winners
export const compare = async (idsCsv) => {
  const ids = String(idsCsv || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (ids.length < 2) throw new AppError("Provide at least 2 product ids", 400);
  if (ids.length > COMPARE_MAX) throw new AppError(`You can compare up to ${COMPARE_MAX} products`, 400);

  const products = (await Product.find({ _id: { $in: ids }, isActive: true }).populate("brand", "name")).map(decorate);
  if (products.length < 2) throw new AppError("Products not found", 404);

  const keys = [...new Set(products.flatMap((p) => Object.keys(p.specs || {})))];
  const rows = keys.map((k) => {
    const values = products.map((p) => (p.specs ? p.specs[k] : undefined) ?? "-");
    return { spec: k, values, isDifferent: new Set(values).size > 1 };
  });

  const cheapest = products.reduce((a, b) => (a.finalPrice <= b.finalPrice ? a : b));
  const topRated = products.reduce((a, b) => (a.ratingAvg >= b.ratingAvg ? a : b));
  // value score: rating weight vs price (simple, explainable)
  const score = (p) => (p.ratingAvg || 3) / Math.log10(p.finalPrice + 10) + (p.inStock ? 0.2 : 0) + (p.warrantyMonths || 0) / 100;
  const bestValue = products.reduce((a, b) => (score(a) >= score(b) ? a : b));

  return {
    products: products.map((p) => ({
      _id: p._id, name: p.name, image: p.images[0], brand: p.brand?.name, price: p.price, finalPrice: p.finalPrice,
      rating: p.ratingAvg, warrantyMonths: p.warrantyMonths, inStock: p.inStock,
    })),
    specs: rows,
    onlyDifferences: rows.filter((r) => r.isDifferent),
    verdict: { cheapest: cheapest._id, topRated: topRated._id, bestValue: bestValue._id },
  };
};
