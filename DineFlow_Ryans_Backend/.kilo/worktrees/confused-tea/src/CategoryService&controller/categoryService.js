import Category from "../model/Category.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import slugify from "../utils/slugify.js";
import Brand from "../model/Brand.js";

export const createCategory = async ({ name, image, parent, sortOrder, isTopCategory }) => {
  if (!name) throw new AppError("Category name is required", 400);
  return Category.create({ name, slug: slugify(name), image, parent: parent || null, sortOrder, isTopCategory: isTopCategory === true });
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

  return await Category.insertMany(formattedCategories);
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
  const byCat = new Map();
  for (const b of brands) {
    for (const cId of b.categories || []) {
      const k = String(cId);
      if (!byCat.has(k)) byCat.set(k, []);
      byCat.get(k).push({ _id: b._id, name: b.name, slug: b.slug, logo: b.logo });
    }
  }
  const attach = (node) => {
    node.brands = byCat.get(String(node._id)) || [];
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
  return cat;
};

export const deleteCategory = async (id) => {
  if (await Product.countDocuments({ category: id })) throw new AppError("Category has products", 409);
  if (await Category.countDocuments({ parent: id })) throw new AppError("Category has sub-categories", 409);
  const cat = await Category.findByIdAndDelete(id);
  if (!cat) throw new AppError("Category not found", 404);
  return cat;
};
