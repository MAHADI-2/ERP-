import Cart from "../model/Cart.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Inventory from "../model/Inventory.js";
import AppError from "../utils/AppError.js";
import { effectivePrice } from "../utils/pricing.js";
import * as pricingService from "../PricingService&controller/pricingService.js";

/**
 * Resolve the sellable quantity for a product (or product variant).
 * Inventory per product+variant is the source of truth; the catalogue
 * counters (Product.stock / ProductVariant.stock) are the fallback for
 * catalogues that have not been stocked into a warehouse yet.
 */
const availableFor = async (productId, variantId) => {
  const rows = await Inventory.find({
    product: productId,
    productVariant: variantId || null,
  })
    .select("physicalStock reservedStock inTransitStock")
    .lean();
  if (rows.length) {
    return rows.reduce(
      (sum, row) =>
        sum +
        Math.max(
          0,
          (row.physicalStock || 0) -
            (row.reservedStock || 0) -
            (row.inTransitStock || 0),
        ),
      0,
    );
  }
  if (variantId) {
    const variant = await ProductVariant.findById(variantId)
      .select("stock")
      .lean();
    return Math.max(0, Number(variant?.stock) || 0);
  }
  const product = await Product.findById(productId).select("stock").lean();
  return Math.max(0, Number(product?.stock) || 0);
};

const view = async ({ userId, cartId, user }, { district, city, division } = {}) => {
  const resolvedUserId = userId || user;
  const filter = {};
  if (resolvedUserId) filter.user = resolvedUserId;
  else if (cartId) filter.cartId = cartId;
  else throw new AppError("User ID or cart ID is required", 400);

  const cart = await Cart.findOne(filter)
    .populate({
      path: "items.product",
      select:
        "name slug images price discountPrice flashSale stock isActive warrantyMonths productCode sku",
    })
    .populate({
      path: "items.productVariant",
      select: "name sku price purchaseCost stock isActive",
    });

  const items = [];
  let subtotal = 0;
  for (const it of cart ? cart.items : []) {
    if (!it.product || !it.product.isActive) continue;
    const price = Number(effectivePrice(it.product, it.productVariant)) || 0;
    const lineTotal = price * it.qty;
    subtotal += lineTotal;
    const stock = await availableFor(it.product._id, it.productVariant?._id);
    items.push({
      product: it.product._id,
      productVariant: it.productVariant ? it.productVariant._id : null,
      name: it.productVariant
        ? `${it.product.name} - ${it.productVariant.name}`
        : it.product.name,
      slug: it.product.slug,
      model: it.product.productCode || it.product.sku,
      image: it.product.images?.[0] || "",
      price,
      qty: it.qty,
      lineTotal,
      stock,
      outOfStock: stock < it.qty,
    });
  }

  // Same pricing service the order will use (#B10)
  const shipping = await pricingService.getShippingFee(
    { district, city, division },
    subtotal,
  );
  return {
    items,
    itemCount: items.reduce((n, i) => n + i.qty, 0),
    subtotal,
    shippingFee: shipping.shippingFee,
    freeShippingThreshold: shipping.freeShippingThreshold,
    total: subtotal + shipping.shippingFee,
  };
}

export const getCart = (userIdOrCartId, district, city, division) => {
  const filter = typeof userIdOrCartId === "string" && userIdOrCartId.match(/^[0-9a-fA-F]{24}$/) ? { user: userIdOrCartId } : { cartId: userIdOrCartId };
  return view(filter, { district, city, division });
};

export const addItem = async ({ userId, cartId }, { product, productVariant, qty = 1 }) => {
  const filter = {};
  if (userId) filter.user = userId;
  else if (cartId) filter.cartId = cartId;
  else throw new AppError("User ID or cart ID is required", 400);

  const p = await Product.findOne({ _id: product, isActive: true });
  if (!p) throw new AppError("Product not found", 404);

  let variant = null;
  if (productVariant) {
    variant = await ProductVariant.findOne({ _id: productVariant, product });
    if (!variant) throw new AppError("Product variant not found", 404);
    if (variant.isActive === false)
      throw new AppError("This variant is no longer available", 409);
  }

  const requestedQty = Number.parseInt(qty, 10);
  if (!Number.isSafeInteger(requestedQty) || requestedQty < 1) {
    throw new AppError("Quantity must be a positive whole number", 400);
  }

  const cart =
    (await Cart.findOne(filter)) ||
    new Cart({ ...(userId ? { user: userId } : { cartId: cartId || `guest_${Date.now()}` }), items: [] });
  const existing = cart.items.find(
    (i) =>
      String(i.product) === String(product) &&
      String(i.productVariant || "") === String(productVariant || ""),
  );
  const newQty = (existing ? existing.qty : 0) + requestedQty;

  const availableStock = await availableFor(product, productVariant);
  if (newQty > availableStock)
    throw new AppError(`Only ${availableStock} in stock`, 409);

  if (existing) existing.qty = newQty;
  else
    cart.items.push({
      product,
      productVariant: productVariant || null,
      qty: requestedQty,
    });
  await cart.save();
  return view(filter);
};

export const updateQty = async ({ userId, cartId }, productId, qty, productVariant) => {
  const filter = {};
  if (userId) filter.user = userId;
  else if (cartId) filter.cartId = cartId;
  else throw new AppError("User ID or cart ID is required", 400);

  const nextQty = Number.parseInt(qty, 10);
  if (!Number.isSafeInteger(nextQty))
    throw new AppError("Quantity must be a whole number", 400);

  const cart = await Cart.findOne(filter);
  if (!cart) throw new AppError("Cart is empty", 404);
  const item = cart.items.find(
    (i) =>
      String(i.product) === productId &&
      String(i.productVariant || "") === String(productVariant || ""),
  );
  if (!item) throw new AppError("Item not in cart", 404);

  if (nextQty < 1) {
    cart.items = cart.items.filter(
      (i) =>
        String(i.product) !== productId ||
        String(i.productVariant || "") !== String(productVariant || ""),
    );
  } else {
    const availableStock = await availableFor(productId, productVariant);
    if (nextQty > availableStock)
      throw new AppError(`Only ${availableStock} in stock`, 409);
    item.qty = nextQty;
  }
  await cart.save();
  return view(filter);
};

export const removeItem = async ({ userId, cartId }, productId, productVariant) => {
  const filter = {};
  if (userId) filter.user = userId;
  else if (cartId) filter.cartId = cartId;
  else throw new AppError("User ID or cart ID is required", 400);

  await Cart.updateOne(
    filter,
    {
      $pull: {
        items: { product: productId, productVariant: productVariant || null },
      },
    },
  );
  return view(filter);
};

export const clear = async ({ userId, cartId }) => {
  const filter = {};
  if (userId) filter.user = userId;
  else if (cartId) filter.cartId = cartId;
  else throw new AppError("User ID or cart ID is required", 400);

  await Cart.updateOne(filter, { $set: { items: [] } });
};

export const getCartWithShipping = (userIdOrCartId, address) => getCart(userIdOrCartId, address);
