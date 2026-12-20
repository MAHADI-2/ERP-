import WholesalePricing from "../model/WholesalePricing.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

export const listWholesalePricing = async (q = {}) => {
  const filter = {};
  if (q.company) filter.company = q.company;
  if (q.customerGroup) filter.customerGroup = q.customerGroup;
  if (q.customer) filter.customer = q.customer;
  if (q.product) filter.product = q.product;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    WholesalePricing.find(filter).populate("company", "name code").populate("customerGroup", "name code").populate("customer", "name email").populate("product", "name sku").populate("productVariant", "name sku").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    WholesalePricing.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createWholesalePricing = async (body, actor, req = null) => {
  const { company, product } = body;
  if (!company || !product) throw new AppError("Company and product are required", 400);
  const productDoc = await Product.findById(product);
  if (!productDoc) throw new AppError("Product not found", 404);
  const pricing = await WholesalePricing.create(body);
  try { await auditLog({ user: actor, action: "wholesale-pricing.create", entity: "WholesalePricing", entityId: pricing._id, changes: body, req }); } catch { /* ignore */ }
  return pricing;
};

export const updateWholesalePricing = async (id, body, actor, req = null) => {
  const pricing = await WholesalePricing.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!pricing) throw new AppError("Wholesale pricing not found", 404);
  try { await auditLog({ user: actor, action: "wholesale-pricing.update", entity: "WholesalePricing", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return pricing;
};

export const deleteWholesalePricing = async (id, actor, req = null) => {
  const pricing = await WholesalePricing.findByIdAndDelete(id);
  if (!pricing) throw new AppError("Wholesale pricing not found", 404);
  try { await auditLog({ user: actor, action: "wholesale-pricing.delete", entity: "WholesalePricing", entityId: id, changes: { product: pricing.product }, req }); } catch { /* ignore */ }
  return pricing;
};
