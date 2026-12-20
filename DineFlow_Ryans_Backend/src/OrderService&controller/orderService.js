import crypto from "crypto";
import axios from "axios";
import mongoose from "mongoose";
import Order from "../model/Order.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import Inventory from "../model/Inventory.js";
import InventoryReservation from "../model/InventoryReservation.js";
import StockMovement from "../model/StockMovement.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import CouponRedemption from "../model/CouponRedemption.js";
import Coupon from "../model/Coupon.js";
import User from "../model/User.js";
import CustomerGroup from "../model/CustomerGroup.js";
import Warehouse from "../model/Warehouse.js";
import Division from "../model/Division.js";
import District from "../model/District.js";
import AppError from "../utils/AppError.js";
import { effectivePrice } from "../utils/pricing.js";
import * as pricingService from "../PricingService&controller/pricingService.js";
import * as cartService from "../CartService&controller/cartService.js";
import { getSettingValue } from "../utils/systemSettings.js";
import * as couponService from "../CouponService&controller/couponService.js";
import * as emiService from "../EMIService&controller/emiService.js";
import * as warrantyService from "../WarrantyService&controller/warrantyService.js";
import { sendMail } from "../utils/mailer.js";
import { auditLog } from "../utils/auditLogger.js";
import { employeeWarehouseFilter, assertWarehouseAccess } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import PaymentTransaction from "../model/PaymentTransaction.js";
import { withTransaction } from "../utils/transaction.js";
import SystemSetting from "../model/SystemSetting.js";
import Refund from "../model/Refund.js";
import * as refundService from "../RefundService&controller/refundService.js";
import * as taskService from "../EmployeeTaskService&controller/employeeTaskService.js";
import EmployeeTask from "../model/EmployeeTask.js";
import { resolveWholesalePrice } from "../WholesalePricingService&controller/wholesalePricingService.js";
import { postDeliveredOrderJournal } from "../utils/operationalJournalPosting.js";
import { getFinancialMetrics } from "../AnalyticsService&controller/metricsService.js";
import { toStartOfDay, toEndOfDay, dhakaPeriodStart } from "../utils/dateHelpers.js";
import CustomerTask from "../model/CustomerTask.js";

const orderNo = () => "RYN-" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString("hex").toUpperCase();

// Shipping pricing comes from ShippingZone / SystemSettings through the single
// pricing service (no hardcoded constants here).
const shippingFeeFor = async (address, subtotal, session) =>
  pricingService.getShippingFee(
    { district: address.district, city: address.city, division: address.division },
    subtotal,
    session
  );

const toNumberOrZero = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/**
 * Compute Order paymentStatus from paidAmount vs total.
 *  - paidAmount <= 0   -> "pending"
 *  - 0 < paidAmount < total -> "partial"
 *  - paidAmount >= total -> "paid"
 */
export const computePaymentStatus = (paidAmount, total) => {
  const paid = Number(paidAmount || 0);
  const totalAmount = Number(total || 0);
  if (paid <= 0) return "pending";
  if (paid >= totalAmount) return "paid";
  return "partial";
};

const buildItems = async (raw, { company, userId, customerGroup, currency, session }) => {
  let productQuery = Product.find({ _id: { $in: raw.map((i) => i.product) }, isActive: true });
  if (session) productQuery = productQuery.session(session);
  const products = await productQuery;
  const map = new Map(products.map((p) => [String(p._id), p]));
  const variantIds = raw.map((r) => r.productVariant).filter(Boolean);
  let variantQuery = ProductVariant.find({ _id: { $in: variantIds } });
  if (session) variantQuery = variantQuery.session(session);
  const variants = variantIds.length ? await variantQuery : [];
  const variantMap = new Map(variants.map((v) => [String(v._id), v]));
  const group = customerGroup
    ? await CustomerGroup.findOne({ _id: customerGroup, company, isActive: true }).session(session)
    : null;
  if (customerGroup && !group) throw new AppError("Customer group is unavailable for this company", 409);

  return Promise.all(raw.map(async (r) => {
    const p = map.get(String(r.product));
    if (!p) throw new AppError("A product in your order is no longer available", 404);
    const qty = Number(r.qty);
    if (!Number.isSafeInteger(qty) || qty < 1) {
      throw new AppError("Product quantities must be positive whole numbers", 400);
    }
    const variant = r.productVariant ? variantMap.get(String(r.productVariant)) : null;
    if (r.productVariant && !variant) throw new AppError(`Product variant ${r.productVariant} not found`, 404);
    const specs = p.specs instanceof Map ? Object.fromEntries(p.specs) : p.specs || {};
    if (variant && variant.isActive === false) {
      throw new AppError(`Variant ${variant.name} is no longer available`, 409);
    }
    const basePrice = toNumberOrZero(variant ? variant.price : effectivePrice(p));
    const wholesalePrice = await resolveWholesalePrice({
      company,
      customer: userId,
      customerGroup,
      product: p._id,
      productVariant: variant?._id || null,
      quantity: qty,
      currency,
      session,
    });
    const groupDiscount = Number(group?.discountPercent) || 0;
    const price = wholesalePrice
      ? Number(wholesalePrice.price)
      : Math.round(basePrice * (1 - groupDiscount / 100) * 100) / 100;
    return {
      product: p._id,
      productVariant: variant ? variant._id : undefined,
      name: variant ? `${p.name} - ${variant.name}` : p.name,
      image: p.images?.[0] || "",
      model: specs.Model || specs["Model Number"] || specs.Variant || p.productCode || "",
      sku: variant ? variant.sku : (p.sku || ""),
      specs, brand: p.brand, category: p.category,
      price,
      priceSource: wholesalePrice ? (wholesalePrice.customer ? "customer-price" : "customer-group-price") : groupDiscount > 0 ? "customer-group-discount" : variant ? "variant" : "product",
      wholesalePricing: wholesalePrice?._id,
      purchaseCost: toNumberOrZero(variant ? variant.purchaseCost : p.purchaseCost),
      qty,
      warrantyMonths: Number(p.warrantyMonths) || 0,
      _emi: p.emiAvailable,
    };
  }));
};

// Resolve the fulfillment warehouse from the shipping address (division/district).
const resolveWarehouse = async (address) => {
  const divisionName = String(address.division || "").trim();
  const districtName = String(address.district || address.city || "").trim();
  let warehouse = null;
  if (divisionName || districtName) {
    const division = divisionName ? await Division.findOne({ name: new RegExp(`^${divisionName}$`, "i"), isActive: true }).lean() : null;
    let district = null;
    if (districtName && division) {
      district = await District.findOne({ name: new RegExp(`^${districtName}$`, "i"), division: division._id, isActive: true }).lean();
    }
    if (district) {
      warehouse = await Warehouse.findOne({ district: district._id, isActive: true }).lean();
    }
    if (!warehouse && division) {
      warehouse = await Warehouse.findOne({ division: division._id, isActive: true }).lean();
    }
  }
  if (!warehouse) {
    warehouse = await Warehouse.findOne({ isActive: true }).lean();
  }
  return warehouse;
};

const aggregateItems = (items) => {
  const grouped = new Map();
  for (const item of items) {
    const key = `${String(item.product)}:${String(item.productVariant || "")}`;
    const current = grouped.get(key);
    if (current) current.qty += item.qty;
    else grouped.set(key, { ...item });
  }
  return [...grouped.values()];
};

const recordStatusHistory = async (session, order, { status, note, employee, at = new Date() }) => {
  await OrderStatusHistory.create([{
    order: order._id,
    status,
    note,
    actor: employee?._id,
    actorName: employee?.name,
    occurredAt: at,
  }], { session });
};

// Inventory is the single source of truth (B9). Product.stock is a derived
// catalogue counter and is updated in the same transaction, but a missing /
// inconsistent catalogue counter must never block a sale.
const decrementProductStock = async (session, productId, qty) => {
  const result = await Product.updateOne(
    { _id: productId, stock: { $gte: qty } },
    { $inc: { stock: -qty } },
    { session }
  );
  if (!result.modifiedCount) {
    // Derive from inventory instead of failing the sale.
    await deriveProductStock(session, productId);
  }
};

const incrementProductStock = async (session, productId, qty) => {
  const result = await Product.updateOne({ _id: productId }, { $inc: { stock: qty } }, { session });
  if (!result.matchedCount) throw new AppError("Product no longer exists", 409);
};

/**
 * Recomputes available Product.stock from inventory (single source of truth).
 * stock = SUM(physicalStock - reservedStock - inTransitStock) per warehouse.
 */
export const deriveProductStock = async (session, productId) => {
  const rows = await Inventory.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(String(productId)) } },
    {
      $group: {
        _id: null,
        physical: { $sum: { $convert: { input: "$physicalStock", to: "double", onError: 0, onNull: 0 } } },
        reserved: { $sum: { $convert: { input: "$reservedStock", to: "double", onError: 0, onNull: 0 } } },
        inTransit: { $sum: { $convert: { input: "$inTransitStock", to: "double", onError: 0, onNull: 0 } } },
      },
    },
  ]).session(session || null);
  const row = rows[0] || { physical: 0, reserved: 0, inTransit: 0 };
  const derived = Math.max(0, Math.round(row.physical - row.reserved - row.inTransit));
  await Product.updateOne({ _id: productId }, { $set: { stock: derived } }, { session });
  return { derived, physical: row.physical, reserved: row.reserved, inTransit: row.inTransit };
};

const reservationFilter = (orderId, item, warehouseId) => ({
  order: orderId,
  product: item.product,
  productVariant: item.productVariant || null,
  warehouse: warehouseId,
});

const reserveStock = async (session, items, warehouseId, order) => {
  for (const item of aggregateItems(items)) {
    // Idempotent: a retried checkout must not double-reserve.
    const existing = await InventoryReservation.findOne(reservationFilter(order._id, item, warehouseId)).session(session);
    if (existing) {
      if (existing.status === "reserved") continue;
      throw new AppError(`${item.name}: reservation was already finalized`, 409);
    }

    // Ensure inventory record exists with initial stock from product
    const stockSource = item.productVariant
      ? await ProductVariant.findById(item.productVariant).session(session)
      : await Product.findById(item.product).session(session);
    if (!stockSource) throw new AppError(`${item.name}: stock source is no longer available`, 409);
    await Inventory.findOneAndUpdate(
      { product: item.product, productVariant: item.productVariant || null, warehouse: warehouseId },
      {
        $setOnInsert: {
          physicalStock: stockSource.stock ?? 0,
          reservedStock: 0,
          inTransitStock: 0,
          damagedStock: 0,
        },
      },
      { upsert: true, session }
    );

    // Atomic conditional reservation: concurrent last-unit purchases cannot
    // both succeed because the filter re-checks the counters.
    let batchAllocations = [];
    const inventoryForBatches = await Inventory.findOne({
      product: item.product,
      productVariant: item.productVariant || null,
      warehouse: warehouseId,
    }).session(session);
    if (inventoryForBatches?.batches?.some((batch) => Number(batch.quantityAvailable || 0) > 0)) {
      const now = new Date();
      const candidates = [...inventoryForBatches.batches]
        .filter((batch) => Number(batch.quantityAvailable || 0) > 0)
        .filter((batch) => !batch.expiryDate || new Date(batch.expiryDate) >= now)
        .sort((a, b) => {
          if (!a.expiryDate) return 1;
          if (!b.expiryDate) return -1;
          return new Date(a.expiryDate) - new Date(b.expiryDate);
        });
      let remaining = item.qty;
      for (const batch of candidates) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(batch.quantityAvailable || 0));
        batchAllocations.push({ batchNumber: batch.batchNumber, quantity: take });
        remaining -= take;
      }
      if (remaining > 0) throw new AppError(`${item.name}: insufficient unexpired batch quantity`, 409);
      for (const allocation of batchAllocations) {
        const changedBatch = await Inventory.updateOne(
          {
            _id: inventoryForBatches._id,
            "batches.batchNumber": allocation.batchNumber,
            "batches.quantityAvailable": { $gte: allocation.quantity },
          },
          { $inc: { "batches.$.quantityAvailable": -allocation.quantity } },
          { session },
        );
        if (!changedBatch.modifiedCount) throw new AppError(`${item.name}: batch allocation changed concurrently`, 409);
      }
    }

    const changed = await Inventory.updateOne(
      {
        product: item.product,
        productVariant: item.productVariant || null,
        warehouse: warehouseId,
        $expr: {
          $gte: [
            {
              $subtract: [
                { $subtract: ["$physicalStock", "$reservedStock"] },
                { $ifNull: ["$inTransitStock", 0] },
              ],
            },
            item.qty,
          ],
        },
      },
      { $inc: { reservedStock: item.qty } },
      { session }
    );
    if (!changed.modifiedCount) {
      const inventory = await Inventory.findOne({
        product: item.product,
        productVariant: item.productVariant || null,
        warehouse: warehouseId,
      }).session(session);
      if (!inventory) throw new AppError(`No inventory record for ${item.name} in the fulfillment warehouse`, 409);
      const available = inventory.physicalStock - inventory.reservedStock - inventory.inTransitStock;
      throw new AppError(`${item.name}: only ${Math.max(available, 0)} available in the fulfillment warehouse`, 409);
    }

    const inventoryAfter = await Inventory.findOne({
      product: item.product,
      productVariant: item.productVariant || null,
      warehouse: warehouseId,
    }).session(session);
    const previousAvailable = inventoryAfter.availableStock + item.qty;

    // Only variant-linked products keep their own variant counter; a
    // variant-aware inventory row must never touch the parent variant stock.
    if (item.productVariant) {
      const variantStock = await ProductVariant.updateOne(
        { _id: item.productVariant, stock: { $gte: item.qty } },
        { $inc: { stock: -item.qty } },
        { session }
      );
      if (!variantStock.modifiedCount) {
        throw new AppError(`${item.name}: variant stock is inconsistent with inventory`, 409);
      }
    }
    await decrementProductStock(session, item.product, item.qty);

    const referenceKey = `${order._id}:${item.product}:${String(item.productVariant || "")}:${warehouseId}`;
    await InventoryReservation.create([{
      order: order._id,
      referenceType: "order",
      referenceId: order._id,
      product: item.product,
      productVariant: item.productVariant || null,
      warehouse: warehouseId,
      quantity: item.qty,
      batchAllocations,
      referenceKey,
    }], { session });
    await StockMovement.create([{
      product: item.product,
      productVariant: item.productVariant || null,
      warehouse: warehouseId,
      previousQuantity: previousAvailable,
      changedQuantity: -item.qty,
      newQuantity: previousAvailable - item.qty,
      operation: "order-reserve",
      referenceType: "order",
      referenceId: order._id,
      referenceNumber: order.orderNumber,
      idempotencyKey: `${referenceKey}:reserve`,
      reason: `Order reservation ${item.qty} x ${item.name}`,
    }], { session });
  }
};

/**
 * Idempotently verify/reserve stock for payment confirmation paths.
 */
export const reserveOrderStock = async (session, order, warehouseId) => {
  if (order.stockReserved) return { reserved: 0, skipped: true };
  const items = order.items.map((it) => ({
    product: it.product,
    productVariant: it.productVariant,
    qty: it.qty,
    name: it.name,
  }));
  await reserveStock(session, items, warehouseId, order);
  order.stockReserved = true;
  await order.save({ session });
  return { reserved: items.length, skipped: false };
};

// Release reserved stock for an order (cancellation / failed / expired payment).
// Idempotent: only reservations still in "reserved" state are released, and a
// released reservation is never released twice (single atomic claim).
const releaseReservation = async (session, order, reason = "Order cancelled") => {
  if (!order.stockReserved) return { released: 0 };
  const reservations = await InventoryReservation.find({ order: order._id, status: "reserved" }).session(session);
  if (!reservations.length) {
    const any = await InventoryReservation.countDocuments({ order: order._id }).session(session);
    if (!any) throw new AppError("Order reservation is missing; manual inventory reconciliation is required", 409);
    // Everything was already released or consumed: nothing to do.
    order.stockReserved = false;
    return { released: 0 };
  }
  let released = 0;
  for (const reservation of reservations) {
    const claimed = await InventoryReservation.findOneAndUpdate(
      { _id: reservation._id, status: "reserved" },
      { $set: { status: "released", releasedAt: new Date() } },
      { session, new: false }
    );
    if (!claimed) continue; // another instance already released it

    const changed = await Inventory.updateOne(
      { product: reservation.product, productVariant: reservation.productVariant || null, warehouse: reservation.warehouse },
      { $inc: { reservedStock: -reservation.quantity } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Reserved inventory record is missing; manual reconciliation is required", 409);

    if (reservation.productVariant) {
      const variantStock = await ProductVariant.updateOne(
        { _id: reservation.productVariant },
        { $inc: { stock: reservation.quantity } },
        { session }
      );
      if (!variantStock.modifiedCount) throw new AppError("Product variant no longer exists", 409);
    }
    await incrementProductStock(session, reservation.product, reservation.quantity);

    const inventory = await Inventory.findOne({
      product: reservation.product,
      productVariant: reservation.productVariant || null,
      warehouse: reservation.warehouse,
    }).session(session);

    for (const allocation of reservation.batchAllocations || []) {
      await Inventory.updateOne(
        { _id: inventory._id, "batches.batchNumber": allocation.batchNumber },
        { $inc: { "batches.$.quantityAvailable": allocation.quantity } },
        { session },
      );
    }

    await StockMovement.create([{
      product: reservation.product,
      productVariant: reservation.productVariant || null,
      warehouse: reservation.warehouse,
      previousQuantity: inventory.availableStock - reservation.quantity,
      changedQuantity: reservation.quantity,
      newQuantity: inventory.availableStock,
      operation: "order-release",
      referenceType: "order",
      referenceId: order._id,
      referenceNumber: order.orderNumber,
      idempotencyKey: `${reservation.referenceKey}:release`,
      reason: `${reason}: released ${reservation.quantity}`,
    }], { session });
    released += 1;
  }
  order.stockReserved = false;
  return { released };
};

// Finalize stock deduction on delivery (move reserved -> physical deduction).
const finalizeStock = async (session, order) => {
  if (order.stockFinalized || !order.stockReserved) return;
  const reservations = await InventoryReservation.find({ order: order._id, status: "reserved" }).session(session);
  if (!reservations.length) throw new AppError("Order reservation is missing; manual inventory reconciliation is required", 409);
  for (const reservation of reservations) {
    const inventory = await Inventory.findOne({ product: reservation.product, productVariant: reservation.productVariant || null, warehouse: reservation.warehouse }).session(session);
    if (!inventory) throw new AppError("Reserved inventory record is missing; manual reconciliation is required", 409);
    const changed = await Inventory.updateOne(
      {
        _id: inventory._id,
        physicalStock: { $gte: reservation.quantity },
        reservedStock: { $gte: reservation.quantity },
      },
      { $inc: { physicalStock: -reservation.quantity, reservedStock: -reservation.quantity } },
      { session }
    );
    if (!changed.modifiedCount) throw new AppError("Reserved inventory is inconsistent; manual reconciliation is required", 409);
    if (Array.isArray(reservation.batchAllocations) && reservation.batchAllocations.length > 0) {
      for (const allocation of reservation.batchAllocations) {
        await Inventory.updateOne(
          { _id: inventory._id, "batches.batchNumber": allocation.batchNumber },
          { $push: { "batches.$.salesHistory": { order: order._id, quantity: allocation.quantity, soldAt: new Date() } } },
          { session },
        );
      }
    }
    await Product.updateOne({ _id: reservation.product }, { $inc: { sold: reservation.quantity } }, { session });
    await InventoryReservation.updateOne(
      { _id: reservation._id, status: "reserved" },
      { $set: { status: "consumed", consumedAt: new Date() } },
      { session }
    );
    await StockMovement.create([{
      product: reservation.product,
      productVariant: reservation.productVariant || null,
      warehouse: reservation.warehouse,
      previousQuantity: inventory.availableStock + reservation.quantity,
      changedQuantity: -reservation.quantity,
      newQuantity: inventory.availableStock,
      operation: "order-finalize",
      referenceType: "order",
      referenceId: order._id,
      referenceNumber: order.orderNumber,
      idempotencyKey: `${reservation.referenceKey}:consume`,
      reason: `Order delivered: finalized ${reservation.quantity}`,
    }], { session });
  }
  order.stockFinalized = true;
};

// body: { shippingAddress | addressId, paymentMethod, couponCode, emi:{bank,months}, items? (buy-now) , note, idempotencyKey, currency?, exchangeRate? }
// userId can be null for guest checkout
export const createOrder = async (userId, body, req = null, { clearCartOnCreate = true, session: existingSession = null, quotationDocument = null } = {}) => {
  const idempotencyKey = body.idempotencyKey;
  if (idempotencyKey) {
    const existing = await Order.findOne({ user: userId, idempotencyKey });
    if (existing) return existing;
  }

  const fromCart = !(body.items && body.items.length);
  let order;
  try {
    const createInSession = async (session) => {
      let user = null;
      if (userId) {
        user = await User.findById(userId).session(session);
        if (!user) throw new AppError("User not found", 404);
        if (user.isBlocked) throw new AppError("Account is blocked", 403);
      }

      let address = body.shippingAddress;
      if (!address && body.addressId) {
        if (!userId) throw new AppError("Address ID requires authentication", 400);
        address = user.addresses.id(body.addressId)?.toObject();
      }
      if (!address) throw new AppError("Shipping address is required", 400);

      const paymentMethod = body.paymentMethod || "COD";
      if (!["COD", "CREDIT", "ONLINE", "SSLCOMMERZ", "EMI"].includes(paymentMethod)) {
        throw new AppError("Invalid payment method", 400);
      }
      if (paymentMethod === "CREDIT" && !user) {
        throw new AppError("Customer credit terms require an authenticated account", 401);
      }

      // ---- Currency / FX resolution ----
      const companyId = user?.company || req?.user?.company || null;
      const orderCurrency = body.currency || await getSettingValue(companyId, "order.defaultCurrency", "BDT", session);
      const orderCurrencyUpper = String(orderCurrency || "BDT").toUpperCase();
      const providedExchangeRate = body.exchangeRate ? Number(body.exchangeRate) : null;

      const rawItems = body.items && body.items.length
        ? body.items
        : (await cartService.getCart(userId)).items.map((item) => ({ product: item.product, productVariant: item.productVariant, qty: item.qty }));
      if (!rawItems.length) throw new AppError("No items to order", 400);

      const customerGroupId = user?.customerGroup || null;
      const items = await buildItems(rawItems, {
        company: companyId,
        userId,
        customerGroup: customerGroupId,
        currency: orderCurrencyUpper,
        session,
      });

      // ---- Tax (country/region configured, never hardcoded) ----
      const region = await pricingService.resolveRegionIds({
        division: address.division || null,
        district: address.district || address.city || null,
      }, session);
      const taxLocation = {
        company: companyId,
        country: address.country || null,
        division: region.divisionId || undefined,
        district: region.districtId || undefined,
      };
      const itemsWithTax = await Promise.all(items.map(async (item) => {
        const categoryVat = item.category
          ? await pricingService.getApplicableTax(taxLocation, "product-category", item.category, session, "VAT")
          : null;
        const categoryCustom = item.category && !categoryVat
          ? await pricingService.getApplicableTax(taxLocation, "product-category", item.category, session, "CUSTOM")
          : null;
        const categoryTax = categoryVat || categoryCustom;
        const taxConfiguration = categoryTax?.taxNature !== "AIT"
          ? categoryTax || await pricingService.getTaxConfiguration(taxLocation, session)
          : await pricingService.getTaxConfiguration(taxLocation, session);
        const base = Number(item.price) * Number(item.qty);
        const vatTaxSnapshot = {
          value: Number(taxConfiguration.vatRate ?? taxConfiguration.value) || 0,
          type: taxConfiguration.type,
          isInclusive: Boolean(taxConfiguration.isInclusive),
          code: taxConfiguration.code,
          taxNature: taxConfiguration.taxNature || "VAT",
        };
        const vatTax = pricingService.computeTax(base, vatTaxSnapshot);
        const categoryAit = item.category
          ? await pricingService.getApplicableTax(taxLocation, "product-category", item.category, session, "AIT")
          : null;
        const aitConfiguration = categoryAit ||
          await pricingService.getApplicableTax(taxLocation, "all", null, session, "AIT");
        const aitTaxSnapshot = aitConfiguration && {
          value: Number(aitConfiguration.aitRate ?? aitConfiguration.value) || 0,
          type: aitConfiguration.type,
          isInclusive: Boolean(aitConfiguration.isInclusive),
        };
        const aitTax = aitTaxSnapshot
          ? pricingService.computeTax(base, aitTaxSnapshot)
          : { rate: 0, amount: 0, inclusive: false };
        return {
          ...item,
          taxRate: vatTax.rate,
          taxAmount: vatTax.amount,
          taxInclusive: vatTax.inclusive,
          taxCode: vatTaxSnapshot.code,
          taxNature: vatTaxSnapshot.taxNature,
          vatTaxRate: vatTax.rate,
          vatTaxAmount: vatTax.amount,
          aitTaxRate: aitTax.rate,
          aitTaxAmount: aitTax.amount,
          aitTaxInclusive: aitTax.inclusive,
          aitCollectAtCheckout: Boolean(aitConfiguration?.collectAitAtCheckout),
          vatTaxCode: vatTaxSnapshot.code,
          aitTaxCode: aitConfiguration?.code,
          vatRegistrationNumber: taxConfiguration.vatRegistrationNumber,
          mushakCode: taxConfiguration.mushakCode,
          aitWithholdingType: aitConfiguration?.aitWithholdingType || "none",
        };
      }));

      const subtotal = itemsWithTax.reduce((sum, item) => sum + item.price * item.qty, 0);
      let discount = 0;
      let couponDoc = null;
      if (body.couponCode) {
        const result = await couponService.evaluate(body.couponCode, subtotal, userId);
        discount = result.discount;
        couponDoc = result.coupon;
      }

      const shipping = await shippingFeeFor(address, subtotal, session);
      const fee = shipping.shippingFee;
      const totals = pricingService.calculateTotals({ items: itemsWithTax, discount, shippingFee: fee });
      const taxTotal = itemsWithTax.reduce(
        (sum, item) => sum +
          (item.taxInclusive ? 0 : item.vatTaxAmount) +
          (item.aitCollectAtCheckout && !item.aitTaxInclusive ? item.aitTaxAmount : 0),
        0,
      );
      const total = totals.total + taxTotal;
      const taxBreakdown = {
        vatAmount: roundMoney(itemsWithTax.reduce((sum, item) => sum + Number(item.vatTaxAmount || 0), 0)),
        aitAmount: roundMoney(itemsWithTax.reduce((sum, item) => sum + Number(item.aitTaxAmount || 0), 0)),
        aitCollectedAmount: roundMoney(itemsWithTax.reduce(
          (sum, item) => sum + (item.aitCollectAtCheckout ? Number(item.aitTaxAmount || 0) : 0),
          0,
        )),
      };
      if (paymentMethod === "CREDIT") {
        const group = customerGroupId
          ? await CustomerGroup.findOne({ _id: customerGroupId, company: companyId, isActive: true }).session(session)
          : null;
        if (!user.creditEnabled || !group?.isWholesale) {
          throw new AppError("Approved wholesale credit terms are required for credit checkout", 403);
        }
        if (roundMoney((Number(user.creditExposure) || 0) + total) > Number(user.creditLimit || 0)) {
          throw new AppError("Order exceeds the customer's available credit limit", 409);
        }
      }
      let emi;
      if (paymentMethod === "EMI") {
        if (!body.emi) throw new AppError("emi {bank, months} is required", 400);
        if (itemsWithTax.some((item) => !item._emi)) throw new AppError("Some products are not EMI eligible", 400);
        emi = emiService.calculate({ price: total, bank: body.emi.bank, months: body.emi.months });
      }

      const warehouse = await resolveWarehouse(address);
      if (!warehouse) throw new AppError("No fulfillment warehouse is configured for this address", 409);

      const now = new Date();

      const orderData = {
        _id: new mongoose.Types.ObjectId(),
        orderNumber: orderNo(),
        company: companyId || undefined,
        items: itemsWithTax.map((item) => ({
          ...item,
          currency: orderCurrencyUpper,
          exchangeRate: providedExchangeRate || 1,
          originalPrice: item.price,
          displayPrice: item.price * (providedExchangeRate || 1),
        })),
        shippingAddress: {
          ...address,
          district: address.district || address.city,
          city: address.district || address.city,
          division: address.division || address.area,
        },
        warehouse: warehouse._id,
        currency: orderCurrencyUpper,
        exchangeRate: providedExchangeRate || 1,
        paymentMethod,
        salesChannel: body.salesChannel || (req?.user?.isEmployee?.() ? "staff" : "online"),
        posRegister: body.posRegister || undefined,
        posSession: body.posSession || undefined,
        cashier: body.salesChannel === "pos" ? req?.user?._id : undefined,
        quotation: quotationDocument || undefined,
        customerGroup: customerGroupId || undefined,
        paymentStatus: "pending",
        orderStatus: "pending",
        subtotal: totals.subtotal,
        shippingFee: totals.shippingFee,
        discount: totals.discount,
        taxBreakdown,
        couponCode: couponDoc?.code,
        total,
        emi: emi && {
          bank: emi.bank,
          months: Number(emi.months),
          monthlyAmount: Number(emi.monthlyAmount) || 0,
          totalPayable: Number(emi.totalPayable) || 0,
        },
        note: body.note,
        idempotencyKey,
        stockReserved: false,
      };

      if (userId) {
        orderData.user = userId;
      }

      const newOrder = new Order(orderData);

      await reserveStock(session, items, warehouse._id, newOrder);
      newOrder.stockReserved = true;
      await newOrder.save({ session });
      await recordStatusHistory(session, newOrder, {
        status: "pending",
        note: "Order placed",
        employee: req?.user,
        at: now,
      });

      if (paymentMethod !== "CREDIT") {
        const paymentMethodForAttempt = paymentMethod === "ONLINE" ? "SSLCOMMERZ" : paymentMethod;
        await PaymentTransaction.create([{
          order: newOrder._id,
          user: userId || null,
          attemptNumber: 1,
          method: paymentMethodForAttempt,
          amount: emi?.totalPayable || total,
          status: "pending",
          idempotencyKey: body.paymentIdempotencyKey || idempotencyKey || `order-payment:${newOrder._id}`,
        }], { session });
      }

      if (couponDoc) {
        const couponFilter = { _id: couponDoc._id, isActive: true };
        if (couponDoc.usageLimit) couponFilter.usedCount = { $lt: couponDoc.usageLimit };
        if (couponDoc.oncePerUser && userId) couponFilter.usedBy = { $ne: userId };
        const couponUpdate = await Coupon.updateOne(
          couponFilter,
          { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } },
          { session }
        );
        if (!couponUpdate.modifiedCount) throw new AppError("Coupon is no longer available", 409);
        await CouponRedemption.create([{
          coupon: couponDoc._id,
          customer: userId || null,
          order: newOrder._id,
          discount,
        }], { session });
      }
      if (paymentMethod === "CREDIT") {
        const exposure = await User.updateOne(
          {
            _id: user._id,
            creditEnabled: true,
            $expr: {
              $lte: [
                { $add: [{ $ifNull: ["$creditExposure", 0] }, total] },
                { $ifNull: ["$creditLimit", 0] },
              ],
            },
          },
          { $inc: { creditExposure: total } },
          { session },
        );
        if (exposure.modifiedCount !== 1) {
          throw new AppError("Credit limit was reached while placing this order; retry after reviewing the account balance", 409);
        }
      }
      return newOrder;
    };
    order = existingSession ? await createInSession(existingSession) : await withTransaction(createInSession);
  } catch (e) {
    if (e.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ user: userId, idempotencyKey });
      if (existing) return existing;
    }
    throw e;
  }

  const webhookPayload = {
    event: "new_order",
    orderNumber: order.orderNumber,
    customerName: order.shippingAddress.name,
    totalAmount: order.total,
    paymentMethod: order.paymentMethod,
    items: order.items.map((i) => ({ name: i.name, qty: i.qty })),
  };
  try {
    axios.post("http://localhost:5678/webhook/8816c082-1d79-4ee5-b35a-c3f055f3d659", webhookPayload)
      .then(() => console.log("Webhook sent to n8n successfully"))
      .catch((err) => console.error("WEBHOOK ERROR:", err.message));
  } catch (err) {
    console.error("WEBHOOK ERROR:", err.message);
  }

  if (fromCart && clearCartOnCreate && userId) await cartService.clear({ userId });
  if (userId) {
    const user = await User.findById(userId).select("email");
    if (user?.email) {
      sendMail({
        to: user.email,
        subject: `Order ${order.orderNumber} received`,
        text: `Thanks! Your order total is ${order.currency} ${order.total}.`,
      });
    }
  }
  await auditLog({
    user: req?.user,
    action: "order.create",
    entity: "Order",
    entityId: order._id,
    changes: { orderNumber: order.orderNumber, paymentMethod: order.paymentMethod, total: order.total },
    req,
  });
  if (order.warehouse) {
    try {
      const warehouse = await Warehouse.findById(order.warehouse).select("manager branch company");
      const existingTask = await EmployeeTask.exists({
        relatedEntity: "Order",
        relatedEntityId: order._id,
        taskType: "order-fulfillment",
        status: { $in: ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated"] },
      });
      if (warehouse?.manager && !existingTask) {
        const manager = await User.findById(warehouse.manager).select("name role status isBlocked");
        if (manager && manager.role === "warehouse-manager" && manager.status === "active" && !manager.isBlocked) {
          await taskService.createTask({
            title: `Fulfill order ${order.orderNumber}`,
            description: "Receive the routed order and delegate picking, packing, stock verification, and preparation tasks to warehouse operators.",
            taskType: "order-fulfillment",
            assignedTo: manager._id,
            assignedToRole: manager.role,
            company: order.company || warehouse.company,
            branch: warehouse.branch,
            warehouse: warehouse._id,
            relatedEntity: "Order",
            relatedEntityId: order._id,
            relatedEntityNumber: order.orderNumber,
            priority: "high",
            requiresApproval: false,
            skipManagedCheck: true,
          }, manager, req);
        }
      }
    } catch (taskError) {
      console.error("FULFILLMENT_TASK_ERROR", taskError?.message || taskError);
    }
  }
  return order;
};

/**
 * Releases reserved stock for an online-payment order that will never be paid
 * (payment failed / cancelled / expired).  [B1]
 *
 * Safety rules:
 *  - Never touches paid, COD or delivered orders.
 *  - Claimed atomically (findOneAndUpdate on the pre-state) so two server
 *    instances running the expiry job cannot both cancel the same order.
 *  - Idempotent: calling it twice is a no-op the second time.
 */
export const releaseOrderReservation = async (
  orderId,
  { paymentStatus = "failed", note = "Payment was not completed", source = "payment-failure" } = {},
  existingSession = null,
) => {
  const release = async (session) => {
    const claimed = await Order.findOneAndUpdate(
      {
        _id: orderId,
        orderStatus: "pending",
        paymentStatus: "pending",
        paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] },
        stockFinalized: { $ne: true },
      },
      {
        $set: {
          orderStatus: "cancelled",
          paymentStatus: paymentStatus === "unpaid" ? "pending" : paymentStatus,
          cancellationReason: note,
          cancelledAt: new Date(),
        },
      },
      { returnDocument: "after", session }
    );

    if (!claimed) {
      // Either already handled by another worker, or an order we must not
      // touch (paid / COD / delivered / already progressed).
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new AppError("Order not found", 404);
      return { order, released: false, skipped: true };
    }

    const { released } = await releaseReservation(session, claimed, note);
    await claimed.save({ session });
    await recordStatusHistory(session, claimed, { status: "cancelled", note });

    // Mark any still-pending payment attempt as failed so the order can be
    // retried cleanly with a fresh attempt.
    await PaymentTransaction.updateMany(
      { order: claimed._id, status: "pending" },
      { $set: { status: paymentStatus === "cancelled" ? "cancelled" : "failed" } },
      { session }
    );

    return { order: claimed, released: released > 0, skipped: false, source };
  };
  return existingSession ? release(existingSession) : withTransaction(release);
};

export const myOrders = (userId) => Order.find({ user: userId })
  .populate("items.product", "specs productCode sku")
  .sort({ createdAt: -1 });

export const getOrder = async (id, user) => {
  if (user.isEmployee?.() && user.role !== "admin") return getOrderByEmployee(id, user);
  const o = await Order.findById(id);
  if (!o || (user.role !== "admin" && String(o.user) !== String(user._id))) throw new AppError("Order not found", 404);
  // Strip purchaseCost from items for non-admin/non-employee customers
  if (user.role !== "admin" && !user.isEmployee?.()) {
    o.items = o.items.map((i) => {
      const { purchaseCost, ...rest } = i;
      return rest;
    });
  }
  return o;
};

// Employee-scoped order access: admin sees all; others only assigned region orders.
export const getOrderByEmployee = async (id, user) => {
  const o = await Order.findById(id);
  if (!o) throw new AppError("Order not found", 404);
  if (user.role === "admin") return o;
  await assertWarehouseAccess(user, o.warehouse);
  return o;
};

export const assignUnassignedOrderWarehouse = async (id, warehouseId, employee, req = null) => {
  const order = await Order.findById(id).select("orderNumber company warehouse orderStatus");
  if (!order) throw new AppError("Order not found", 404);
  if (order.warehouse) throw new AppError("Order is already assigned to a warehouse", 409);
  if (!["pending", "confirmed", "processing", "picking"].includes(order.orderStatus)) {
    throw new AppError("Only active unfulfilled orders can be assigned", 409);
  }
  if (employee.role !== "admin" && (!employee.company || String(order.company || "") !== String(employee.company))) {
    throw new AppError("Order is outside your company scope", 403);
  }
  const warehouse = await Warehouse.findById(warehouseId).select("company isActive");
  if (!warehouse || !warehouse.isActive) throw new AppError("Active warehouse not found", 404);
  if (order.company && String(warehouse.company) !== String(order.company)) {
    throw new AppError("Warehouse and order must belong to the same company", 400);
  }
  await assertWarehouseAccess(employee, warehouse._id);
  const assignedOrder = await Order.findOneAndUpdate(
    { _id: order._id, warehouse: null },
    { $set: { warehouse: warehouse._id } },
    { returnDocument: "after", runValidators: true }
  );
  if (!assignedOrder) throw new AppError("Order was assigned by another user; refresh and retry", 409);
  await auditLog({
    user: employee,
    action: "order.warehouse.assign",
    entity: "Order",
    entityId: assignedOrder._id,
    changes: { orderNumber: assignedOrder.orderNumber, warehouse: warehouse._id },
    req,
  });
  return assignedOrder;
};

export const getOrderHistory = async (id, user) => {
  const order = await getOrder(id, user);
  const history = await OrderStatusHistory.find({ order: order._id })
    .sort({ occurredAt: 1 })
    .populate("actor", "name role employeeId");
  return history;
};

export const getOrderPayments = async (id, user) => {
  const order = await getOrder(id, user);
  return PaymentTransaction.find({ order: order._id })
    .select("attemptNumber method amount currency status tranId validatedAt collectedAt collectedAmount createdAt updatedAt")
    .sort({ attemptNumber: 1 });
};

// Delivery-address corrections are only allowed while the order has not been
// loaded into the delivery vehicle. "shipped" means the courier has picked the
// order up from the warehouse/showroom, i.e. the product is on the vehicle.
const DELIVERY_ADDRESS_EDITABLE_STATUSES = new Set([
  "pending",
  "confirmed",
  "processing",
  "picking",
  "packed",
  "ready-for-dispatch",
]);

const isDeliveryAddressLocked = (orderStatus) => !DELIVERY_ADDRESS_EDITABLE_STATUSES.has(orderStatus);

const DELIVERY_ADDRESS_FIELDS = [
  "name", "email", "phone", "address", "division", "district", "city", "area", "addressType",
];

const pickDeliveryAddress = (address) => {
  const patch = {};
  if (!address || typeof address !== "object") return patch;
  for (const field of DELIVERY_ADDRESS_FIELDS) {
    if (address[field] !== undefined) patch[field] = address[field];
  }
  return patch;
};

/**
 * Correct the delivery address of a single order during follow-up.
 * Never touches the customer's permanent/profile address (User.addresses).
 * Rejected with 409 once the product has been loaded into the delivery vehicle.
 */
export const updateOrderDeliveryAddress = async (id, { address, note } = {}, actor, req = null) => {
  const order = await Order.findById(id);
  if (!order) throw new AppError("Order not found", 404);
  if (actor.role !== "admin") await assertWarehouseAccess(actor, order.warehouse);

  if (isDeliveryAddressLocked(order.orderStatus)) {
    throw new AppError(
      "Delivery address cannot be changed because the product has already been loaded into the delivery vehicle.",
      409
    );
  }

  const previousAddress = JSON.parse(JSON.stringify(order.shippingAddress || {}));
  order.shippingAddress = { ...(order.shippingAddress || {}), ...pickDeliveryAddress(address) };
  order.deliveryAddressChanges = order.deliveryAddressChanges || [];
  order.deliveryAddressChanges.push({
    oldAddress: previousAddress,
    newAddress: JSON.parse(JSON.stringify(order.shippingAddress)),
    changedBy: actor._id,
    changedByName: actor.name,
    changedAt: new Date(),
    note: note || undefined,
  });
  await order.save();

  await auditLog({
    user: actor,
    action: "order.delivery-address.correct",
    entity: "Order",
    entityId: order._id,
    changes: {
      orderNumber: order.orderNumber,
      oldAddress: previousAddress,
      newAddress: order.shippingAddress,
      note,
    },
    req,
  });
  return order;
};

/**
 * Mark an order's follow-up as completed exactly once.
 */
export const completeFollowUpForOrder = async (orderId, actor, req = null) => {
  const completedAt = new Date();
  let order = await Order.findOneAndUpdate(
    { _id: orderId, followUpStatus: { $ne: "completed" } },
    {
      $set: {
        followUpStatus: "completed",
        followUpCompletedAt: completedAt,
        followUpCompletedBy: actor._id,
        followUpCompletedByName: actor.name,
      },
    },
    { returnDocument: "after", runValidators: true }
  );
  if (!order) {
    order = await Order.findById(orderId);
    if (!order) throw new AppError("Order not found", 404);
    throw new AppError("Follow-up has already been completed for this order", 409);
  }

  await auditLog({
    user: actor,
    action: "order.follow-up.complete",
    entity: "Order",
    entityId: order._id,
    changes: { orderNumber: order.orderNumber, followUpStatus: "completed" },
    req,
  });
  return order;
};

const FOLLOW_UP_EXCLUDED_STATUSES = ["cancelled", "returned", "refunded"];

export const listFollowUpPending = async (q = {}, user = null) => {
  if (!user || !user.isEmployee?.()) throw new AppError("Employee access only", 403);
  const warehouseFilter = user.role === "admin" ? {} : (await employeeWarehouseFilter(user));
  const status = String(q.status || "pending");
  const followUpFilter = status === "completed" ? { followUpStatus: "completed" } : { followUpStatus: { $ne: "completed" } };
  const filter = {
    ...warehouseFilter,
    ...followUpFilter,
    orderStatus: { $nin: FOLLOW_UP_EXCLUDED_STATUSES },
  };
  if (q.search) filter.orderNumber = { $regex: String(q.search), $options: "i" };
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 50, 100);
  const [items, total] = await Promise.all([
    Order.find(filter)
      .populate("user", "name email phone")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Cancels an order.  [B5]
 *  - Only non-fulfilled orders can be cancelled; a second cancel is refused
 *    (no duplicate cancellation, no duplicate refund request).
 *  - Reserved stock is released idempotently.
 *  - A *paid* order creates exactly one Refund request (status requested) and
 *    the order paymentStatus becomes "refund-pending". Money is never moved
 *    here: the refund workflow does that.
 */
export const cancelOrder = async (id, user, employee, cancellation = {}) => {
  const isAdmin = user.role === "admin";
  const isEmployee = user.isEmployee?.() === true;

  const result = await withTransaction(async (session) => {
    const order = await Order.findById(id).session(session);
    if (!order || (!isAdmin && !isEmployee && String(order.user) !== String(user._id))) {
      throw new AppError("Order not found", 404);
    }
    if (isEmployee && !isAdmin) await assertWarehouseAccess(user, order.warehouse, session);

    const allowed = isAdmin || isEmployee
      ? ["pending", "confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "out-for-delivery", "failed-delivery"]
      : ["pending", "confirmed"];
    if (order.orderStatus === "cancelled") throw new AppError("Order is already cancelled", 409);
    if (!allowed.includes(order.orderStatus)) throw new AppError(`Cannot cancel an order that is ${order.orderStatus}`, 400);
    if (!isAdmin && isEmployee === false) {
      if (order.paymentStatus === "paid" || (order.paymentMethod !== "COD" && order.paymentStatus !== "pending" && order.paymentStatus !== "failed")) {
        throw new AppError("Paid orders cannot be cancelled directly. Contact support for a refund.", 409);
      }
      if (order.paymentMethod === "COD") {
        const placedAt = order.createdAt ? new Date(order.createdAt).getTime() : Date.now();
        if (Date.now() - placedAt > 60 * 60 * 1000) {
          throw new AppError("The 1-hour COD self-cancellation period has expired", 409);
        }
      }
      const reason = String(cancellation.reason || "").trim();
      const allowedReasons = [
        "mind-change",
        "want-different-product",
        "wrong-address",
        "wrong-product",
        "duplicate-order",
        "delivery-too-long",
        "no-longer-needed",
        "other",
      ];
      if (!allowedReasons.includes(reason)) {
        throw new AppError("A valid cancellation reason is required", 400);
      }
    }
    if (order.paymentMethod === "CREDIT" && Number(order.paidAmount) > 0 && order.paymentStatus !== "paid") {
      throw new AppError("A partially settled credit order cannot be cancelled; settle the invoice or process a refund first", 409);
    }

    const actorLabel = isAdmin ? "admin" : isEmployee ? user.role : "customer";
    const wasPaid =
      order.paymentStatus === "paid" ||
      (order.paymentMethod === "COD" && order.codPaymentCollected === true);

    // 1. Release reserved stock (only reservations still "reserved").
    await releaseReservation(session, order, `Order cancelled by ${actorLabel}`);

    // 2. Refund request for money already received.
    let refund = null;
    if (wasPaid) {
      refund = await refundService.createRefundRequest({
        orderId: order._id,
        amount: refundService.amountPaidForOrder(order),
        reason: `Order cancelled by ${actorLabel}`,
        customer: {
          _id: order.user,
          name: order.shippingAddress?.name || "",
          email: order.shippingAddress?.email || "",
        },
        method: ["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod) ? "original_payment" : "cash",
        currency: "BDT",
        actor: employee,
      });
      order.paymentStatus = "refund-pending";
    } else if (order.paymentStatus === "pending" || order.paymentStatus === "failed") {
      order.paymentStatus = "failed";
    }
    if (order.paymentMethod === "CREDIT" && order.paymentStatus !== "paid") {
      const exposureRelease = Math.max(0, roundMoney(order.total - (Number(order.paidAmount) || 0)));
      if (exposureRelease > 0) {
        const updatedCustomer = await User.updateOne(
          { _id: order.user, creditExposure: { $gte: exposureRelease } },
          { $inc: { creditExposure: -exposureRelease } },
          { session },
        );
        if (updatedCustomer.modifiedCount !== 1) {
          throw new AppError("Customer credit exposure is inconsistent; reconciliation is required", 409);
        }
      }
    }

    order.orderStatus = "cancelled";
    order.cancelledAt = new Date();
    const reason = String(cancellation.reason || "").trim();
    const detail = String(cancellation.detail || "").trim();
    order.cancellationReason = reason
      ? `${reason}${detail ? `: ${detail}` : ""} — Cancelled by ${actorLabel}`
      : `Cancelled by ${actorLabel}`;
    await order.save({ session });
    await recordStatusHistory(session, order, {
      status: "cancelled",
      note: `Cancelled by ${actorLabel}`,
      employee,
    });
    return { order, refund };
  });

  await auditLog({
    user: employee || user,
    action: "order.cancel",
    entity: "Order",
    entityId: result.order._id,
    changes: {
      orderNumber: result.order.orderNumber,
      status: "cancelled",
      paymentStatus: result.order.paymentStatus,
      refund: result.refund?._id,
    },
  });
  return { order: result.order, refund: result.refund };
};

// ---------- admin / employee ----------

// Fulfilment lifecycle + allowed transitions. [B8]
//
//   pending -> confirmed -> processing -> picking -> packed -> ready-for-dispatch
//           -> shipped -> out-for-delivery -> delivered
//
// Side paths: out-for-delivery -> failed-delivery -> (out-for-delivery retry)
//                                                   -> cancelled (return to stock)
//             failed-delivery -> delivered (retry succeeded)
// Every order-status transition is appended to OrderStatusHistory.
const ORDER_TRANSITIONS = {
  pending: ["confirmed", "processing"],
  confirmed: ["processing", "picking"],
  processing: ["picking", "packed"],
  picking: ["packed"],
  packed: ["ready-for-dispatch", "shipped"],
  "ready-for-dispatch": ["shipped", "out-for-delivery"],
  shipped: ["out-for-delivery", "failed-delivery", "delivered"],
  "out-for-delivery": ["delivered", "failed-delivery"],
  "failed-delivery": ["out-for-delivery", "delivered", "cancelled"],
};
const TERMINAL = new Set(["cancelled", "returned", "refunded", "delivered"]);
const ALLOWED_STATUSES = [...Object.keys(ORDER_TRANSITIONS), ...TERMINAL];

export const listAll = async (q = {}, user = null, includeFinancialSummary = false) => {
  const filter = {};
  let warehouseFilter = {};
  if (q.status) filter.orderStatus = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.paymentMethod) filter.paymentMethod = q.paymentMethod;
  if (q.search) filter.orderNumber = { $regex: q.search, $options: "i" };
  if (q.user) filter.user = q.user;
  if (q.from || q.to) {
    filter.createdAt = {
      ...(q.from ? { $gte: toStartOfDay(q.from) } : {}),
      ...(q.to ? { $lte: toEndOfDay(q.to) } : {}),
    };
  }
  // regional scoping for non-admin employees
  if (user && user.isEmployee() && normalizeRole(user.role) !== "admin") {
    warehouseFilter = await employeeWarehouseFilter(user);
    const assignedWarehouseIds = warehouseFilter.warehouse?.$in;
    if (q.warehouse && assignedWarehouseIds) {
      if (!assignedWarehouseIds.some((id) => String(id) === String(q.warehouse))) {
        throw new AppError("Not authorized for this warehouse", 403);
      }
      warehouseFilter.warehouse = { $in: [q.warehouse] };
    }
  } else if (q.warehouse) {
    warehouseFilter = { warehouse: q.warehouse };
  }
  Object.assign(filter, warehouseFilter);
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [orders, total, summary] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("user", "name email phone"),
    Order.countDocuments(filter),
    includeFinancialSummary
      ? getFinancialMetrics({
        warehouseFilter,
        from: q.from || dhakaPeriodStart(q.range || "monthly"),
        to: q.to || new Date(),
      })
      : Promise.resolve(null),
  ]);
  return {
    orders,
    total,
    page,
    pages: Math.ceil(total / limit),
    ...(summary ? { summary } : {}),
  };
};

export const updateStatus = async (id, { status, note }, employee) => {
  if (status === "cancelled") {
    const r = await cancelOrder(id, employee, employee);
    return r.order;
  }
  if (status !== "returned" && status !== "refunded" && !ALLOWED_STATUSES.includes(status)) {
    throw new AppError(
      `Status must be one of: ${Object.keys(ORDER_TRANSITIONS).join(", ")}, cancelled/returned/refunded`,
      400
    );
  }

  const o = await withTransaction(async (session) => {
    const order = await Order.findById(id).session(session);
    if (!order) throw new AppError("Order not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, order.warehouse, session);
    if (TERMINAL.has(order.orderStatus) && order.orderStatus !== "failed-delivery") {
      throw new AppError(`Order already ${order.orderStatus}`, 400);
    }
    const allowedNext = ORDER_TRANSITIONS[order.orderStatus] || [];
    if (!allowedNext.includes(status)) {
      throw new AppError(
        `Cannot move order from ${order.orderStatus} to ${status}. Allowed: ${allowedNext.join(", ") || "none"}`,
        400
      );
    }

    const previousStatus = order.orderStatus;
    order.orderStatus = status;
    if (status === "delivered") {
      const deliveredAt = new Date();
      order.deliveredAt = deliveredAt;
      // Return window is configurable in SystemSettings (default 7 days) [B3]
      const window = await pricingService.getReturnWindowDays(session);
      order.returnWindowDays = window;
      order.returnDeadline = new Date(deliveredAt.getTime() + window * 24 * 60 * 60 * 1000);
    }
    if (status === "shipped") order.shippedAt = new Date();
    if (status === "picking") order.pickedAt = new Date();
    if (status === "failed-delivery") {
      order.failedDeliveryAt = new Date();
      order.failedDeliveryCount = (order.failedDeliveryCount || 0) + 1;
      if (note) order.lastFailedDeliveryReason = note;
    }
    if (status === "delivered") {
      await finalizeStock(session, order);
      // Revenue is recognised on delivery ONLY for paid (non-COD) orders.
      // COD money is recognised when the courier settlement is verified (B6).
      if (order.paymentStatus === "paid") {
        await FinancialTransaction.updateOne(
          { idempotencyKey: `sale:${order._id}` },
          {
            $setOnInsert: {
              type: "sale",
              amount: toNumberOrZero(order.total),
              currency: "BDT",
              sourceType: "order_delivery",
              sourceId: order._id,
              order: order._id,
              warehouse: order.warehouse,
              occurredAt: new Date(),
              description: `Delivered order ${order.orderNumber}`,
            },
          },
          { upsert: true, session }
        );
      }
    }

    await order.save({ session });
    if (status === "delivered") {
      await postDeliveredOrderJournal({ order, actor: employee, session });
    }
    await recordStatusHistory(session, order, { status, note, employee });
    return { order, previousStatus };
  });

  const { order, previousStatus } = o;
  if (status === "delivered") await warrantyService.createForOrder(order);
  await auditLog({
    user: employee,
    action: "order.status.change",
    entity: "Order",
    entityId: order._id,
    changes: { orderNumber: order.orderNumber, from: previousStatus, to: status },
  });
  return order;
};

export const returnFailedOrderToOrigin = async (id, reason, employee) => {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) throw new AppError("A return-to-origin reason is required", 400);
  const order = await withTransaction(async (session) => {
    const current = await Order.findById(id).session(session);
    if (!current) throw new AppError("Order not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, current.warehouse, session);
    if (current.orderStatus !== "failed-delivery") {
      throw new AppError("Only a failed-delivery order can be returned to origin", 409);
    }
    current.orderStatus = "returned";
    current.lastFailedDeliveryReason = cleanReason;
    await releaseReservation(session, current, `Return to origin: ${cleanReason}`);
    await current.save({ session });
    await recordStatusHistory(session, current, {
      status: "returned",
      note: cleanReason,
      employee,
    });
    return current;
  });
  await auditLog({
    user: employee,
    action: "order.failed_delivery.return_to_origin",
    entity: "Order",
    entityId: order._id,
    changes: { orderNumber: order.orderNumber, reason: cleanReason },
  });
  return order;
};

/**
 * Legacy manual "collect COD" endpoint.  [B6]
 *
 * Delivered NEVER means money received. Cash is only recognised when the
 * courier settlement for the shipment is verified through the COD settlement
 * workflow (CodSettlement + POST /cod-settlements/:id/verify). This endpoint
 * is kept for compatibility but always refuses, with an explanatory message,
 * so no bookkeeping record can be written out-of-band.
 */
export const collectCodPayment = async (id) => {
  const order = await Order.findById(id).select("paymentMethod orderNumber").lean();
  if (!order) throw new AppError("Order not found", 404);
  throw new AppError(
    `COD cash for ${order.orderNumber} can only be recognised through a verified courier settlement. ` +
      "Record it on the COD Settlements page (expected vs settled amount).",
    409
  );
};

/**
 * Records a manual COD collection (legacy). Kept private: the public entry
 * point is the verified settlement workflow.
 */
const collectCodPaymentInternal = async (id, employee, amount) => {
  const o = await withTransaction(async (session) => {
    const order = await Order.findById(id).session(session);
    if (!order) throw new AppError("Order not found", 404);
    if (employee.role !== "admin") await assertWarehouseAccess(employee, order.warehouse, session);
    if (order.paymentMethod !== "COD") throw new AppError("Not a COD order", 400);
    if (order.orderStatus !== "delivered") throw new AppError("COD payment can only be collected after delivery", 400);
    if (order.codPaymentCollected || order.paymentStatus === "paid") throw new AppError("COD payment already collected", 409);

    const collectedAmount = Number(amount);
    if (!Number.isFinite(collectedAmount) || collectedAmount !== order.total) {
      throw new AppError(`Collected amount must equal the order total of BDT ${order.total}`, 400);
    }
    const payment = await PaymentTransaction.findOneAndUpdate(
      { order: order._id, method: "COD", status: "pending" },
      {
        $set: {
          status: "paid",
          collectedBy: employee._id,
          collectedAt: new Date(),
          collectedAmount,
        },
      },
      { returnDocument: "after", session }
    );
    if (!payment) throw new AppError("COD payment attempt is missing or already collected", 409);

    order.codPaymentCollected = true;
    order.codPaymentCollectedAt = payment.collectedAt;
    order.codPaymentCollectedBy = employee._id;
    order.codPaymentCollectedAmount = collectedAmount;
    order.paymentStatus = "paid";
    await order.save({ session });
    await FinancialTransaction.create([{
      type: "payment_collection",
      amount: collectedAmount,
      sourceType: "cod_payment",
      sourceId: payment._id,
      order: order._id,
      payment: payment._id,
      warehouse: order.warehouse,
      idempotencyKey: `cod-collection:${order._id}`,
      description: `COD collection for ${order.orderNumber}`,
    }], { session });
    return order;
  });
  await auditLog({
    user: employee,
    action: "order.cod.collect",
    entity: "Order",
    entityId: o._id,
    changes: { orderNumber: o.orderNumber, amount: o.codPaymentCollectedAmount },
  });
  return o;
};

// ---------- invoice (printable JSON) ----------

export const getInvoice = async (id, user) => {
  const o = await getOrder(id, user);
  const u = await User.findById(o.user).select("name email phone");
  const statusHistory = await OrderStatusHistory.find({ order: o._id })
    .sort({ occurredAt: 1 })
    .lean();
  const Company = (await import("../model/Company.js")).default;
  const companySetting = await SystemSetting.findOne({ key: "company" }).lean();
  const companyData = companySetting ? JSON.parse(companySetting.value || "{}") : {};
  const defaultCompany = {
    name: "ECOM",
    address: "Dhaka, Bangladesh",
    phone: "+8801XXXXXXXXX",
    email: "support@example.com",
  };
  const company = { ...defaultCompany, ...companyData };

  return {
    invoiceNo: "INV-" + o.orderNumber.replace("RYN-", ""),
    orderNumber: o.orderNumber,
    issuedAt: o.createdAt,
    company,
    customer: {
      name: o.shippingAddress.name || u.name,
      email: o.shippingAddress.email || u.email,
      phone: o.shippingAddress.phone || u.phone,
    },
    shippingAddress: o.shippingAddress,
    transactionId: o.tranId,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    orderStatus: o.orderStatus,
    codPaymentCollected: o.codPaymentCollected,
    items: o.items.map((i) => ({
      name: i.name, model: i.model, sku: i.sku, specs: i.specs, image: i.image,
      qty: i.qty, unitPrice: i.price, lineTotal: i.price * i.qty, warrantyMonths: i.warrantyMonths,
    })),
    subtotal: o.subtotal, discount: o.discount, couponCode: o.couponCode, shippingFee: o.shippingFee, total: o.total,
    payment: { method: o.paymentMethod, status: o.paymentStatus, emi: o.emi, codCollected: o.codPaymentCollected },
    statusHistory,
  };
};
