import mongoose from "mongoose";
import Brand from "../model/Brand.js";
import Product from "../model/Product.js";
import Category from "../model/Category.js";
import AppError from "../utils/AppError.js";
import slugify from "../utils/slugify.js";
import { withCatalogDescendants } from "../utils/categoryTree.js";

const toBool = (v) => (v === undefined ? undefined : v === true || v === "true");

// find brand by mongo id OR slug
const findBrand = async (idOrSlug) => {
  const query = mongoose.isValidObjectId(idOrSlug) ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() };
  const brand = await Brand.findOne(query).populate("categories", "name slug");
  if (!brand) throw new AppError("Brand not found", 404);
  return brand;
};

const findCategory = (idOrSlug) =>
  mongoose.isValidObjectId(idOrSlug) ? Category.findById(idOrSlug) : Category.findOne({ slug: idOrSlug.toLowerCase() });

// ---------- CREATE ----------
export const createBrand = async (body) => {
  if (!body.name) throw new AppError("Brand name is required", 400);
  const slug = slugify(body.name);
  if (await Brand.findOne({ slug })) throw new AppError("Brand already exists", 409);
  return Brand.create({ ...body, slug });
};

export const bulkCreateBrands = async (list = []) => {
  if (!Array.isArray(list) || !list.length) throw new AppError("Send an array of brands", 400);
  const docs = list.map((b) => ({ ...b, slug: slugify(b.name) }));
  const result = await Brand.insertMany(docs, { ordered: false }).catch((e) => {
    if (e.insertedDocs) return e.insertedDocs;
    throw e;
  });
  return { inserted: result.length, requested: list.length };
};

// ---------- READ ----------
// GET /brands?search=&category=&featured=&active=&sort=&page=&limit=
export const getBrands = async (q = {}, { admin = false } = {}) => {
  const filter = {};
  if (!admin) filter.isActive = true;
  else if (q.active !== undefined) filter.isActive = toBool(q.active);

  if (q.featured !== undefined) filter.isFeatured = toBool(q.featured);
  if (q.search) filter.name = { $regex: q.search, $options: "i" };

  if (q.category) {
    const cat = await findCategory(q.category);
    if (!cat) return { brands: [], total: 0, page: 1, pages: 0 };
    filter.categories = cat._id;
  }

  const sortMap = {
    name: { name: 1 },
    "-name": { name: -1 },
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    order: { sortOrder: 1, name: 1 },
  };
  const sort = sortMap[q.sort] || sortMap.order;

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 50, 1), 200);

  const [brands, total] = await Promise.all([
    Brand.find(filter).populate("categories", "name slug").sort(sort).skip((page - 1) * limit).limit(limit),
    Brand.countDocuments(filter),
  ]);
  return { brands, total, page, pages: Math.ceil(total / limit) };
};
 
export const getTopBrands = (limit = 12) =>
  Brand.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).limit(Number(limit) || 12);
export const getBrand = (idOrSlug) => findBrand(idOrSlug);

export const getFeaturedBrands = (limit = 12) =>
  Brand.find({ isFeatured: true, isActive: true }).sort({ sortOrder: 1, name: 1 }).limit(Number(limit) || 12);

// brands that have products in a given category (used by listing page "Brand" filter)
export const getBrandsByCategory = async (categorySlug) => {
  const cat = await findCategory(categorySlug);
  if (!cat) throw new AppError("Category not found", 404);

  const rows = await Product.aggregate([
   { $match: { category: { $in: (await withCatalogDescendants([cat._id])).map((id) => new mongoose.Types.ObjectId(id)) }, isActive: true } },
    { $group: { _id: "$brand", productCount: { $sum: 1 } } },
    { $lookup: { from: "brands", localField: "_id", foreignField: "_id", as: "brand" } },
    { $unwind: "$brand" },
    { $match: { "brand.isActive": true } },
    {
      $project: {
        _id: "$brand._id",
        name: "$brand.name",
        slug: "$brand.slug",
        logo: "$brand.logo",
        productCount: 1,
      },
    },
    { $sort: { name: 1 } },
  ]);
  return { category: { _id: cat._id, name: cat.name, slug: cat.slug }, brands: rows };
};

// products of a brand with filters: category, price range, stock, sort, pagination
export const getBrandProducts = async (idOrSlug, q = {}) => {
  const brand = await findBrand(idOrSlug);
  const filter = { brand: brand._id, isActive: true };

  if (q.category) {
    const cat = await findCategory(q.category);
    filter.category = cat ? cat._id : null;
  }
  if (q.minPrice || q.maxPrice) {
    filter.price = {};
    if (q.minPrice) filter.price.$gte = Number(q.minPrice);
    if (q.maxPrice) filter.price.$lte = Number(q.maxPrice);
  }
  if (toBool(q.inStock)) filter.stock = { $gt: 0 };
  if (q.search) filter.name = { $regex: q.search, $options: "i" };

  const sortMap = {
    "price-asc": { price: 1 },
    "price-desc": { price: -1 },
    newest: { createdAt: -1 },
    name: { name: 1 },
  };
  const sort = sortMap[q.sort] || sortMap.newest;

  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 20, 1), 100);

  const [products, total] = await Promise.all([
    Product.find(filter).populate("category", "name slug").sort(sort).skip((page - 1) * limit).limit(limit),
    Product.countDocuments(filter),
  ]);
  return { brand, products, total, page, pages: Math.ceil(total / limit) };
};

// admin dashboard: product count, stock, price range per brand
export const getBrandStats = async () => {
  const stats = await Product.aggregate([
    {
      $group: {
        _id: "$brand",
        totalProducts: { $sum: 1 },
        inStock: { $sum: { $cond: [{ $gt: ["$stock", 0] }, 1, 0] } },
        minPrice: { $min: "$price" },
        maxPrice: { $max: "$price" },
        avgPrice: { $avg: "$price" },
      },
    },
    { $lookup: { from: "brands", localField: "_id", foreignField: "_id", as: "brand" } },
    { $unwind: "$brand" },
    {
      $project: {
        _id: 0,
        brandId: "$brand._id",
        name: "$brand.name",
        slug: "$brand.slug",
        isActive: "$brand.isActive",
        totalProducts: 1,
        inStock: 1,
        minPrice: 1,
        maxPrice: 1,
        avgPrice: { $round: ["$avgPrice", 0] },
      },
    },
    { $sort: { totalProducts: -1 } },
  ]);
  const totalBrands = await Brand.countDocuments();
  return { totalBrands, brandsWithProducts: stats.length, stats };
};

// ---------- UPDATE ----------
export const updateBrand = async (id, body) => {
  const brand = await Brand.findById(id);
  if (!brand) throw new AppError("Brand not found", 404);

  if (body.name && body.name !== brand.name) {
    const slug = slugify(body.name);
    if (await Brand.findOne({ slug, _id: { $ne: id } })) throw new AppError("Brand name already used", 409);
    body.slug = slug;
  } else {
    delete body.slug;
  }
  Object.assign(brand, body);
  await brand.save();
  return brand;
};

export const toggleActive = async (id) => {
  const brand = await Brand.findById(id);
  if (!brand) throw new AppError("Brand not found", 404);
  brand.isActive = !brand.isActive;
  await brand.save();
  return brand;
};

export const toggleFeatured = async (id) => {
  const brand = await Brand.findById(id);
  if (!brand) throw new AppError("Brand not found", 404);
  brand.isFeatured = !brand.isFeatured;
  await brand.save();
  return brand;
};

// ---------- DELETE ----------
export const deleteBrand = async (id, force = false) => {
  const brand = await Brand.findById(id);
  if (!brand) throw new AppError("Brand not found", 404);

  const productCount = await Product.countDocuments({ brand: id });
  if (productCount > 0 && !force) {
    throw new AppError(`Brand has ${productCount} products. Use ?force=true to delete brand and its products`, 409);
  }
  if (productCount > 0) await Product.deleteMany({ brand: id });
  await brand.deleteOne();
  return { deletedProducts: productCount };
};
