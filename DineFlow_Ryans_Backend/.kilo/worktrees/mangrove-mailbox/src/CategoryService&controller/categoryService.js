import mongoose from "mongoose";
import Category from "../model/Category.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import slugify from "../utils/slugify.js";
import Brand from "../model/Brand.js";
import { invalidateCategoryCaches } from "../utils/categoryCacheInvalidation.js";

export const createCategory = async ({ name, image, parent, sortOrder, isTopCategory }) => {
  if (!name) throw new AppError("Category name is required", 400);
  const category = await Category.create({ name, slug: slugify(name), image, parent: parent || null, sortOrder, isTopCategory: isTopCategory === true });
  await invalidateCategoryCaches();
  return category;
};


export const createBulkCategories = async (inputData) => {
  // যদি ডেটা { categories: [...] } আকারে আসে, তবে ভেতরের অ্যারেটি নিয়ে নেব
  const categoriesArray = Array.isArray(inputData) ? inputData : inputData.categories;

  if (!categoriesArray || !Array.isArray(categoriesArray) || categoriesArray.length === 0) {
    throw new AppError("Categories array is required", 400);
  }

  const formattedCategories = categoriesArray.map(cat => ({
    ...cat,
    slug: slugify(cat.name),
    parent: cat.parent || null,
  }));

  const categories = await Category.insertMany(formattedCategories);
  await invalidateCategoryCaches();
  return categories;
};



export const getCategories = () => Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });

export const getTopCategories = () => Category.find({ isActive: true, isTopCategory: true }).sort({ sortOrder: 1, name: 1 });

// nested tree for navbar / mega menu
export const getCategoryTree = async () => {
  const all = await Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
  const byId = new Map(all.map((c) => [String(c._id), { ...c, children: [] }]));
  const roots = [];
  for (const c of byId.values()) {
    if (c.parent && byId.has(String(c.parent))) byId.get(String(c.parent)).children.push(c);
    else roots.push(c);
  }
  // categories that appear under more than one menu
  for (const c of byId.values()) {
    for (const p of c.alsoUnder || []) {
      if (byId.has(String(p))) byId.get(String(p)).children.push(c);
    }
  }
  return roots;
};

// mega menu: category tree where every node also carries its brands
// (Top menu -> group -> item -> "All Brands / Acer / Apple ..." flyout)
export const getCategoryMenu = async () => {
  const [tree, brands] = await Promise.all([
    getCategoryTree(),
    Brand.find({ isActive: true }).select("name slug logo categories sortOrder").sort({ sortOrder: 1, name: 1 }).lean(),
  ]);
  const brandsByCategory = new Map();
  for (const b of brands) {
    for (const cId of b.categories || []) {
      const k = String(cId);
      if (!brandsByCategory.has(k)) brandsByCategory.set(k, new Map());
      brandsByCategory.get(k).set(String(b._id), { _id: b._id, name: b.name, slug: b.slug, logo: b.logo });
    }
  }

  const categoryIds = new Set();
  const collectCategoryIds = (node) => {
    categoryIds.add(String(node._id));
    for (const child of node.children || []) collectCategoryIds(child);
  };
  tree.forEach(collectCategoryIds);

  if (categoryIds.size) {
    const productBrandRows = await Product.aggregate([
      {
        $match: {
          category: { $in: [...categoryIds].map((id) => new mongoose.Types.ObjectId(id)) },
          brand: { $ne: null },
          isActive: true,
          status: "published",
        },
      },
      { $group: { _id: { category: "$category", brand: "$brand" } } },
      {
        $lookup: {
          from: Brand.collection.name,
          localField: "_id.brand",
          foreignField: "_id",
          as: "brand",
        },
      },
      { $unwind: "$brand" },
      { $match: { "brand.isActive": true } },
      {
        $project: {
          category: "$_id.category",
          brand: { _id: "$brand._id", name: "$brand.name", slug: "$brand.slug", logo: "$brand.logo" },
        },
      },
    ]);
    for (const row of productBrandRows) {
      const key = String(row.category);
      if (!brandsByCategory.has(key)) brandsByCategory.set(key, new Map());
      brandsByCategory.get(key).set(String(row.brand._id), row.brand);
    }
  }

  const attach = (node) => {
    const categoryIdsInBranch = new Set();
    const collectBranch = (current) => {
      categoryIdsInBranch.add(String(current._id));
      for (const child of current.children || []) collectBranch(child);
    };
    collectBranch(node);
    const nodeBrands = new Map();
    for (const categoryId of categoryIdsInBranch) {
      for (const [brandId, brand] of brandsByCategory.get(categoryId) || []) {
        nodeBrands.set(brandId, brand);
      }
    }
    node.brands = [...nodeBrands.values()].sort((a, b) => a.name.localeCompare(b.name));
    node.children.forEach(attach);
    return node;
  };
  return tree.map(attach);
};

export const updateCategory = async (id, body) => {
  const cat = await Category.findById(id);
  if (!cat) throw new AppError("Category not found", 404);
  if (body.name && body.name !== cat.name) body.slug = slugify(body.name);
  Object.assign(cat, body);
  await cat.save();
  await invalidateCategoryCaches();
  return cat;
};

export const deleteCategory = async (id) => {
  if (await Product.countDocuments({ category: id })) throw new AppError("Category has products", 409);
  if (await Category.countDocuments({ parent: id })) throw new AppError("Category has sub-categories", 409);
  const cat = await Category.findByIdAndDelete(id);
  if (!cat) throw new AppError("Category not found", 404);
  await invalidateCategoryCaches();
  return cat;
};
