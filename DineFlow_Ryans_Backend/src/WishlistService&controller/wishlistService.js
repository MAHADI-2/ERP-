import Wishlist from "../model/Wishlist.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import { decorate } from "../ProductService&controller/productService.js";

export const getWishlist = async (userId) => {
  const w = await Wishlist.findOne({ user: userId }).populate("products", "name slug images price discountPrice flashSale stock ratingAvg productCode sku");
  return (w ? w.products : []).map(decorate);
};

export const toggle = async (userId, productId) => {
  if (!(await Product.exists({ _id: productId }))) throw new AppError("Product not found", 404);
  const w = (await Wishlist.findOne({ user: userId })) || new Wishlist({ user: userId, products: [] });
  const idx = w.products.findIndex((p) => String(p) === productId);
  let added;
  if (idx >= 0) { w.products.splice(idx, 1); added = false; }
  else { w.products.push(productId); added = true; }
  await w.save();
  return { added, count: w.products.length };
};
