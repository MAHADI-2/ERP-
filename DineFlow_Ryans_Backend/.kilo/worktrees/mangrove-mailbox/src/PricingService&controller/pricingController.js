import catchAsync from "../utils/catchAsync.js";
import * as pricingService from "./pricingService.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";

/**
 * Public shipping quote used by the cart / checkout page so the fee displayed
 * is computed by the same service that charges the order.
 * Query: district, city, division, subtotal
 */
export const getShippingQuote = catchAsync(async (req, res) => {
  const { district, city, division } = req.query;
  const subtotal = Number(req.query.subtotal) || 0;
  const quote = await pricingService.getShippingFee(
    { district, city, division },
    subtotal,
  );
  res.json({
    status: "success",
    data: {
      ...quote,
      config: await pricingService.getShippingConfig(),
    },
  });
});

export const getCheckoutQuote = catchAsync(async (req, res) => {
  const { district, city, division, country } = req.query;
  const subtotal = Math.max(Number(req.query.subtotal) || 0, 0);
  const discount = Math.min(Math.max(Number(req.query.discount) || 0, 0), subtotal);
  const region = await pricingService.resolveRegionIds({ district, city, division });
  const [shipping, taxConfiguration] = await Promise.all([
    pricingService.getShippingFee({ district, city, division }, subtotal),
    pricingService.getTaxConfiguration({
      company: req.user?.company,
      country: country || null,
      division: region.divisionId || undefined,
      district: region.districtId || undefined,
    }),
  ]);
  const tax = pricingService.computeTax(subtotal, taxConfiguration);
  const total = subtotal - discount + shipping.shippingFee + (tax.inclusive ? 0 : tax.amount);

  res.json({
    status: "success",
    data: {
      subtotal,
      discount,
      shippingFee: shipping.shippingFee,
      taxAmount: tax.amount,
      taxRate: tax.rate,
      taxInclusive: tax.inclusive,
      taxType: taxConfiguration.type,
      total,
    },
  });
});

export const getShippingConfig = catchAsync(async (req, res) => {
  const config = await pricingService.getShippingConfig();
  res.json({ status: "success", data: config });
});

/**
 * Resolve the selling price for a product (or variant) given pricing context.
 * Query: productId, variantId, customerGroup, country, currency, exchangeRate, targetCurrency
 * This is the single source of truth for frontend pricing - the frontend must
 * fetch computed prices from this endpoint, not calculate them client-side.
 */
export const getProductPrice = catchAsync(async (req, res) => {
  const { productId, variantId, customerGroup, country, currency, exchangeRate, targetCurrency, qty } = req.query;

  const product = await Product.findById(req.params.id || productId);
  if (!product) throw new AppError("Product not found", 404);

  let variant = null;
  if (variantId) {
    variant = product.variants.id(variantId);
    if (!variant) throw new AppError("Variant not found", 404);
  }

  const pricing = await pricingService.resolveSellingPrice({
    product,
    variant,
    customerGroup: customerGroup || undefined,
    country: country || undefined,
  });

  // Line item total if qty provided
  let lineItem = null;
  if (qty) {
    lineItem = await pricingService.computeLineItemTotal({
      unitPrice: pricing.sellingPrice,
      qty: parseInt(qty) || 1,
      tax: product.tax || undefined,
      currency: currency || "BDT",
      exchangeRate: exchangeRate ? parseFloat(exchangeRate) : null,
      targetCurrency: targetCurrency || undefined,
    });
  }

  res.json({
    status: "success",
    data: {
      productId: product._id,
      variantId: variantId || null,
      ...pricing,
      ...(lineItem ? { lineItem } : {}),
    },
  });
});

