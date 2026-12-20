import SupplierProductCatalog from "../model/SupplierProductCatalog.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Supplier from "../model/Supplier.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listSupplierCatalogs = async (q = {}) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.search) {
    filter.$or = [
      { catalogName: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SupplierProductCatalog.find(filter)
      .populate("supplier", "name companyName")
      .populate("items.product", "name sku")
      .populate("items.productVariant", "name sku")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    SupplierProductCatalog.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getSupplierCatalog = async (id) => {
  const catalog = await SupplierProductCatalog.findById(id)
    .populate("supplier", "name companyName")
    .populate("items.product", "name sku")
    .populate("items.productVariant", "name sku");
  if (!catalog) throw new AppError("Supplier catalog not found", 404);
  return catalog;
};

export const createSupplierCatalog = async (body, actor, req = null) => {
  const { supplier, items, catalogName, validFrom, validTo } = body;
  if (!supplier) throw new AppError("Supplier is required", 400);
  if (!items || !items.length) throw new AppError("At least one item is required", 400);

  const supplierDoc = await Supplier.findById(supplier);
  if (!supplierDoc) throw new AppError("Supplier not found", 404);

  // Validate products exist
  for (const it of items) {
    const product = await Product.findById(it.product);
    if (!product) throw new AppError(`Product ${it.product} not found`, 404);
    if (it.productVariant) {
      const variant = await ProductVariant.findById(it.productVariant);
      if (!variant || String(variant.product) !== String(it.product)) {
        throw new AppError(`Variant ${it.productVariant} not found for product`, 404);
      }
    }
  }

  const catalog = await SupplierProductCatalog.create({
    supplier, catalogName, validFrom, validTo,
    items: items.map((it) => ({
      product: it.product,
      productVariant: it.productVariant || null,
      supplierSku: it.supplierSku || "",
      supplierBarcode: it.supplierBarcode || "",
      costPrice: Math.max(Number(it.costPrice) || 0, 0),
      currency: it.currency || "BDT",
      leadTimeDays: Math.max(Number(it.leadTimeDays) || 0, 0),
      minimumOrderQuantity: Math.max(Number(it.minimumOrderQuantity) || 1, 1),
      isPreferred: it.isPreferred === true,
      lastPurchasedAt: it.lastPurchasedAt ? new Date(it.lastPurchasedAt) : undefined,
      lastPurchasePrice: Math.max(Number(it.lastPurchasePrice) || 0, 0),
    })),
    isActive: body.isActive !== false,
  });
  try { await auditLog({ user: actor, action: "supplier-catalog.create", entity: "SupplierProductCatalog", entityId: catalog._id, changes: body, req }); } catch { /* ignore */ }
  return catalog;
};

export const updateSupplierCatalog = async (id, body, actor, req = null) => {
  const catalog = await SupplierProductCatalog.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!catalog) throw new AppError("Supplier catalog not found", 404);
  try { await auditLog({ user: actor, action: "supplier-catalog.update", entity: "SupplierProductCatalog", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return catalog;
};

export const deleteSupplierCatalog = async (id, actor, req = null) => {
  const catalog = await SupplierProductCatalog.findByIdAndDelete(id);
  if (!catalog) throw new AppError("Supplier catalog not found", 404);
  try { await auditLog({ user: actor, action: "supplier-catalog.delete", entity: "SupplierProductCatalog", entityId: id, changes: { catalogName: catalog.catalogName }, req }); } catch { /* ignore */ }
  return catalog;
};

// Get supplier product costs for a specific product
export const getSupplierProductCosts = async (productId) => {
  const catalogs = await SupplierProductCatalog.find({
    "items.product": productId,
    isActive: true,
  }).populate("supplier", "name companyName").populate("items.productVariant", "name sku");
  return catalogs.map((c) => ({
    catalogId: c._id,
    catalogName: c.catalogName,
    supplier: c.supplier,
    validFrom: c.validFrom,
    validTo: c.validTo,
    items: c.items.filter((it) => String(it.product) === String(productId)).map((it) => ({
      productVariant: it.productVariant,
      supplierSku: it.supplierSku,
      supplierBarcode: it.supplierBarcode,
      costPrice: it.costPrice,
      currency: it.currency,
      leadTimeDays: it.leadTimeDays,
      minimumOrderQuantity: it.minimumOrderQuantity,
      isPreferred: it.isPreferred,
      lastPurchasePrice: it.lastPurchasePrice,
    })),
  }));
};
