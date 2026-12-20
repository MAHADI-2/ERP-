import SystemSetting from "../model/SystemSetting.js";
import ShippingZone from "../model/ShippingZone.js";
import TaxConfiguration from "../model/TaxConfiguration.js";
import Division from "../model/Division.js";
import District from "../model/District.js";
import AppError from "../utils/AppError.js";

/**
 * SINGLE PRICING SERVICE (Stage B / B10)
 *
 * Cart, checkout, order creation and the admin pricing preview all call this
 * module. There are NO hardcoded shipping constants in this file: every value
 * comes from SystemSettings (admin editable) or from a ShippingZone record.
 *
 * Resolution order for the shipping fee of an address:
 *   1. If subtotal >= free-shipping threshold -> 0
 *   2. ShippingZone matching the destination district (exact district match)
 *   3. ShippingZone matching the destination division
 *   4. SystemSettings shipping.insideDhaka / shipping.outsideDhaka
 *
 * Setting keys (numbers, editable through PUT /api/v1/settings/:id):
 *   shipping.insideDhaka   default 60
 *   shipping.outsideDhaka  default 120
 *   shipping.freeAbove     default 50000
 */

export const DEFAULT_RETURN_WINDOW_DAYS = 7;
export const DEFAULT_VAT_RATE = 0.5;

export const SHIPPING_SETTING_KEYS = {
  insideDhaka: "shipping.insideDhaka",
  outsideDhaka: "shipping.outsideDhaka",
  freeAbove: "shipping.freeAbove",
};

const DEFAULT_SHIPPING = {
  insideDhaka: 60,
  outsideDhaka: 120,
  freeAbove: 50000,
};

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const findSetting = async (key, session) => {
  let query = SystemSetting.findOne({ key, isActive: { $ne: false } }).lean();
  if (session) query = query.session(session);
  return query;
};

/** Return window (days) from SystemSettings, default 7. [B3] */
export const getReturnWindowDays = async (session = null) => {
  const doc =
    (await findSetting("return.windowDays", session)) ||
    (await findSetting("returnWindowDays", session));
  const parsed = Number(doc?.value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_RETURN_WINDOW_DAYS;
};

/**
 * Reads the shipping configuration from SystemSettings.
 * Returns numbers (never strings) so callers cannot "add" a string to a total.
 */
export const getShippingConfig = async (session = null) => {
  const [inside, outside, freeAbove] = await Promise.all([
    findSetting(SHIPPING_SETTING_KEYS.insideDhaka, session),
    findSetting(SHIPPING_SETTING_KEYS.outsideDhaka, session),
    findSetting(SHIPPING_SETTING_KEYS.freeAbove, session),
  ]);
  return {
    insideDhaka: toNumber(inside?.value, DEFAULT_SHIPPING.insideDhaka),
    outsideDhaka: toNumber(outside?.value, DEFAULT_SHIPPING.outsideDhaka),
    freeAbove: toNumber(freeAbove?.value, DEFAULT_SHIPPING.freeAbove),
    source: "system-settings",
  };
};

const isDhaka = (districtName, divisionName) => {
  const district = String(districtName || "")
    .trim()
    .toLowerCase();
  const division = String(divisionName || "")
    .trim()
    .toLowerCase();
  return (
    district === "dhaka" ||
    (district.includes("dhaka") && division.includes("dhaka"))
  );
};

/**
 * Finds the active ShippingZone for the destination, if any.
 * Matching is by district id, then division id, because zones are stored with
 * ObjectId references to the regional master data.
 */
export const findShippingZone = async (
  { districtId, divisionId },
  session = null,
) => {
  if (districtId) {
    let query = ShippingZone.findOne({ districts: districtId, isActive: true })
      .sort({ createdAt: -1 })
      .lean();
    if (session) query = query.session(session);
    const byDistrict = await query;
    if (byDistrict) return byDistrict;
  }
  if (divisionId) {
    let query = ShippingZone.findOne({ divisions: divisionId, isActive: true })
      .sort({ createdAt: -1 })
      .lean();
    if (session) query = query.session(session);
    const byDivision = await query;
    if (byDivision) return byDivision;
  }
  return null;
};

export const resolveRegionIds = async (
  { district, city, division },
  session = null,
) => {
  const districtName = String(district || city || "").trim();
  const divisionName = String(division || "").trim();
  let districtDoc = null;
  let divisionDoc = null;
  if (divisionName) {
    let query = Division.findOne({
      name: new RegExp(`^${divisionName}$`, "i"),
    });
    if (session) query = query.session(session);
    divisionDoc = await query;
  }
  if (districtName) {
    const districtFilter = { name: new RegExp(`^${districtName}$`, "i") };
    if (divisionDoc) districtFilter.division = divisionDoc._id;
    let query = District.findOne(districtFilter);
    if (session) query = query.session(session);
    districtDoc = await query;
  }
  if (!divisionDoc && districtDoc) {
    let query = Division.findById(districtDoc.division);
    if (session) query = query.session(session);
    divisionDoc = await query;
  }
  return {
    districtId: districtDoc?._id || null,
    divisionId: divisionDoc?._id || null,
    districtName,
    divisionName,
  };
};

/**
 * Resolve the shipping fee for a destination + subtotal.
 * Always returns a finite number >= 0.
 */
export const getShippingFee = async (
  { district, city, division } = {},
  subtotal,
  session = null,
) => {
  const amount = toNumber(subtotal, 0);
  const config = await getShippingConfig(session);

  if (amount >= config.freeAbove) {
    return {
      shippingFee: 0,
      freeShipping: true,
      freeShippingThreshold: config.freeAbove,
      zone: null,
      source: config.source,
    };
  }

  const region = await resolveRegionIds({ district, city, division }, session);
  const zone = await findShippingZone(region, session);
  if (zone) {
    const zoneFree = toNumber(zone.freeShippingThreshold, 0);
    if (zoneFree > 0 && amount >= zoneFree) {
      return {
        shippingFee: 0,
        freeShipping: true,
        freeShippingThreshold: zoneFree,
        zone: { _id: zone._id, name: zone.name, code: zone.code },
        source: "shipping-zone",
      };
    }
    return {
      shippingFee: toNumber(zone.shippingCost, 0),
      freeShipping: false,
      freeShippingThreshold: zoneFree || config.freeAbove,
      zone: { _id: zone._id, name: zone.name, code: zone.code },
      source: "shipping-zone",
    };
  }

  const fee = isDhaka(region.districtName, region.divisionName)
    ? config.insideDhaka
    : config.outsideDhaka;

  return {
    shippingFee: fee,
    freeShipping: false,
    freeShippingThreshold: config.freeAbove,
    zone: null,
    source: config.source,
  };
};

/**
 * Resolve the active tax configuration for a destination.
 * Resolution order (most specific wins): district -> division -> country -> all.
 * No tax rate is hardcoded here; every rate comes from TaxConfiguration.
 * Returns null when no applicable tax is configured (tax = 0).
 */
export const getApplicableTax = async (
  { company, country, division, district },
  appliesTo = "all",
  targetId = null,
  session = null,
  taxNature = null,
) => {
  const now = new Date();
  const buildQuery = (scope, rule) => ({
    company,
    isActive: true,
    appliesTo: rule.appliesTo,
    effectiveFrom: { $lte: now },
    ...scope,
    $and: [
      ...(taxNature === "VAT"
        ? [{ $or: [{ taxNature: "VAT" }, { taxNature: { $exists: false } }] }]
        : taxNature ? [{ taxNature }] : []),
      { $or: [{ effectiveTo: null }, { effectiveTo: { $gt: now } }] },
      rule.targetId
        ? { targetId: rule.targetId }
        : { $or: [{ targetId: null }, { targetId: { $exists: false } }] },
    ],
  });

  const scopes = [
    district ? { district, division: { $exists: false } } : null,
    division ? { division } : null,
    country ? { country } : null,
    {},
  ].filter(Boolean);
  const rules = targetId
    ? [{ appliesTo, targetId }, { appliesTo: "all", targetId: null }]
    : [{ appliesTo }];

  for (const rule of rules) {
    for (const scope of scopes) {
      let query = TaxConfiguration.findOne(buildQuery(scope, rule)).sort({ updatedAt: -1, createdAt: -1 }).lean();
      if (session) query = query.session(session);
      const doc = await query;
      if (doc) return doc;
    }
  }
  return null;
};

export const getTaxConfiguration = async (location, session = null, taxNature = "VAT") => {
  const configuredTax = location.company
    ? await getApplicableTax(location, "all", null, session, taxNature)
    : null;
  if (configuredTax) return configuredTax;
  if (taxNature === "AIT") return null;
  return {
    type: "percent",
    value: DEFAULT_VAT_RATE,
    isInclusive: false,
    code: "VAT",
    taxNature: "VAT",
  };
};

/**
 * Compute tax for an amount given a tax configuration.
 * Returns { rate, amount, inclusive } with finite numbers >= 0.
 * For percent: amount = base * rate/100 (exclusive) or amount = base * rate/(100+rate) (inclusive).
 * For fixed: amount = value (exclusive) or amount = value (inclusive, already included).
 */
export const computeTax = (baseAmount, tax) => {
  const base = Number(baseAmount) || 0;
  if (!tax) return { rate: 0, amount: 0, inclusive: false };
  const value = Number(tax.value) || 0;
  const isInclusive = Boolean(tax.isInclusive);
  let rate = 0;
  let amount = 0;
  if (tax.type === "percent") {
    rate = value;
    if (isInclusive) {
      // base here is the inclusive total; extract the tax portion
      amount = base * (value / (100 + value));
    } else {
      amount = base * (value / 100);
    }
  } else {
    // fixed amount
    rate = 0;
    amount = value;
  }
  return { rate, amount: Math.max(amount, 0), inclusive: isInclusive };
};


/**
 * Totals calculator shared by cart, checkout preview and order creation.
 * server-side validation: every line must have a positive integer quantity and
 * a finite unit price.
 */
export const calculateTotals = ({ items, discount = 0, shippingFee = 0 }) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError("At least one item is required", 400);
  }
  let subtotal = 0;
  for (const item of items) {
    const price = Number(item.price);
    const qty = Number(item.qty);
    if (!Number.isFinite(price) || price < 0)
      throw new AppError("Invalid item price", 400);
    if (!Number.isSafeInteger(qty) || qty < 1)
      throw new AppError("Item quantity must be a positive whole number", 400);
    subtotal += price * qty;
  }
  const safeDiscount = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const safeShipping = Math.max(Number(shippingFee) || 0, 0);
  return {
    subtotal,
    discount: safeDiscount,
    shippingFee: safeShipping,
    total: subtotal - safeDiscount + safeShipping,
  };
};

export default {
  SHIPPING_SETTING_KEYS,
  DEFAULT_RETURN_WINDOW_DAYS,
  DEFAULT_VAT_RATE,
  getReturnWindowDays,
  getShippingConfig,
  getShippingFee,
  findShippingZone,
  resolveRegionIds,
  calculateTotals,
  getApplicableTax,
  getTaxConfiguration,
  computeTax,
};

// ============================================================================
// Phase 3: Product Pricing (single source of truth)
// All pricing logic lives here. No hardcoded currency rates or tax amounts.
// ============================================================================

const toFinite = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Resolve the selling price for a product variant given the pricing context.
 * Resolution order (most specific wins):
 *   1. Customer-group promotional price (if customerGroup matches an active promo)
 *   2. Customer-group base price override
 *   3. Product variant selling price
 *   4. Product base selling price
 *
 * Returns { sellingPrice, compareAtPrice, cost, marginPercent, source }.
 * source is one of: "customer-group-promo", "customer-group", "variant", "product".
 */
export const resolveSellingPrice = async ({
  product,
  variant,
  customerGroup = null,
  country = null,
  session = null,
}) => {
  const cost = toFinite(variant ? variant.purchaseCost : product.purchaseCost, 0);
  const selling = toFinite(variant ? variant.price : product.price, 0);
  const compareAt = toFinite(variant ? variant.compareAt : product.compareAt, 0);
  const wholesale = toFinite(variant ? variant.wholesale : product.wholesale, 0);

  let source = "product";
  let price = selling;

  // Variant-level price takes precedence over product-level
  if (variant && Number.isFinite(variant.price) && variant.price > 0) {
    price = toFinite(variant.price, 0);
    source = "variant";
  }

  // Customer-group promotional price (from SystemSetting: promo.<group>.<sku>)
  if (customerGroup) {
    const promoKey = `promo.${customerGroup}.${variant ? variant.sku : product.sku}`;
    let query = SystemSetting.findOne({ key: promoKey, isActive: true }).lean();
    if (session) query = query.session(session);
    const promo = await query;
    if (promo && Number.isFinite(Number(promo.value)) && Number(promo.value) >= 0) {
      price = Number(promo.value);
      source = "customer-group-promo";
    } else {
      // Customer-group base price override (customer-group.<group>.<sku>)
      const groupKey = `customer-group.${customerGroup}.${variant ? variant.sku : product.sku}`;
      let gq = SystemSetting.findOne({ key: groupKey, isActive: true }).lean();
      if (session) gq = gq.session(session);
      const grp = await gq;
      if (grp && Number.isFinite(Number(grp.value)) && Number(grp.value) >= 0) {
        price = Number(grp.value);
        source = "customer-group";
      }
    }
  }

  // Wholesale price overrides selling when customerGroup is wholesale
  if (customerGroup === "wholesale" && Number.isFinite(wholesale) && wholesale > 0) {
    price = wholesale;
    source = "customer-group";
  }

  const marginPercent = cost > 0 ? ((price - cost) / cost) * 100 : 0;

  return {
    sellingPrice: Math.max(price, 0),
    compareAtPrice: compareAt > 0 ? compareAt : null,
    cost: Math.max(cost, 0),
    marginPercent: Number.isFinite(marginPercent) ? Math.round(marginPercent * 100) / 100 : 0,
    source,
  };
};

/**
 * Convert an amount from one currency to another using an exchange rate.
 * Stores original + converted values separately.
 * Returns { originalAmount, originalCurrency, convertedAmount, convertedCurrency, exchangeRate }.
 */
export const convertCurrency = async ({
  amount,
  fromCurrency = "BDT",
  toCurrency = "BDT",
  exchangeRate = null,
  session = null,
}) => {
  const original = toFinite(amount, 0);
  const from = String(fromCurrency || "BDT").toUpperCase();
  const to = String(toCurrency || "BDT").toUpperCase();

  let rate = toFinite(exchangeRate, 1);
  let rateSource = "provided";

  if (from === to) {
    rate = 1;
    rateSource = "same-currency";
  } else if (!exchangeRate || rate <= 0) {
    // Look up configured exchange rate from SystemSetting: currency.<FROM>_<TO>
    const key = `currency.${from}_${to}`;
    let query = SystemSetting.findOne({ key, isActive: true }).lean();
    if (session) query = query.session(session);
    const doc = await query;
    if (doc && Number.isFinite(Number(doc.value)) && Number(doc.value) > 0) {
      rate = Number(doc.value);
      rateSource = "system-setting";
    } else {
      rate = 1;
      rateSource = "fallback-parity";
    }
  }

  const converted = original * rate;

  return {
    originalAmount: original,
    originalCurrency: from,
    convertedAmount: Number(converted.toFixed(2)),
    convertedCurrency: to,
    exchangeRate: rate,
    exchangeRateSource: rateSource,
  };
};

/**
 * Compute the final payable amount for a line item including tax.
 * Returns { lineSubtotal, taxAmount, taxRate, taxInclusive, lineTotal, currency }.
 */
export const computeLineItemTotal = async ({
  unitPrice,
  qty = 1,
  tax,
  currency = "BDT",
  exchangeRate = null,
  targetCurrency = null,
}) => {
  const price = toFinite(unitPrice, 0);
  const quantity = Math.max(Math.floor(Number(qty) || 1), 1);
  const lineSubtotal = price * quantity;

  let taxResult = { rate: 0, amount: 0, inclusive: false };
  if (tax) {
    taxResult = computeTax(lineSubtotal, tax);
  }

  const lineTotal = taxResult.inclusive ? lineSubtotal : lineSubtotal + taxResult.amount;

  let currencyInfo = null;
  if (targetCurrency && targetCurrency !== currency) {
    currencyInfo = await convertCurrency({
      amount: lineTotal,
      fromCurrency: currency,
      toCurrency: targetCurrency,
      exchangeRate,
    });
  }

  return {
    lineSubtotal,
    qty: quantity,
    unitPrice: price,
    taxRate: taxResult.rate,
    taxAmount: taxResult.amount,
    taxInclusive: taxResult.inclusive,
    lineTotal: Math.max(lineTotal, 0),
    currency,
    ...(currencyInfo ? { currencyInfo } : {}),
  };
};

/**
 * Validate a price value: must be a finite number >= 0.
 * Throws AppError if invalid.
 */
export const validatePrice = (value, fieldName = "price") => {
  if (value === null || value === undefined || value === "") {
    throw new AppError(`Invalid ${fieldName}: must be a non-negative number`, 400);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new AppError(`Invalid ${fieldName}: must be a non-negative number`, 400);
  }
  return parsed;
};

/**
 * Validate a SKU: must be a non-empty string.
 * Throws AppError if invalid.
 */
export const validateSku = (sku) => {
  if (!sku || typeof sku !== "string" || sku.trim().length === 0) {
    throw new AppError("SKU is required and must be a non-empty string", 400);
  }
  return sku.trim();
};
