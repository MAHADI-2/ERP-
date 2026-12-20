import mongoose from "mongoose";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Brand from "../model/Brand.js";
import Category from "../model/Category.js";
import PriceHistory from "../model/PriceHistory.js";
import ProductRevision from "../model/ProductRevision.js";
import RecentView from "../model/RecentView.js";
import Inventory from "../model/Inventory.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import slugify from "../utils/slugify.js";
import { withCatalogDescendants, withDescendants } from "../utils/categoryTree.js";
import { effectivePrice, isFlashActive } from "../utils/pricing.js";
import * as alertService from "../AlertService&controller/alertService.js";
import * as emiService from "../EMIService&controller/emiService.js";
import { auditLog } from "../utils/auditLogger.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import {
  resolveSellingPrice,
  validatePrice,
  validateSku,
} from "../PricingService&controller/pricingService.js";

const toBool = (v) => v === true || v === "true";
const csv = (v) => (v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : []);
const requestedSpecs = (query) => {
  let specs = query.specs;
  if (typeof specs === "string") {
    try {
      specs = JSON.parse(specs);
    } catch {
      specs = {};
    }
  }
  const result = specs && typeof specs === "object" ? { ...specs } : {};
  for (const [key, value] of Object.entries(query)) {
    const match = key.match(/^specs\[(.+)\]$/);
    if (match) result[match[1]] = value;
  }
  return result;
};

/**
 * Record a product revision (create/update/approve/publish/etc.) for audit trail.
 * Captures field-level diff, full snapshot, actor, and timestamps.
 */
export const recordRevision = async ({
  product,
  action,
  actor,
  previousStatus,
  changes = {},
  metadata = {},
  req = null,
}) => {
  const snapshot = {
    _id: product._id,
    name: product.name,
    sku: product.sku,
    barcode: product.barcode,
    price: product.price,
    compareAt: product.compareAt,
    wholesale: product.wholesale,
    discountPrice: product.discountPrice,
    purchaseCost: product.purchaseCost,
    stock: product.stock,
    status: product.status,
    brand: product.brand,
    category: product.category,
    subcategory: product.subcategory,
    company: product.company,
    isActive: product.isActive,
    updatedAt: product.updatedAt,
  };

  try {
    await ProductRevision.create({
      product: product._id,
      action,
      actor: actor ? actor._id : null,
      actorName: actor ? actor.name : null,
      previousStatus,
      newStatus: product.status,
      changes,
      snapshot,
      metadata,
    });
  } catch { /* revision recording must never break the main flow */ }
};

export const decorate = (p) => {
  const o = p.toObject ? p.toObject({ flattenMaps: true }) : p;
  o.finalPrice = effectivePrice(p);
  o.flashActive = isFlashActive(p);
  o.discountPercent = o.price > o.finalPrice ? Math.round(((o.price - o.finalPrice) / o.price) * 100) : 0;
  o.inStock = o.stock > 0;
  return o;
};


const resolveIds = async (Model, values) => {
  if (!values.length) return [];
  const ids = values.filter((v) => mongoose.isValidObjectId(v));
  const slugs = values.filter((v) => !mongoose.isValidObjectId(v)).map((s) => s.toLowerCase());
  const docs = await Model.find({ $or: [{ _id: { $in: ids } }, { slug: { $in: slugs } }] }).select("_id");
  return docs.map((d) => d._id);
};

const record = (product) => PriceHistory.create({ product: product._id, price: effectivePrice(product) });

// ---------- CREATE ----------
export const createProduct = async (body, actor, req = null) => {
  if (!body.name) throw new AppError("Product name is required", 400);
  if (body.brand && !(await Brand.findById(body.brand))) throw new AppError("Brand not found", 404);
  if (body.category && !(await Category.findById(body.category))) throw new AppError("Category not found", 404);
  if (body.subcategory && !(await Category.findById(body.subcategory))) throw new AppError("Subcategory not found", 404);

  // Validate top-level fields
  if (body.price !== undefined) validatePrice(body.price, "price");
  if (body.discountPrice !== undefined) validatePrice(body.discountPrice, "discountPrice");
  if (body.purchaseCost !== undefined) validatePrice(body.purchaseCost, "purchaseCost");
  if (body.compareAt !== undefined) validatePrice(body.compareAt, "compareAt");
  if (body.wholesale !== undefined) validatePrice(body.wholesale, "wholesale");

  // Validate top-level SKU/barcode uniqueness
  if (body.sku) {
    validateSku(body.sku);
    const existing = await Product.findOne({ sku: body.sku });
    if (existing) throw new AppError(`Product SKU already exists: ${body.sku}`, 409);
  }
  if (body.barcode) {
    validateSku(body.barcode);
    const existing = await Product.findOne({ barcode: body.barcode });
    if (existing) throw new AppError(`Product barcode already exists: ${body.barcode}`, 409);
  }

  // Validate variant SKUs/barcodes are unique across the catalog
  const variants = Array.isArray(body.variants) ? body.variants : [];
  const seenSkus = new Set();
  const seenBarcodes = new Set();
  for (const v of variants) {
    if (v.sku) {
      validateSku(v.sku);
      if (seenSkus.has(v.sku)) throw new AppError(`Duplicate variant SKU: ${v.sku}`, 409);
      seenSkus.add(v.sku);
      const existing = await ProductVariant.findOne({ sku: v.sku });
      if (existing) throw new AppError(`Variant SKU already exists: ${v.sku}`, 409);
    }
    if (v.barcode) {
      validateSku(v.barcode);
      if (seenBarcodes.has(v.barcode)) throw new AppError(`Duplicate variant barcode: ${v.barcode}`, 409);
      seenBarcodes.add(v.barcode);
      const existing = await ProductVariant.findOne({ barcode: v.barcode });
      if (existing) throw new AppError(`Variant barcode already exists: ${v.barcode}`, 409);
    }
  }

  const slug = `${slugify(body.name)}-${Date.now().toString(36)}`;
  const p = await Product.create({ ...body, slug, status: "draft" });
  await record(p);
  await recordRevision({ product: p, action: "create", actor, previousStatus: null, changes: { status: { before: null, after: "draft" } }, req });
  try { await auditLog({ user: actor, action: "product.create", entity: "Product", entityId: p._id, changes: { name: p.name, sku: p.sku, status: "draft" }, req }); } catch { /* ignore */ }
  return decorate(p);
};

// ---------- LIST with full filter/sort ----------
// ?category=laptop&brand=asus,hp&minPrice&maxPrice&inStock=true&search=&sort=&page&limit&featured=true&specs[RAM]=16GB



export const getProducts = async (q = {}, user = null) => {
  const filter = { isActive: true };
  const isEmployeeUser = user && typeof user.isEmployee === "function" ? user.isEmployee() : false;
  const isSalesRepresentative = isEmployeeUser && normalizeRole(user.role) === "sales-representative";
  let assignedWarehouseIds = null;
  let stockedProductIds = [];

  // Scope products to a single company when requested (e.g. staff create-order
  // search). Without a company parameter the existing public behaviour is kept.
  if (isEmployeeUser && user.company && mongoose.isValidObjectId(user.company)) {
    if (isSalesRepresentative) {
      filter.$and = [
        {
          $or: [
            { company: user.company },
          ],
        },
      ];
    } else {
      filter.company = user.company;
    }
  } else if (q.company && mongoose.isValidObjectId(q.company)) {
    filter.company = q.company;
  }

  // Sales reps search their company catalog and products physically stocked
  // in their company's assigned warehouses, including legacy unscoped products.
  if (isSalesRepresentative) {
    assignedWarehouseIds = await getAssignedWarehouseIds(user);
    if (!assignedWarehouseIds || assignedWarehouseIds.length === 0) {
      return { products: [], total: 0, page: 1, pages: 0 };
    }
    if (user.company && mongoose.isValidObjectId(user.company)) {
      assignedWarehouseIds = await Warehouse.find({
        _id: { $in: assignedWarehouseIds },
        company: user.company,
        isActive: true,
      }).distinct("_id");
      if (!assignedWarehouseIds.length) {
        return { products: [], total: 0, page: 1, pages: 0 };
      }
      stockedProductIds = await Inventory.find({
        warehouse: { $in: assignedWarehouseIds },
      }).distinct("product");
      if (stockedProductIds.length) {
        filter.$and[0].$or.push({ _id: { $in: stockedProductIds } });
      }
    }
  }

  const cats = await resolveIds(Category, csv(q.category));
  if (q.category && !cats.length) return { products: [], total: 0, page: 1, pages: 0 };
  if (cats.length) {
    filter.category = { $in: await withCatalogDescendants(cats) };
  }

  const brands = await resolveIds(Brand, csv(q.brand));
  if (q.brand && !brands.length) return { products: [], total: 0, page: 1, pages: 0 };
  if (brands.length) filter.brand = { $in: brands };

  if (q.minPrice || q.maxPrice) {
    filter.price = {};
    if (q.minPrice) filter.price.$gte = Number(q.minPrice);
    if (q.maxPrice) filter.price.$lte = Number(q.maxPrice);
  }
  // For employees, inStock is an availability annotation, not a visibility
  // filter. Product visibility and stock availability remain separate concepts.
  // Public behaviour (filter by Product.stock) is preserved when no user context.
  if (toBool(q.inStock) && !assignedWarehouseIds) {
    filter.stock = { $gt: 0 };
  }
  if (q.tag) filter.tags = { $in: csv(q.tag).map((t) => t.toLowerCase()) };
  if (toBool(q.featured)) filter.isFeatured = true;
  if (toBool(q.emi)) filter.emiAvailable = true;
  if (toBool(q.missingCost)) {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ purchaseCost: { $lte: 0 } }, { purchaseCost: { $exists: false } }] },
    ];
  }
  if (q.componentType) filter.componentType = q.componentType;
  if (q.status) filter.status = q.status;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { sku: { $regex: q.search, $options: "i" } },
      { barcode: { $regex: q.search, $options: "i" } },
      { tags: { $regex: q.search, $options: "i" } },
    ];
  }

  for (const [key, value] of Object.entries(requestedSpecs(q))) {
    const selected = csv(value);
    if (selected.length) filter[`specs.${key}`] = { $in: selected };
  }

  const sortMap = {
    price_asc: { discountPrice: 1, price: 1 },
    price_desc: { discountPrice: -1, price: -1 },
    newest: { createdAt: -1 },
    popular: { sold: -1 },
    rating: { ratingAvg: -1, ratingCount: -1 },
  };
  const sort = sortMap[q.sort] || sortMap.newest;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 20, 1), 100);

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("brand", "name slug logo")
      .populate("category", "name slug")
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  let result = products.map(decorate);

  // For employees, annotate stock availability from Inventory (single source of
  // truth) at the employee's assigned warehouses instead of the derived
  // Product.stock counter. Products without stock remain visible but are
  // marked out of stock.
  if (assignedWarehouseIds && assignedWarehouseIds.length && result.length) {
    const inventoryRows = await Inventory.find({
      product: { $in: result.map((p) => p._id) },
      warehouse: { $in: assignedWarehouseIds },
    }).lean();
    const stockMap = new Map();
    for (const row of inventoryRows) {
      const pid = String(row.product);
      const available = Math.max(0, (row.physicalStock || 0) - (row.reservedStock || 0) - (row.inTransitStock || 0));
      stockMap.set(pid, (stockMap.get(pid) || 0) + available);
    }
    result = result.map((p) => ({
      ...p,
      availableStock: stockMap.get(String(p._id)) || 0,
      inStock: (stockMap.get(String(p._id)) || 0) > 0,
    }));
  }

  return { products: result, total, page, pages: Math.ceil(total / limit) };
};

export const lookupBarcode = async (value) => {
  const barcode = String(value || "").trim();
  if (!barcode || barcode.length > 100) throw new AppError("A valid barcode or SKU is required", 400);

  const idQuery = mongoose.isValidObjectId(barcode) ? [{ _id: barcode }] : [];
  const suffixMatches = {
    $in: [
      barcode,
      `RYN-${barcode.replace(/^RYN-?/i, "")}`,
      `SKU-${barcode.replace(/^SKU-?/i, "")}`,
    ],
  };
  const [exactProducts, suffixProducts, embeddedVariantProducts, exactVariants, suffixVariants] = await Promise.all([
    Product.find({ $or: [{ barcode }, { sku: barcode }, ...idQuery] }).select("_id name sku barcode variants").limit(10),
    /^\d+$/.test(barcode)
      ? Product.find({ $or: [{ barcode: `RYN-${barcode}` }, { sku: `SKU-${barcode}` }] }).select("_id name sku barcode variants").limit(10)
      : Product.find({ $or: [{ barcode: suffixMatches.$in[1] }, { sku: suffixMatches.$in[2] }] }).select("_id name sku barcode variants").limit(10),
    Product.find({ "variants.barcode": barcode }).select("+variants").limit(10),
    ProductVariant.find({ $or: [{ barcode }, { sku: barcode }] }).limit(10),
    /^\d+$/.test(barcode)
      ? ProductVariant.find({ $or: [{ barcode: `RYN-${barcode}` }, { sku: `SKU-${barcode}` }] }).limit(10)
      : Promise.resolve([]),
  ]);
  const product = exactProducts[0] || suffixProducts[0];
  const embeddedVariantProduct = embeddedVariantProducts[0];
  const variantRecord = exactVariants[0] || suffixVariants[0];
  const embeddedVariant = embeddedVariantProduct?.variants?.find(
    (variant) => variant.barcode === barcode || variant.sku === barcode
  );
  const matches = [];
  if (product) matches.push({ type: "product", product });
  if (embeddedVariantProduct && embeddedVariant) {
    matches.push({ type: "variant", product: embeddedVariantProduct, variant: embeddedVariant });
  }
  if (variantRecord) {
    const parent = await Product.findById(variantRecord.product);
    if (parent) matches.push({ type: "variant", product: parent, variant: variantRecord });
  }

  if (matches.length > 1) {
    throw new AppError("This barcode matches more than one catalog item. Resolve the duplicate before scanning.", 409);
  }
  if (!matches.length) return { found: false, value: barcode };

  const match = matches[0];
  const productData = {
    _id: match.product._id,
    name: match.product.name,
    sku: match.product.sku,
    barcode: match.product.barcode,
  };
  if (match.type === "variant") {
    return {
      found: true,
      type: "variant",
      product: productData,
      item: {
        _id: match.variant._id || match.variant.sku,
        name: match.variant.name,
        sku: match.variant.sku,
        barcode: match.variant.barcode,
      },
    };
  }
  return {
    found: true,
    type: "product",
    product: productData,
    item: {
      _id: match.product._id,
      name: match.product.name,
      sku: match.product.sku,
      barcode: match.product.barcode,
    },
  };
};

export const assignProductBarcode = async (id, { variantSku } = {}, actor = null, req = null) => {
  const product = await Product.findById(id);
  if (!product) throw new AppError("Product not found", 404);

  const variant = variantSku
    ? product.variants.find((candidate) => candidate.sku === String(variantSku))
    : null;
  const externalVariant = variantSku && !variant
    ? await ProductVariant.findOne({ product: product._id, sku: String(variantSku) })
    : null;
  if (variantSku && !variant && !externalVariant) throw new AppError("Product variant not found", 404);
  const field = variant || externalVariant ? "variant" : "product";
  const currentBarcode = variant ? variant.barcode : externalVariant ? externalVariant.barcode : product.barcode;
  if (currentBarcode) return { barcode: currentBarcode, type: field };

  const variantIndex = variant ? product.variants.indexOf(variant) + 1 : 0;
  const barcode = variant || externalVariant
    ? `V${(externalVariant?._id || product._id).toString().toUpperCase()}${externalVariant ? "" : String(variantIndex).padStart(2, "0")}`
    : `P${product._id.toString().toUpperCase()}`;
  const existing = await Product.findOne({
    $or: [{ barcode }, { "variants.barcode": barcode }],
  });
  const existingVariant = await ProductVariant.findOne({ barcode });
  if (existing || existingVariant) {
    throw new AppError("Generated barcode already exists; contact an administrator.", 409);
  }

  if (variant) {
    variant.barcode = barcode;
    await product.save();
  } else if (externalVariant) {
    externalVariant.barcode = barcode;
    await externalVariant.save();
  } else {
    product.barcode = barcode;
    await product.save();
  }
  await recordRevision({
    product,
    action: "barcode.assign",
    actor,
    changes: { barcode: { before: currentBarcode || null, after: barcode } },
    metadata: { type: field },
    req,
  });
  await auditLog({
    user: actor,
    action: "product.barcode.assign",
    entity: "Product",
    entityId: product._id,
    changes: { type: field, barcode },
    req,
  });
  return { barcode, type: field };
};

export const getCategoryPrices = async (categoryName, q = {}) => {
  const categoryValue = String(categoryName || "").trim();
  if (!categoryValue) throw new AppError("Category is required", 400);

  const categoryQuery = mongoose.isValidObjectId(categoryValue)
    ? { _id: categoryValue }
    : {
      $or: [
        { slug: categoryValue.toLowerCase() },
        { name: new RegExp(`^${categoryValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      ],
    };
  const category = await Category.findOne(categoryQuery).select("_id name slug");
  if (!category) throw new AppError("Category not found", 404);

  const parsePositiveInteger = (value, defaultValue, fieldName) => {
    if (value === undefined) return defaultValue;
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      throw new AppError(`${fieldName} must be a positive integer`, 400);
    }
    return parsed;
  };
  const limit = parsePositiveInteger(q.limit, 10, "limit");
  const page = parsePositiveInteger(q.page, 1, "page");
  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip)) throw new AppError("Requested page is too large", 400);

  const filter = {
    isActive: true,
    category: { $in: await withCatalogDescendants([category._id]) },
  };
  const [products, total] = await Promise.all([
    Product.find(filter)
      .select("name slug price discountPrice flashSale updatedAt")
      .sort({ updatedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  return {
    category: { name: category.name, slug: category.slug },
    products: products.map((product) => ({
      _id: product._id,
      name: product.name,
      slug: product.slug,
      price: effectivePrice(product),
      updatedAt: product.updatedAt,
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
    limit,
  };
};

// sidebar filters for a category: brands with counts, price range, spec values, quick-filter tags
export const getFilters = async (categoryParam) => {
  const match = { isActive: true };
  if (categoryParam) {
    const ids = await resolveIds(Category, [categoryParam]);
    if (!ids.length) return { brands: [], tags: [], priceRange: { min: 0, max: 0 }, specs: {} };
    match.category = { $in: (await withCatalogDescendants(ids)).map((id) => new mongoose.Types.ObjectId(id)) };
  }
  const [brands, range, specRows, tagRows] = await Promise.all([
    Product.aggregate([
      { $match: match },
      { $group: { _id: "$brand", count: { $sum: 1 } } },
      { $lookup: { from: "brands", localField: "_id", foreignField: "_id", as: "b" } },
      { $unwind: "$b" },
      { $project: { _id: "$b._id", name: "$b.name", slug: "$b.slug", count: 1 } },
      { $sort: { name: 1 } },
    ]),
    Product.aggregate([{ $match: match }, { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } }]),
    Product.find(match).select("specs").limit(500),
    Product.aggregate([
      { $match: match },
      { $unwind: "$tags" },
      { $group: { _id: "$tags", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 40 },
    ]),
  ]);
  const specs = {};
  for (const r of specRows) {
    for (const [k, v] of r.specs || []) {
      specs[k] = specs[k] || {};
      specs[k][v] = (specs[k][v] || 0) + 1;
    }
  }
  return {
    brands,
    tags: tagRows.map((t) => ({ name: t._id, count: t.count })),
    priceRange: range[0] ? { min: range[0].min, max: range[0].max } : { min: 0, max: 0 },
    specs,
  };
};

// one product per category for the home page "Collections" section
export const getCollections = async (limit = 12) => {
  const rows = await Product.aggregate([
    { $match: { isActive: true } },
    { $sort: { isFeatured: -1, createdAt: -1 } },
    { $group: { _id: "$category", product: { $first: "$$ROOT" }, total: { $sum: 1 } } },
    { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
    { $unwind: "$category" },
    { $match: { "category.isActive": true } },
    { $sort: { "category.sortOrder": 1 } },
    { $limit: Number(limit) || 12 },
  ]);
  return rows.map((r) => {
    const p = decorate(r.product);
    return {
      category: { _id: r.category._id, name: r.category.name, slug: r.category.slug },
      product: {
        _id: p._id,
        name: p.name,
        slug: p.slug,
        image: p.images?.[0],
        price: p.price,
        finalPrice: p.finalPrice,
        discountPercent: p.discountPercent,
      },
      total: r.total,
    };
  });
};
export const suggest = async (q) => {
  if (!q || q.length < 2) return [];
  const rows = await Product.find({ isActive: true, name: { $regex: q, $options: "i" } })
    .select("name slug images price discountPrice")
    .limit(8);
  return rows;
};

export const getFlashSales = async () => {
  const now = new Date();
  const rows = await Product.find({
    isActive: true,
    "flashSale.price": { $gt: 0 },
    "flashSale.startsAt": { $lte: now },
    "flashSale.endsAt": { $gte: now },
  })
    .populate("brand", "name slug")
    .sort({ "flashSale.endsAt": 1 });
  return rows.map(decorate);
};

// ---------- DETAIL ----------
export const getProduct = async (idOrSlug, userId) => {
  const query = mongoose.isValidObjectId(idOrSlug) ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() };
  const p = await Product.findOne({ ...query, isActive: true }).populate("brand", "name slug logo").populate("category", "name slug");
  if (!p) throw new AppError("Product not found", 404);

  if (userId) {
    RecentView.findOneAndUpdate({ user: userId, product: p._id }, { viewedAt: new Date() }, { upsert: true }).catch(() => {});
  }

  const similarFilter = { category: p.category._id, _id: { $ne: p._id }, isActive: true };
  const sameBrandSimilar = await Product.find({ ...similarFilter, brand: p.brand._id })
    .select("name slug images price discountPrice flashSale ratingAvg stock")
    .limit(8);
  const otherSimilar = sameBrandSimilar.length < 8
    ? await Product.find({
      ...similarFilter,
      _id: { $nin: [p._id, ...sameBrandSimilar.map((product) => product._id)] },
    })
      .select("name slug images price discountPrice flashSale ratingAvg stock")
      .sort({ createdAt: -1 })
      .limit(8 - sameBrandSimilar.length)
    : [];
  const similar = [...sameBrandSimilar, ...otherSimilar];

  const ancestors = [];
  let category = await Category.findById(p.category._id).select("_id name slug parent").lean();
  while (category) {
    ancestors.push(category);
    category = category.parent
      ? await Category.findById(category.parent).select("_id name slug parent").lean()
      : null;
  }
  const department = ancestors[ancestors.length - 1];
  const accessoryBranches = department
    ? await Category.find({
      $and: [
        {
          $or: [
            { parent: department._id },
            { alsoUnder: department._id },
          ],
        },
        { $or: [{ name: /accessor/i }, { slug: /accessor/i }] },
      ],
    }).select("_id").lean()
    : [];
  const accessoryCategoryIds = accessoryBranches.length
    ? await withDescendants(accessoryBranches.map((branch) => branch._id))
    : [];

  if (department?.slug === "laptop") {
    const inputCategories = await Category.find({
      $or: [
        { name: /(keyboard|mouse)/i },
        { slug: /(keyboard|mouse)/i },
      ],
    }).select("_id").lean();
    accessoryCategoryIds.push(...inputCategories.map((candidate) => candidate._id));
  }

  const related = accessoryCategoryIds.length
    ? await Product.find({
      category: { $in: [...new Set(accessoryCategoryIds.map(String))] },
      _id: { $ne: p._id },
      isActive: true,
    })
      .select("name slug images price discountPrice flashSale ratingAvg stock")
      .sort({ createdAt: -1 })
      .limit(8)
    : [];

  // price intelligence: is the current price the lowest in the last 90 days?
  const since = new Date(Date.now() - 90 * 24 * 3600 * 1000);
  const hist = await PriceHistory.find({ product: p._id, changedAt: { $gte: since } }).select("price");
  const current = effectivePrice(p);
  const prices = hist.map((h) => h.price).concat(current);
  const lowest90 = Math.min(...prices);

  return {
    ...decorate(p),
    similar: similar.map(decorate),
    related: related.map(decorate),
    priceInsight: {
      lowestIn90Days: lowest90,
      isLowestPrice: current <= lowest90 && prices.length > 1,
      highestIn90Days: Math.max(...prices),
    },
    emiPlans: p.emiAvailable ? emiService.plansFor(current) : [],
  };
};

export const getPriceHistory = async (id) => {
  const rows = await PriceHistory.find({ product: id }).sort({ changedAt: 1 }).select("price changedAt -_id");
  return rows;
};

export const getRecentlyViewed = async (userId) => {
  const rows = await RecentView.find({ user: userId }).sort({ viewedAt: -1 }).limit(12).populate({
    path: "product",
    select: "name slug images price discountPrice flashSale stock",
  });
  return rows.filter((r) => r.product).map((r) => decorate(r.product));
};

// ---------- UPDATE ----------
export const updateProduct = async (id, body, actor = null, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  const oldPrice = effectivePrice(p);
  const oldStock = p.stock;

  delete body.slug;
  if (body.name && body.name !== p.name) p.slug = `${slugify(body.name)}-${Date.now().toString(36)}`;

  // Validate variant SKUs/barcodes on update
  const variants = Array.isArray(body.variants) ? body.variants : p.variants;
  const seenSkus = new Set();
  const seenBarcodes = new Set();
  for (const v of variants) {
    const vDoc = typeof v === "object" && v._id ? await ProductVariant.findById(v._id) : null;
    if (v.sku) {
      validateSku(v.sku);
      if (seenSkus.has(v.sku)) throw new AppError(`Duplicate variant SKU: ${v.sku}`, 409);
      seenSkus.add(v.sku);
      const existing = await ProductVariant.findOne({ sku: v.sku, _id: { $ne: vDoc ? vDoc._id : null } });
      if (existing) throw new AppError(`Variant SKU already exists: ${v.sku}`, 409);
    }
    if (v.barcode) {
      validateSku(v.barcode);
      if (seenBarcodes.has(v.barcode)) throw new AppError(`Duplicate variant barcode: ${v.barcode}`, 409);
      seenBarcodes.add(v.barcode);
      const existing = await ProductVariant.findOne({ barcode: v.barcode, _id: { $ne: vDoc ? vDoc._id : null } });
      if (existing) throw new AppError(`Variant barcode already exists: ${v.barcode}`, 409);
    }
  }

  // Build field-level change diff before saving
  const changedFields = {};
  const trackedFields = ["name", "sku", "barcode", "price", "compareAt", "wholesale", "discountPrice", "purchaseCost", "stock", "status", "isActive", "brand", "category", "subcategory", "shortDescription", "description", "weight", "warrantyMonths", "allowPreOrder", "emiAvailable", "isFeatured"];
  for (const field of trackedFields) {
    if (body[field] !== undefined && body[field] !== null && String(body[field]) !== String(p[field])) {
      changedFields[field] = { before: p[field], after: body[field] };
    }
  }

  Object.assign(p, body);
  await p.save();

  if (Object.keys(changedFields).length > 0) {
    await recordRevision({ product: p, action: "update", actor, previousStatus: p.status, changes: changedFields, req });
  }

  if (effectivePrice(p) !== oldPrice) {
    await record(p);
    await alertService.triggerPriceAlerts(p);
  }
  if (oldStock === 0 && p.stock > 0) await alertService.triggerStockAlerts(p);
  return decorate(p);
};

export const setFlashSale = async (id, { price, startsAt, endsAt }) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (!(Number(price) > 0) || !startsAt || !endsAt) throw new AppError("price, startsAt, endsAt required", 400);
  if (Number(price) >= p.price) throw new AppError("Flash price must be lower than regular price", 400);
  p.flashSale = { price: Number(price), startsAt, endsAt };
  await p.save();
  await record(p);
  await alertService.triggerPriceAlerts(p);
  return decorate(p);
};

export const removeFlashSale = async (id) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  p.flashSale = undefined;
  await p.save();
  return decorate(p);
};

export const deleteProduct = async (id) => {
  const p = await Product.findByIdAndDelete(id);
  if (!p) throw new AppError("Product not found", 404);
};

// ---------- PRODUCT APPROVAL WORKFLOW ----------

export const submitProductForApproval = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status !== "draft") throw new AppError(`Cannot submit a product that is ${p.status}`, 400);
  p.status = "pending-approval";
  p.submittedBy = actor._id;
  p.submittedAt = new Date();
  await p.save();
  await recordRevision({ product: p, action: "approve", actor, previousStatus: "draft", changes: { status: { before: "draft", after: "pending-approval" } }, req });
  try { await auditLog({ user: actor, action: "product.submit-approval", entity: "Product", entityId: p._id, changes: { status: "pending-approval" }, req }); } catch { /* ignore */ }
  return p;
};

export const approveProduct = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status !== "pending-approval") throw new AppError(`Cannot approve a product that is ${p.status}`, 400);
  if (!p.purchaseCost || p.purchaseCost <= 0) throw new AppError("Cost price is required before a product can be approved", 400);
  p.status = "approved";
  p.approvedBy = actor._id;
  p.approvedAt = new Date();
  p.rejectionReason = undefined;
  await p.save();
  await recordRevision({ product: p, action: "approve", actor, previousStatus: "pending-approval", changes: { status: { before: "pending-approval", after: "approved" }, approvedBy: { before: null, after: actor._id } }, req });
  try { await auditLog({ user: actor, action: "product.approve", entity: "Product", entityId: p._id, changes: { status: "approved", approvedBy: actor._id }, req }); } catch { /* ignore */ }
  return p;
};

export const publishProduct = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status !== "approved") throw new AppError(`Cannot publish a product that is ${p.status}. It must be approved first.`, 400);
  p.status = "published";
  await p.save();
  await recordRevision({ product: p, action: "publish", actor, previousStatus: "approved", changes: { status: { before: "approved", after: "published" } }, req });
  try { await auditLog({ user: actor, action: "product.publish", entity: "Product", entityId: p._id, changes: { status: "published" }, req }); } catch { /* ignore */ }
  return p;
};

export const rejectProduct = async (id, { reason }, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status !== "pending-approval") throw new AppError(`Cannot reject a product that is ${p.status}`, 400);
  p.status = "rejected";
  p.rejectionReason = reason;
  await p.save();
  await recordRevision({ product: p, action: "reject", actor, previousStatus: "pending-approval", changes: { status: { before: "pending-approval", after: "rejected" }, rejectionReason: { before: null, after: reason } }, req });
  try { await auditLog({ user: actor, action: "product.reject", entity: "Product", entityId: p._id, changes: { status: "rejected", reason }, req }); } catch { /* ignore */ }
  return p;
};

export const archiveProduct = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status === "archived") throw new AppError("Product is already archived", 400);
  p.status = "archived";
  p.isActive = false;
  await p.save();
  await recordRevision({ product: p, action: "archive", actor, previousStatus: p.status, changes: { status: { before: p.status, after: "archived" }, isActive: { before: true, after: false } }, req });
  try { await auditLog({ user: actor, action: "product.archive", entity: "Product", entityId: p._id, changes: { status: "archived", isActive: false }, req }); } catch { /* ignore */ }
  return p;
};

export const suspendProduct = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (p.status === "suspended") throw new AppError("Product is already suspended", 400);
  p.status = "suspended";
  await p.save();
  await recordRevision({ product: p, action: "suspend", actor, previousStatus: p.status, changes: { status: { before: p.status, after: "suspended" } }, req });
  try { await auditLog({ user: actor, action: "product.suspend", entity: "Product", entityId: p._id, changes: { status: "suspended" }, req }); } catch { /* ignore */ }
  return p;
};

export const reactivateProduct = async (id, actor, req = null) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  if (!["archived", "suspended"].includes(p.status)) throw new AppError(`Cannot reactivate a product that is ${p.status}`, 400);
  p.status = "draft";
  p.isActive = true;
  await p.save();
  await recordRevision({ product: p, action: "reactivate", actor, previousStatus: p.status, changes: { status: { before: p.status, after: "draft" }, isActive: { before: false, after: true } }, req });
  try { await auditLog({ user: actor, action: "product.reactivate", entity: "Product", entityId: p._id, changes: { status: "draft", isActive: true }, req }); } catch { /* ignore */ }
  return p;
};

export const bulkUpdateProducts = async (ids, updates, actor, req = null) => {
  const allowedFields = ["price", "discountPrice", "minSellingPrice", "purchaseCost", "minStockThreshold", "reorderLevel", "isFeatured", "emiAvailable", "allowPreOrder", "brand", "category", "subcategory", "tax"];
  const cleanUpdates = {};
  for (const [k, v] of Object.entries(updates)) {
    if (allowedFields.includes(k)) cleanUpdates[k] = v;
  }
  if (Object.keys(cleanUpdates).length === 0) throw new AppError("No updatable fields provided", 400);
  const result = await Product.updateMany({ _id: { $in: ids }, status: { $nin: ["archived"] } }, { $set: cleanUpdates }, { runValidators: true });
  try { await auditLog({ user: actor, action: "product.bulk-update", entity: "Product", changes: { count: result.modifiedCount, updates: cleanUpdates }, req }); } catch { /* ignore */ }
  return { modifiedCount: result.modifiedCount };
};

export const getProductSalesHistory = async (id) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  const Order = (await import("../model/Order.js")).default;
  const orders = await Order.find({ "items.product": id }).sort({ createdAt: -1 }).limit(50)
    .populate("user", "name email phone")
    .select("orderNumber createdAt total items paymentStatus orderStatus");
  const itemOrders = orders.map((o) => {
    const item = o.items.find((i) => String(i.product) === String(id));
    return {
      orderNumber: o.orderNumber,
      date: o.createdAt,
      quantity: item ? item.qty : 0,
      unitPrice: item ? item.price : 0,
      total: item ? item.price * (item.qty || 0) : 0,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      customer: o.user,
    };
  });
  const totalSold = itemOrders.reduce((s, i) => s + i.quantity, 0);
  const totalRevenue = itemOrders.reduce((s, i) => s + i.total, 0);
  return { product: p, totalSold, totalRevenue, orders: itemOrders };
};

export const getProductProfitMargin = async (id) => {
  const p = await Product.findById(id);
  if (!p) throw new AppError("Product not found", 404);
  const sellingPrice = p.price || 0;
  const cost = p.purchaseCost || 0;
  const margin = sellingPrice > 0 ? ((sellingPrice - cost) / sellingPrice) * 100 : 0;
  const profitPerUnit = sellingPrice - cost;
  return {
    productId: p._id,
    name: p.name,
    sku: p.sku,
    sellingPrice,
    purchaseCost: cost,
    profitPerUnit,
    marginPercent: Math.round(margin * 100) / 100,
  };
};

