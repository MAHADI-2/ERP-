import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { createServer } from "node:http";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";

test.after(async () => {
  if (isRedisAvailable && redis) {
    await redis.quit();
  }
  if (queue) {
    await queue.close();
  }
});
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import ProductVariant from "../src/model/ProductVariant.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Order from "../src/model/Order.js";
import Inventory from "../src/model/Inventory.js";
import InventoryReservation from "../src/model/InventoryReservation.js";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";
import PaymentTransaction from "../src/model/PaymentTransaction.js";
import CustomerGroup from "../src/model/CustomerGroup.js";
import WholesalePricing from "../src/model/WholesalePricing.js";
import FinancialTransaction from "../src/model/FinancialTransaction.js";
import JournalEntry from "../src/model/JournalEntry.js";
import TaxConfiguration from "../src/model/TaxConfiguration.js";
import Coupon from "../src/model/Coupon.js";
import SystemSetting from "../src/model/SystemSetting.js";
import * as cartService from "../src/CartService&controller/cartService.js";
import * as customerService from "../src/CustomerService&controller/customerService.js";
import * as orderService from "../src/OrderService&controller/orderService.js";
import * as productService from "../src/ProductService&controller/productService.js";
import * as couponService from "../src/CouponService&controller/couponService.js";
import * as wholesalePricingService from "../src/WholesalePricingService&controller/wholesalePricingService.js";
import { withTransaction } from "../src/utils/transaction.js";
import { ensureDefaultSettings } from "../src/utils/systemSettings.js";

let mongod;
let server;
let company;
let branchA;
let division;
let district;
let warehouse;
let brand;
let category;
let product;
let variant;
let customer;
let coupon;

const PASSWORD = "StrongPass123!";

const baseUser = (overrides) => ({
  name: "Test User",
  email: `user${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  isVerified: true,
  status: "active",
  isBlocked: false,
  ...overrides,
});

const createUser = async (overrides) => User.create(baseUser(overrides));

const shippingAddress = {
  name: "Customer One",
  email: "customer@example.com",
  phone: "+8801700000000",
  address: "House 1, Road 1",
  division: "Dhaka",
  district: "Dhaka",
  city: "Dhaka",
  area: "Gulshan",
  addressType: "Home",
};

test.before(async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));

  company = await Company.create({ name: "Test Co", code: "TC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(), address: { city: "Dhaka", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() }, isActive: true });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  warehouse = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A", division: division._id, district: district._id, address: "Dhaka address", isActive: true });
  product = await Product.create({ name: "Test Product", slug: `test-product-${Date.now()}`, sku: `SKU-${Date.now()}`, brand: brand._id, category: category._id, company: company._id, price: 1000, purchaseCost: 600, stock: 100, isActive: true, warrantyMonths: 12 });
  variant = await ProductVariant.create({ name: "128GB", sku: `VAR-${Date.now()}`, price: 1200, purchaseCost: 700, stock: 20, product: product._id, isActive: true });
  customer = await createUser({ role: "user", company: company._id, branch: branchA._id, name: "Customer One" });
  coupon = await Coupon.create({ code: "SAVE10", type: "percent", value: 10, minOrder: 500, maxDiscount: 0, usageLimit: 0, oncePerUser: true, isActive: true });

  await ensureDefaultSettings(company._id);
});

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("P6-T1: cart persists items and supports variant selector", async () => {
  await cartService.addItem({ userId: customer._id.toString() }, { product: product._id, qty: 2 });
  await cartService.addItem({ userId: customer._id.toString() }, { product: product._id, productVariant: variant._id, qty: 1 });
  const cart = await cartService.getCart(customer._id);
  assert.strictEqual(cart.itemCount, 3);
  assert.strictEqual(cart.items.length, 2);
  const cartByStringId = await cartService.getCart(customer._id.toString());
  assert.strictEqual(cartByStringId.itemCount, cart.itemCount);
  const baseItem = cart.items.find((i) => String(i.productVariant) === "null");
  const variantItem = cart.items.find((i) => String(i.productVariant) === String(variant._id));
  assert.ok(baseItem, "base product line present");
  assert.strictEqual(baseItem.qty, 2);
  assert.ok(variantItem, "variant line present");
  assert.strictEqual(variantItem.qty, 1);
  assert.strictEqual(variantItem.name, `Test Product - ${variant.name}`);
  assert.strictEqual(String(variantItem.productVariant), String(variant._id));
  assert.strictEqual(variantItem.stock, 20);
  assert.strictEqual(variantItem.model, product.sku);
  assert.strictEqual(baseItem.stock, 100);
  assert.strictEqual(baseItem.outOfStock, false);
  assert.strictEqual(baseItem.model, product.sku);
  assert.strictEqual(cart.subtotal, 1000 * 3);
});

test("P6-T2: coupon is validated server-side", async () => {
  const ok = await couponService.evaluate("SAVE10", 1000, customer._id);
  assert.strictEqual(ok.coupon.code, "SAVE10");
  assert.strictEqual(ok.discount, 100);

  await assert.rejects(couponService.evaluate("DOESNOTEXIST", 1000, customer._id), /Invalid coupon code/);

  const expired = await Coupon.create({ code: "EXPIRED", type: "percent", value: 10, isActive: true, expiresAt: new Date(Date.now() - 86400000) });
  await assert.rejects(couponService.evaluate(expired.code, 1000, customer._id), /Coupon expired/);

  const minOrder = await Coupon.create({ code: "BIG", type: "percent", value: 20, minOrder: 2000, isActive: true });
  await assert.rejects(couponService.evaluate(minOrder.code, 1000, customer._id), /Minimum order/);

  const singleUse = await Coupon.create({ code: "ONCE", type: "fixed", value: 50, oncePerUser: true, isActive: true, usedBy: [customer._id] });
  await assert.rejects(couponService.evaluate(singleUse.code, 1000, customer._id), /already used this coupon/);
});

test("P6-T3: reserve-on-order reserves stock at order creation", async () => {
  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "COD", items: [{ product: product._id, qty: 5 }] });

  assert.strictEqual(order.stockReserved, true);
  assert.strictEqual(order.orderStatus, "pending");
  const inv = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(inv.reservedStock, 5);
  assert.strictEqual(inv.physicalStock - inv.reservedStock - inv.inTransitStock, 95);
  const reservation = await InventoryReservation.findOne({ order: order._id, status: "reserved" });
  assert.ok(reservation, "inventory reservation created");
  assert.strictEqual(reservation.quantity, 5);
  const payment = await PaymentTransaction.findOne({ order: order._id });
  assert.ok(payment.idempotencyKey, "payment attempt has an idempotency key");
  assert.deepEqual(
    (await OrderStatusHistory.find({ order: order._id }).select("status").lean()).map((entry) => entry.status),
    ["pending"],
  );
  assert.equal(Object.hasOwn(order.toObject(), "statusHistory"), false);

  const item = order.items[0];
  assert.strictEqual(item.qty, 5);
  assert.strictEqual(item.price, 1000);
  assert.strictEqual(item.purchaseCost, 600);
  assert.strictEqual(item.taxRate, 0.5);
  assert.strictEqual(item.taxAmount, 25);
  assert.strictEqual(order.total, order.subtotal + order.shippingFee + item.taxAmount);
  assert.strictEqual(order.currency, "BDT");
  assert.strictEqual(order.exchangeRate, 1);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
});

test("P6-T3B: order reservation invalidates product caches and cancel restores available stock", async () => {
  const cacheKeys = [
    "cache:/api/v1/products",
    "cache:/api/v1/products/collections",
    `cache:/api/v1/products/${product.slug}`,
  ];
  for (const key of cacheKeys) await redis.setex(key, 300, JSON.stringify({ stale: true }));

  const originalStock = (await Product.findById(product._id).lean()).stock;
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, qty: 4 }],
  });
  assert.equal((await Product.findById(product._id).lean()).stock, originalStock - 4);
  for (const key of cacheKeys) assert.equal(await redis.get(key), null);

  const listed = await productService.getProducts({ search: product.sku });
  assert.equal(listed.products[0].stock, originalStock - 4);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  assert.equal((await Product.findById(product._id).lean()).stock, originalStock);
  const restored = await productService.getProducts({ search: product.sku });
  assert.equal(restored.products[0].stock, originalStock);
});

test("P6-T3A: variant reservations retain the variant and use variant stock", async () => {
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, productVariant: variant._id, qty: 2 }],
  });
  const reservation = await InventoryReservation.findOne({ order: order._id });
  const inventory = await Inventory.findOne({
    product: product._id,
    productVariant: variant._id,
    warehouse: warehouse._id,
  });
  assert.equal(String(reservation.productVariant), String(variant._id));
  assert.equal(reservation.quantity, 2);
  assert.equal(inventory.physicalStock, 20);
  assert.equal(inventory.reservedStock, 2);
  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
});

test("P6-T3B: checkout snapshots group wholesale pricing", async () => {
  const group = await CustomerGroup.create({
    company: company._id,
    name: "Wholesale",
    code: `WHOLESALE-${Date.now()}`,
    tier: "wholesale",
    isWholesale: true,
  });
  await User.updateOne({ _id: customer._id }, { $set: { customerGroup: group._id } });
  const pricing = await WholesalePricing.create({
    company: company._id,
    customerGroup: group._id,
    product: product._id,
    price: 825,
    currency: "BDT",
    minimumOrderQuantity: 2,
    isActive: true,
  });

  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, qty: 2 }],
  });
  assert.equal(order.items[0].price, 825);
  assert.equal(String(order.items[0].wholesalePricing), String(pricing._id));
  assert.equal(order.items[0].priceSource, "customer-group-price");

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  await User.updateOne({ _id: customer._id }, { $unset: { customerGroup: "" } });
  await WholesalePricing.deleteOne({ _id: pricing._id });
  await CustomerGroup.deleteOne({ _id: group._id });
});

test("P6-T3E: product-category VAT overrides general checkout VAT", async () => {
  const tax = await TaxConfiguration.create({
    company: company._id,
    name: "Test category VAT",
    code: `VAT-CAT-${Date.now()}`,
    type: "percent",
    taxNature: "VAT",
    value: 15,
    vatRate: 15,
    vatRegistrationNumber: "BD-VAT-TEST",
    mushakCode: "MUSH-6.3",
    appliesTo: "product-category",
    targetId: category._id,
    effectiveFrom: new Date(Date.now() - 60_000),
    isActive: true,
  });
  const aitTax = await TaxConfiguration.create({
    company: company._id,
    name: "Test category AIT",
    code: `AIT-CAT-${Date.now()}`,
    type: "percent",
    taxNature: "AIT",
    value: 3,
    aitRate: 3,
    aitWithholdingType: "source",
    collectAitAtCheckout: true,
    appliesTo: "product-category",
    targetId: category._id,
    effectiveFrom: new Date(Date.now() - 60_000),
    isActive: true,
  });
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, qty: 1 }],
  });
  assert.equal(order.items[0].taxRate, 15);
  assert.equal(order.items[0].taxCode, tax.code);
  assert.equal(order.items[0].taxNature, "VAT");
  assert.equal(order.items[0].vatRegistrationNumber, "BD-VAT-TEST");
  assert.equal(order.items[0].mushakCode, "MUSH-6.3");
  assert.equal(order.items[0].aitTaxCode, aitTax.code);
  assert.equal(order.items[0].aitTaxRate, 3);
  assert.equal(order.items[0].aitTaxAmount, 30);
  assert.equal(order.items[0].aitWithholdingType, "source");
  assert.equal(order.taxBreakdown.vatAmount, 150);
  assert.equal(order.taxBreakdown.aitAmount, 30);
  assert.equal(order.taxBreakdown.aitCollectedAmount, 30);
  assert.equal(order.total, order.subtotal + order.shippingFee + 150 + 30);
  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  await TaxConfiguration.deleteMany({ _id: { $in: [tax._id, aitTax._id] } });
});

test("P6-T3C: wholesale credit limit blocks checkout and releases exposure on cancel", async () => {
  const group = await CustomerGroup.create({
    company: company._id,
    name: "Credit Wholesale",
    code: `CREDIT-${Date.now()}`,
    tier: "wholesale",
  });
  await User.updateOne(
    { _id: customer._id },
    { $set: { customerGroup: group._id, creditEnabled: true, creditLimit: 1, creditExposure: 0 } },
  );
  await assert.rejects(
    orderService.createOrder(customer._id, {
      shippingAddress,
      paymentMethod: "CREDIT",
      items: [{ product: product._id, qty: 1 }],
    }),
    /credit limit/i,
  );

  await User.updateOne({ _id: customer._id }, { $set: { creditLimit: 5000 } });
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "CREDIT",
    items: [{ product: product._id, qty: 1 }],
  });
  assert.equal(order.paymentMethod, "CREDIT");
  assert.equal(order.stockReserved, true);
  assert.equal(await PaymentTransaction.countDocuments({ order: order._id }), 0);
  assert.equal((await User.findById(customer._id)).creditExposure, order.total);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  assert.equal((await User.findById(customer._id)).creditExposure, 0);
  await User.updateOne(
    { _id: customer._id },
    { $set: { creditEnabled: false, creditLimit: 0 }, $unset: { customerGroup: "" } },
  );
  await CustomerGroup.deleteOne({ _id: group._id });
});

test("P6-T3D: settled wholesale credit releases exposure idempotently", async () => {
  const group = await CustomerGroup.create({
    company: company._id,
    name: "Settlement Wholesale",
    code: `SETTLE-${Date.now()}`,
    tier: "wholesale",
  });
  await User.updateOne(
    { _id: customer._id },
    { $set: { customerGroup: group._id, creditEnabled: true, creditLimit: 5000, creditExposure: 0 } },
  );
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "CREDIT",
    items: [{ product: product._id, qty: 1 }],
  });
  const admin = await createUser({
    role: "admin",
    company: company._id,
    branch: branchA._id,
    name: "Credit Settlement Admin",
  });
  for (const status of ["confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "delivered"]) {
    await orderService.updateStatus(order._id, { status }, admin);
  }
  const idempotencyKey = `credit-payment-${order._id}`;
  await wholesalePricingService.recordCustomerCreditPayment(order._id, {
    amount: order.total,
    idempotencyKey,
    method: "bank-transfer",
  }, admin);
  await wholesalePricingService.recordCustomerCreditPayment(order._id, {
    amount: order.total,
    idempotencyKey,
    method: "bank-transfer",
  }, admin);

  const [paidOrder, updatedCustomer] = await Promise.all([
    Order.findById(order._id),
    User.findById(customer._id),
  ]);
  assert.equal(paidOrder.paymentStatus, "paid");
  assert.equal(paidOrder.paidAmount, order.total);
  assert.equal(updatedCustomer.creditExposure, 0);
  assert.equal(await FinancialTransaction.countDocuments({ idempotencyKey }), 1);
  await User.updateOne(
    { _id: customer._id },
    { $set: { creditEnabled: false, creditLimit: 0 }, $unset: { customerGroup: "" } },
  );
  await CustomerGroup.deleteOne({ _id: group._id });
});

test("P6-T4: cancel order releases reserved stock accurately", async () => {
  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "COD", items: [{ product: product._id, qty: 3 }] });
  assert.strictEqual(order.stockReserved, true);

  const result = await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  assert.strictEqual(result.order.orderStatus, "cancelled");
  assert.strictEqual(result.order.stockReserved, false);

  const inv = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(inv.reservedStock, 0);
  const reservation = await InventoryReservation.findOne({ order: order._id });
  assert.strictEqual(reservation.status, "released");
});

test("P6-T5: order snapshot is immutable after creation", async () => {
  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "COD", items: [{ product: product._id, qty: 1 }] });
  const snappedPrice = order.items[0].price;
  const snappedCost = order.items[0].purchaseCost;
  const snappedTotal = order.total;
  const originalPrice = product.price;

  await Product.updateOne({ _id: product._id }, { $set: { price: 9999, purchaseCost: 1 } });

  const persisted = await Order.findById(order._id);
  assert.strictEqual(persisted.items[0].price, snappedPrice, "snapshot price must not change");
  assert.strictEqual(persisted.items[0].purchaseCost, snappedCost, "snapshot cost must not change");
  assert.strictEqual(persisted.total, snappedTotal, "order total must not change");

  await Product.updateOne({ _id: product._id }, { $set: { price: originalPrice, purchaseCost: 600 } });
  await orderService.cancelOrder(persisted._id, customer, null, { reason: "other" });
});

test("P6-T6: multi-currency order stores both amounts + exchange rate", async () => {
  const rate = 0.0085;
  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "COD", currency: "USD", exchangeRate: rate, items: [{ product: product._id, qty: 2 }] });

  assert.strictEqual(order.currency, "USD");
  assert.strictEqual(order.exchangeRate, rate);
  assert.strictEqual(order.items[0].currency, "USD");
  assert.strictEqual(order.items[0].exchangeRate, rate);
  assert.strictEqual(order.items[0].originalPrice, 1000);
  assert.strictEqual(order.items[0].displayPrice, 1000 * rate);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
});

test("P6-T7: guest checkout preserves customer data", async () => {
  const order = await orderService.createOrder(null, { shippingAddress, paymentMethod: "COD", items: [{ product: product._id, qty: 1 }] });

  assert.ok(!order.user, "guest order has no user");
  const persisted = await Order.findById(order._id);
  assert.ok(!persisted.user, "persisted guest order has no user");
  assert.strictEqual(persisted.shippingAddress.name, "Customer One");
  assert.strictEqual(persisted.shippingAddress.email, "customer@example.com");
  assert.strictEqual(persisted.shippingAddress.phone, "+8801700000000");
  assert.strictEqual(persisted.shippingAddress.address, "House 1, Road 1");
  assert.strictEqual(persisted.shippingAddress.city, "Dhaka");
  assert.strictEqual(persisted.shippingAddress.division, "Dhaka");
  assert.strictEqual(persisted.shippingAddress.district, "Dhaka");
  assert.ok(persisted.orderNumber, "guest order has an order number");

  await orderService.cancelOrder(persisted._id, { role: "user", _id: undefined }, null, { reason: "other" });
});

test("P6-T8: reservation is created at order time regardless of stock policy", async () => {
  await SystemSetting.findOneAndUpdate({ company: company._id, key: "stock.policy" }, { value: "on_payment" });

  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "SSLCOMMERZ", items: [{ product: product._id, qty: 4 }] });
  assert.strictEqual(order.orderStatus, "pending");
  assert.strictEqual(order.paymentStatus, "pending");
  assert.strictEqual(order.stockReserved, true, "order creation always reserves stock");

  const invBefore = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(invBefore.reservedStock, 4, "stock is reserved at order creation");

  let reserved;
  await withTransaction(async (session) => {
    reserved = await orderService.reserveOrderStock(session, order, warehouse._id);
  });
  assert.strictEqual(reserved.skipped, true, "payment confirmation does not reserve the same stock twice");
  assert.strictEqual(order.stockReserved, true);
  const invAfter = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(invAfter.reservedStock, 4);
  const reservation = await InventoryReservation.findOne({ order: order._id, status: "reserved" });
  assert.ok(reservation, "reservation created on order creation");
  assert.strictEqual(reservation.quantity, 4);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  await SystemSetting.findOneAndUpdate({ company: company._id, key: "stock.policy" }, { value: "on_order" });
});

test("P6-T9: reserve-on-payment order cancelled releases reserved stock", async () => {
  await SystemSetting.findOneAndUpdate({ company: company._id, key: "stock.policy" }, { value: "on_payment" });

  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "SSLCOMMERZ", items: [{ product: product._id, qty: 2 }] });
  assert.strictEqual(order.stockReserved, true);
  const invBefore = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(invBefore.reservedStock, 2);

  const result = await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
  assert.strictEqual(result.order.orderStatus, "cancelled");
  assert.strictEqual(result.order.stockReserved, false);

  const invAfter = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  assert.strictEqual(invAfter.reservedStock, 0);
  const reservation = await InventoryReservation.findOne({ order: order._id });
  assert.strictEqual(reservation.status, "released");

  await SystemSetting.findOneAndUpdate({ company: company._id, key: "stock.policy" }, { value: "on_order" });
});

test("P6-T12: delivery consumes a reservation and reduces physical stock", async () => {
  const employee = await createUser({
    role: "admin",
    company: company._id,
    branch: branchA._id,
    name: "Delivery Test Admin",
  });
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, qty: 2 }],
  });
  const before = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  const physicalBeforeDelivery = before.physicalStock;

  for (const status of ["confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "delivered"]) {
    await orderService.updateStatus(order._id, { status }, employee);
  }

  const after = await Inventory.findOne({ product: product._id, warehouse: warehouse._id }).lean();
  const reservation = await InventoryReservation.findOne({ order: order._id });
  assert.equal(after.physicalStock, physicalBeforeDelivery - 2);
  assert.equal(after.reservedStock, before.reservedStock - 2);
  assert.equal(reservation.status, "consumed");
  const history = await OrderStatusHistory.find({ order: order._id }).sort({ occurredAt: 1 }).lean();
  assert.deepEqual(history.map((event) => event.status), [
    "pending", "confirmed", "processing", "picking", "packed",
    "ready-for-dispatch", "shipped", "delivered",
  ]);
});

test("P6-T10: cart checkout clears the customer's cart after order creation", async () => {
  await cartService.clear({ userId: customer._id });
  await cartService.addItem({ userId: customer._id }, { product: product._id, qty: 1 });
  const order = await orderService.createOrder(customer._id, { shippingAddress, paymentMethod: "COD" });

  assert.strictEqual(order.items.length, 1);
  assert.strictEqual((await cartService.getCart(customer._id)).itemCount, 0);

  await orderService.cancelOrder(order._id, customer, null, { reason: "other" });
});

test("P6-T11: SUPER_ADMIN customer list includes customers across warehouses", async () => {
  const result = await customerService.listCustomers({}, { role: "SUPER_ADMIN" });

  assert.ok(result.items.some((user) => String(user._id) === String(customer._id)));
});

test("P6-T14: paid delivery creates one balanced source-linked journal entry", async () => {
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "COD",
    items: [{ product: product._id, qty: 1 }],
  });
  await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: "paid" } });
  const admin = await createUser({ role: "admin", company: company._id, branch: branchA._id });
  for (const status of ["confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "delivered"]) {
    await orderService.updateStatus(order._id, { status }, admin);
  }

  const journal = await JournalEntry.findOne({
    sourceType: "Order",
    sourceId: order._id,
    sourceEvent: "paid-delivery",
  });
  assert.ok(journal);
  assert.equal(journal.status, "posted");
  assert.equal(journal.totalDebit, journal.totalCredit);
  assert.equal(journal.lines.some((line) => line.debit > 0), true);
  assert.equal(journal.lines.some((line) => line.credit > 0), true);
  assert.equal(await JournalEntry.countDocuments({
    sourceType: "Order",
    sourceId: order._id,
    sourceEvent: "paid-delivery",
  }), 1);
});
