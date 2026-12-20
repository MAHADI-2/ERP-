import Product from "../model/Product.js";
import Brand from "../model/Brand.js";
import Category from "../model/Category.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import slugify from "../utils/slugify.js";

const REQUIRED_FIELDS = ["name", "brand", "category", "price"];
const OPTIONAL_FIELDS = [
  "subcategory", "sku", "barcode", "productCode", "shortDescription", "description",
  "purchaseCost", "minSellingPrice", "minStockThreshold", "reorderLevel", "stock",
  "warrantyMonths", "weight", "dimensions_length", "dimensions_width", "dimensions_height",
  "dimensions_unit", "allowPreOrder", "emiAvailable", "isFeatured", "isActive",
  "tags", "preferredSupplier", "defaultWarehouse",
];

const parseBool = (v) => {
  if (v === undefined || v === null || v === "") return undefined;
  const s = String(v).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return undefined;
};

const parseNumber = (v, def = 0) => {
  if (v === undefined || v === null || v === "") return def;
  const n = Number(v);
  return Number.isNaN(n) ? def : n;
};

const parseTags = (v) => {
  if (!v) return [];
  return String(v).split(",").map((t) => t.trim()).filter(Boolean);
};

const parseSpecs = (v) => {
  if (!v) return {};
  try {
    return JSON.parse(v);
  } catch {
    return {};
  }
};

/**
 * Export products to CSV format
 */
export const exportProductsCsv = async (q = {}) => {
  const filter = { isActive: true };
  if (q.category) filter.category = q.category;
  if (q.brand) filter.brand = q.brand;
  if (q.status) filter.status = q.status;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { sku: { $regex: q.search, $options: "i" } },
    ];
  }

  const products = await Product.find(filter)
    .populate("brand", "name")
    .populate("category", "name")
    .populate("subcategory", "name")
    .sort({ createdAt: -1 });

  const headers = [
    "name", "slug", "sku", "barcode", "productCode", "brand", "category", "subcategory",
    "shortDescription", "description", "price", "discountPrice", "minSellingPrice",
    "purchaseCost", "stock", "minStockThreshold", "reorderLevel", "weight",
    "dimensions_length", "dimensions_width", "dimensions_height", "dimensions_unit",
    "warrantyMonths", "allowPreOrder", "emiAvailable", "isFeatured", "isActive",
    "status", "tags", "preferredSupplier", "defaultWarehouse", "specs",
  ];

  const rows = [];
  rows.push(headers.join(","));

  for (const p of products) {
    const dims = p.dimensions || {};
    const row = [
      `"${p.name || ""}"`,
      `"${p.slug || ""}"`,
      `"${p.sku || ""}"`,
      `"${p.barcode || ""}"`,
      `"${p.productCode || ""}"`,
      `"${p.brand?.name || ""}"`,
      `"${p.category?.name || ""}"`,
      `"${p.subcategory?.name || ""}"`,
      `"${p.shortDescription || ""}"`,
      `"${p.description || ""}"`,
      p.price || 0,
      p.discountPrice || 0,
      p.minSellingPrice || 0,
      p.purchaseCost || 0,
      p.stock || 0,
      p.minStockThreshold || 0,
      p.reorderLevel || 0,
      p.weight || 0,
      dims.length || 0,
      dims.width || 0,
      dims.height || 0,
      dims.unit || "cm",
      p.warrantyMonths || 0,
      p.allowPreOrder ? "true" : "false",
      p.emiAvailable ? "true" : "false",
      p.isFeatured ? "true" : "false",
      p.isActive ? "true" : "false",
      p.status || "draft",
      `"${(p.tags || []).join(";")}"`,
      `"${p.preferredSupplier || ""}"`,
      `"${p.defaultWarehouse || ""}"`,
      `"${JSON.stringify(p.specs || {})}"`,
    ];
    rows.push(row.join(","));
  }

  return rows.join("\n");
};

/**
 * Import products from CSV format
 */
export const importProductsCsv = async (csvContent, actor, req = null) => {
  const lines = csvContent.split("\n").filter((l) => l.trim());
  if (lines.length < 2) throw new AppError("CSV must contain header and at least one data row", 400);

  const header = lines[0].split(",").map((h) => h.trim().replace(/"/g, ""));
  const errors = [];
  const created = [];
  const skipped = [];
  const brandCache = new Map();
  const categoryCache = new Map();
  const seenSkus = new Set();

  // Pre-load brands and categories
  const brands = await Brand.find();
  brands.forEach((b) => brandCache.set(b.name.toLowerCase(), b._id));
  const categories = await Category.find();
  categories.forEach((c) => categoryCache.set(c.name.toLowerCase(), c._id));

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Simple CSV parser handling quoted fields
    const fields = parseCsvLine(line);
    const row = {};
    header.forEach((h, idx) => {
      row[h] = fields[idx] || "";
    });

    const rowNum = i + 1;

    // Validate required fields
    for (const field of REQUIRED_FIELDS) {
      if (!row[field] || !row[field].trim()) {
        errors.push({ row: rowNum, field, error: `${field} is required` });
      }
    }
    if (errors.some((e) => e.row === rowNum)) {
      skipped.push({ row: rowNum, reason: "Missing required fields" });
      continue;
    }

    // Check duplicate SKU within this import
    if (row.sku) {
      if (seenSkus.has(row.sku)) {
        errors.push({ row: rowNum, field: "sku", error: `Duplicate SKU ${row.sku} in import` });
        skipped.push({ row: rowNum, reason: "Duplicate SKU in import" });
        continue;
      }
      seenSkus.add(row.sku);
    }

    // Resolve brand
    let brandId = null;
    if (row.brand) {
      brandId = brandCache.get(row.brand.trim().toLowerCase());
      if (!brandId) {
        errors.push({ row: rowNum, field: "brand", error: `Brand "${row.brand}" not found` });
      }
    }

    // Resolve category
    let categoryId = null;
    if (row.category) {
      categoryId = categoryCache.get(row.category.trim().toLowerCase());
      if (!categoryId) {
        errors.push({ row: rowNum, field: "category", error: `Category "${row.category}" not found` });
      }
    }

    // Resolve subcategory
    let subcategoryId = null;
    if (row.subcategory) {
      subcategoryId = categoryCache.get(row.subcategory.trim().toLowerCase());
      if (!subcategoryId) {
        errors.push({ row: rowNum, field: "subcategory", error: `Subcategory "${row.subcategory}" not found` });
      }
    }

    if (errors.some((e) => e.row === rowNum)) {
      skipped.push({ row: rowNum, reason: "Validation errors" });
      continue;
    }

    // Check for existing SKU in database
    if (row.sku) {
      const existing = await Product.findOne({ sku: row.sku.trim() });
      if (existing) {
        errors.push({ row: rowNum, field: "sku", error: `SKU ${row.sku} already exists` });
        skipped.push({ row: rowNum, reason: "SKU already exists" });
        continue;
      }
    }

    const dims = {};
    if (row.dimensions_length) dims.length = parseNumber(row.dimensions_length);
    if (row.dimensions_width) dims.width = parseNumber(row.dimensions_width);
    if (row.dimensions_height) dims.height = parseNumber(row.dimensions_height);
    dims.unit = row.dimensions_unit || "cm";

    const specs = parseSpecs(row.specs);

    try {
      const p = await Product.create({
        name: row.name.trim(),
        slug: `${slugify(row.name.trim())}-${Date.now().toString(36)}`,
        sku: row.sku ? row.sku.trim() : undefined,
        barcode: row.barcode ? row.barcode.trim() : undefined,
        productCode: row.productCode ? row.productCode.trim() : undefined,
        brand: brandId,
        category: categoryId,
        subcategory: subcategoryId,
        shortDescription: row.shortDescription ? row.shortDescription.trim() : "",
        description: row.description ? row.description.trim() : "",
        price: parseNumber(row.price),
        discountPrice: parseNumber(row.discountPrice),
        minSellingPrice: parseNumber(row.minSellingPrice),
        purchaseCost: parseNumber(row.purchaseCost),
        stock: parseNumber(row.stock),
        minStockThreshold: parseNumber(row.minStockThreshold),
        reorderLevel: parseNumber(row.reorderLevel),
        weight: parseNumber(row.weight),
        dimensions: dims,
        warrantyMonths: parseNumber(row.warrantyMonths),
        allowPreOrder: parseBool(row.allowPreOrder) || false,
        emiAvailable: parseBool(row.emiAvailable) || false,
        isFeatured: parseBool(row.isFeatured) || false,
        isActive: parseBool(row.isActive) !== false,
        status: row.status && ["draft", "pending-approval", "approved", "published", "rejected", "archived", "suspended"].includes(row.status.trim())
          ? row.status.trim()
          : "draft",
        tags: parseTags(row.tags),
        specs,
        preferredSupplier: row.preferredSupplier ? row.preferredSupplier.trim() : undefined,
        defaultWarehouse: row.defaultWarehouse ? row.defaultWarehouse.trim() : undefined,
      });
      created.push(p);
    } catch (err) {
      errors.push({ row: rowNum, error: err.message });
      skipped.push({ row: rowNum, reason: err.message });
    }
  }

  try { await auditLog({ user: actor, action: "product.import-csv", entity: "Product", changes: { imported: created.length, skipped: skipped.length, errors: errors.length }, req }); } catch { /* ignore */ }

  return {
    imported: created.length,
    skipped: skipped.length,
    errors: errors.length,
    created,
    skipped,
    errors,
  };
};

/**
 * Simple CSV line parser handling quoted fields with commas
 */
function parseCsvLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields.map((f) => f.replace(/^"(.*)"$/, "$1"));
}
