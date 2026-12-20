import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { createServer } from "node:http";
import app from "../src/app.js";
import SSLCommerzPayment from "sslcommerz-lts";
import config from "../src/config.js";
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
import JournalEntry from "../src/model/JournalEntry.js";
import PaymentTransaction from "../src/model/PaymentTransaction.js";
import Inventory from "../src/model/Inventory.js";
import InventoryReservation from "../src/model/InventoryReservation.js";
import CourierProvider from "../src/model/CourierProvider.js";
import CodSettlement from "../src/model/CodSettlement.js";
import * as paymentService from "../src/PaymentService&controller/paymentService.js";
import * as orderService from "../src/OrderService&controller/orderService.js";
import * as courierService from "../src/CourierService&controller/courierService.js";
import * as codSettlementService from "../src/CodSettlementService&controller/codSettlementService.js";
import { verifyWebhookSignature } from "../src/PaymentService&controller/paymentService.js";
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
let customer;
let manualCourier;
let pathaoCourier;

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

const adminActor = { _id: new mongoose.Types.ObjectId(), name: "Admin User", role: "admin" };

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
  customer = await createUser({ role: "user", company: company._id, branch: branchA._id, name: "Customer One" });
  manualCourier = await CourierProvider.create({ name: "Manual Courier", type: "manual", isActive: true, supportsCOD: true });
  pathaoCourier = await CourierProvider.create({ name: "Pathao", type: "api", requiredEnvVars: ["PATHAO_API_KEY"], isActive: true, supportsCOD: true, supportsTracking: true });

  await ensureDefaultSettings(company._id);
});

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const makeOrder = async (overrides = {}) => Order.create({
  orderNumber: `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  company: company._id,
  branch: branchA._id,
  user: customer._id,
  warehouse: warehouse._id,
  paymentMethod: "COD",
  paymentStatus: "pending",
  orderStatus: "pending",
  currency: "BDT",
  exchangeRate: 1,
  items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 2, price: 1000, purchaseCost: 600 }],
  shippingAddress,
  subtotal: 2000,
  shippingFee: 60,
  discount: 0,
  total: 2060,
  ...overrides,
});

test("P7-T1: payment state flow Initiated -> Authorized -> Captured with exchange-rate snapshot", async () => {
  const order = await makeOrder({ paymentMethod: "SSLCOMMERZ", total: 8500, subtotal: 8500, shippingFee: 0, discount: 0 });

  const attempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 8500,
    exchangeRate: 1,
    actor: adminActor,
  });
  assert.strictEqual(attempt.status, "pending", "Initiated state");
  assert.strictEqual(attempt.exchangeRate, 1);
  assert.strictEqual(attempt.originalAmount, 8500);
  assert.strictEqual(attempt.convertedAmount, 8500);
  assert.ok(attempt.idempotencyKey, "idempotency key generated");

  const authorized = await paymentService.authorizePayment(attempt._id, adminActor);
  assert.strictEqual(authorized.status, "authorized", "Authorized state");

  const captured = await paymentService.capturePayment(attempt._id, { originalAmount: 8500, exchangeRate: 1 }, adminActor);
  assert.strictEqual(captured.status, "captured", "Captured state");
  assert.strictEqual(captured.exchangeRate, 1);
  assert.strictEqual(captured.originalAmount, 8500);
  assert.strictEqual(captured.convertedAmount, 8500);
  assert.strictEqual(captured.signatureVerified, true);
});

test("P7-T2: capture is idempotent - a payment is captured at most once", async () => {
  const order = await makeOrder({ paymentMethod: "SSLCOMMERZ", total: 5000, subtotal: 5000, shippingFee: 0, discount: 0 });
  const attempt = await paymentService.createPaymentAttempt({ orderId: order._id, userId: customer._id, method: "SSLCOMMERZ", actor: adminActor });
  await paymentService.authorizePayment(attempt._id, adminActor);

  const first = await paymentService.capturePayment(attempt._id, { originalAmount: 5000, exchangeRate: 1 }, adminActor);
  assert.strictEqual(first.status, "captured");

  const second = await paymentService.capturePayment(attempt._id, { originalAmount: 9999, exchangeRate: 999 }, adminActor);
  assert.strictEqual(second.status, "captured", "second capture is a no-op (idempotent)");
  assert.strictEqual(second.exchangeRate, 1, "exchange rate is immutable - not overwritten by second capture");
  assert.strictEqual(second.originalAmount, 5000, "original amount is immutable");
});

test("P7-T3: multi-currency payment stores original + converted amount + exchange rate", async () => {
  const order = await makeOrder({ paymentMethod: "INTERNATIONAL", total: 1000000, currency: "USD", exchangeRate: 0.0085, subtotal: 1000000, shippingFee: 0, discount: 0 });
  const attempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "INTERNATIONAL",
    originalAmount: 8500,     // 8500 USD
    exchangeRate: 0.0085,     // 1 USD = 0.0085? -> converted = original/rate; here rate means BDT per USD
    actor: adminActor,
  });
  // converted = originalAmount / exchangeRate
  assert.strictEqual(attempt.originalAmount, 8500);
  assert.strictEqual(attempt.exchangeRate, 0.0085);
  assert.strictEqual(attempt.currency, "USD");
  assert.ok(attempt.convertedAmount > 0);
});

test("P7-T4: COD delivery does NOT auto-mark the order as cash collected", async () => {
  const order = await makeOrder();
  // Advance order to shipped (fixture shortcut) so a shipment can be booked.
  await Order.updateOne({ _id: order._id }, { $set: { orderStatus: "shipped" } });

  const shipment = await courierService.createShipment({
    orderId: order._id,
    courierProviderId: manualCourier._id,
    warehouseId: warehouse._id,
    trackingNumber: `TRK-${Date.now()}`,
    codAmountExpected: order.total,
  }, adminActor);
  assert.ok(shipment.trackingNumber, "manual courier generates a tracking number");

  const delivered = await courierService.updateShipmentStatus(shipment._id, { status: "delivered", note: "Delivered" }, adminActor);
  assert.strictEqual(delivered.status, "delivered");

  const persistedOrder = await Order.findById(order._id);
  assert.strictEqual(persistedOrder.orderStatus, "delivered");
  assert.strictEqual(persistedOrder.paymentStatus, "pending", "delivery must NOT mark COD order as paid");
  assert.strictEqual(persistedOrder.codPaymentCollected, false, "cash not collected on delivery");

  // Confirm the order can still only be paid through the verified settlement workflow.
  await assert.rejects(orderService.collectCodPayment(order._id), /verified courier settlement/);
});

test("P7-T5A: manual shipment creation and status updates work without a provider record", async () => {
  const order = await makeOrder();
  await Order.updateOne({ _id: order._id }, { $set: { orderStatus: "packed" } });

  const shipment = await courierService.createShipment({
    orderId: order._id,
    warehouseId: warehouse._id,
    trackingNumber: `MAN-${Date.now()}`,
    codAmountExpected: 0,
  }, adminActor);
  assert.equal(shipment.courierProviderName, "Manual");
  assert.equal(shipment.codAmountExpected, 0, "an explicit zero COD amount is preserved");

  const pickedUp = await courierService.updateShipmentStatus(
    shipment._id,
    { status: "picked-up", note: "Picked up by courier" },
    adminActor
  );
  assert.equal(pickedUp.status, "picked-up");
  assert.equal((await Order.findById(order._id)).orderStatus, "shipped");

  const inTransit = await courierService.updateShipmentStatus(
    shipment._id,
    { status: "in-transit", note: "In transit" },
    adminActor
  );
  assert.equal(inTransit.status, "in-transit");

  await assert.rejects(
    courierService.updateShipmentStatus(shipment._id, { status: "failed-delivery" }, adminActor),
    /reason is required/
  );
  const failed = await courierService.updateShipmentStatus(
    shipment._id,
    { status: "failed-delivery", note: "Customer unavailable" },
    adminActor
  );
  assert.equal(failed.failureReason, "Customer unavailable");
  assert.equal(failed.deliveryAttempts.at(-1).note, "Customer unavailable");
});

test("P7-T5: courier adapter failure throws an exception (never a silent fail)", async () => {
  const order = await makeOrder();
  await Order.updateOne({ _id: order._id }, { $set: { orderStatus: "shipped" } });

  // Pathao is an API provider with no configured env vars -> booking must fail loud.
  await assert.rejects(
    courierService.createShipment({
      orderId: order._id,
      courierProviderId: pathaoCourier._id,
      warehouseId: warehouse._id,
      trackingNumber: `TRK-${Date.now()}`,
    }, adminActor),
    /Pathao/,
  );

  // Direct adapter call also throws, not silently returns.
  const adapter = courierService.getAdapter(pathaoCourier);
  await assert.rejects(adapter.bookShipment({ orderNumber: order.orderNumber }), /Pathao/);
  await assert.rejects(adapter.trackShipment("TRK-123"), /Pathao/);
  await assert.rejects(adapter.updateStatus("TRK-123", "delivered"), /Pathao/);
});

test("P7-T6: COD settlement reconciliation - matched / unmatched / disputed", async () => {
  const matchedOrder = await makeOrder();
  await Order.updateOne({ _id: matchedOrder._id }, { $set: { orderStatus: "delivered", paymentStatus: "pending" } });

  const disputedOrder = await makeOrder({ total: 3000, subtotal: 3000, shippingFee: 0, discount: 0 });
  await Order.updateOne({ _id: disputedOrder._id }, { $set: { orderStatus: "delivered", paymentStatus: "pending" } });

  const csv = `orderNumber,courierCollected,courierFee,settlementReference
${matchedOrder.orderNumber},2060,0,REF-MATCHED
${disputedOrder.orderNumber},1000,0,REF-DISPUTED
ORD-NONEXISTENT,500,0,REF-UNMATCHED
`;

  const result = await codSettlementService.reconcileCodSettlements({
    rows: [
      { orderNumber: matchedOrder.orderNumber, courierCollected: 2060, courierFee: 0, settlementReference: "REF-MATCHED" },
      { orderNumber: disputedOrder.orderNumber, courierCollected: 1000, courierFee: 0, settlementReference: "REF-DISPUTED" },
      { orderNumber: "ORD-NONEXISTENT", courierCollected: 500, courierFee: 0, settlementReference: "REF-UNMATCHED" },
    ],
    actor: adminActor,
  });

  assert.strictEqual(result.matched, 1, "one matched settlement");
  assert.strictEqual(result.disputed, 1, "one disputed settlement (courier under-collected)");
  assert.strictEqual(result.unmatched, 1, "one unmatched (no such order)");
  assert.strictEqual(result.exceptions.length, 2, "disputed + unmatched go to the exception queue");

  const matchedSettlement = await CodSettlement.findOne({ order: matchedOrder._id });
  assert.strictEqual(matchedSettlement.status, "settled");
  assert.strictEqual(matchedSettlement.discrepancy, 0);

  const disputedSettlement = await CodSettlement.findOne({ order: disputedOrder._id });
  assert.strictEqual(disputedSettlement.status, "disputed");
  assert.strictEqual(disputedSettlement.discrepancy, -2000, "collected 1000 - fee 0 - expected 3000 = -2000");
});

test("P7-T6A: verified delivered COD settlement creates a source-linked sales journal", async () => {
  const order = await makeOrder({ orderStatus: "delivered" });
  const settlement = await codSettlementService.createSettlement({
    orderId: order._id,
    courierCollected: order.total,
    courierFee: 0,
    expectedCod: order.total,
    idempotencyKey: `cod-journal-${order._id}`,
  }, adminActor);
  await codSettlementService.recordRemittance(settlement._id, {
    settledAmount: order.total,
    settlementReference: `REF-${order._id}`,
  }, adminActor);
  await codSettlementService.verifySettlement(settlement._id, adminActor);

  const journal = await JournalEntry.findOne({
    sourceType: "Order",
    sourceId: order._id,
    sourceEvent: "paid-delivery",
  });
  assert.ok(journal);
  assert.equal(journal.status, "posted");
  assert.equal(journal.totalDebit, journal.totalCredit);
  assert.equal(await JournalEntry.countDocuments({
    sourceType: "Order",
    sourceId: order._id,
    sourceEvent: "paid-delivery",
  }), 1);
});

test("P7-T7: idempotency key prevents double payment-attempt creation", async () => {
  const order = await makeOrder({ paymentMethod: "BKASH", total: 4000, subtotal: 4000, shippingFee: 0, discount: 0 });
  const key = `pay-test-${Date.now()}`;

  const first = await paymentService.createPaymentAttempt({ orderId: order._id, userId: customer._id, method: "BKASH", idempotencyKey: key, actor: adminActor });
  const second = await paymentService.createPaymentAttempt({ orderId: order._id, userId: customer._id, method: "BKASH", idempotencyKey: key, actor: adminActor });

  assert.strictEqual(String(second._id), String(first._id), "same idempotency key returns the existing attempt");
  assert.strictEqual(first.method, "BKASH");
});

test("P7-T8: webhook signature verification - valid signature accepted, invalid rejected", async () => {
  const secret = "whsec_test_secret";
  const payload = { tran_id: "RYN-123", val_id: "VAL-123", status: "VALID", amount: 1000 };
  const validSig = createHmac("sha256", secret).update(JSON.stringify(payload)).digest("hex");

  assert.strictEqual(verifyWebhookSignature(payload, secret, validSig), true, "valid HMAC signature accepted");
  assert.strictEqual(verifyWebhookSignature(payload, secret, "bad-signature"), false, "invalid signature rejected");
  assert.strictEqual(verifyWebhookSignature(payload, secret, undefined), false, "missing signature rejected");
  assert.strictEqual(verifyWebhookSignature(payload, undefined, validSig), false, "missing secret rejected");
});

test("P7-T9: one active payment attempt per order is enforced", async () => {
  const order = await makeOrder({ paymentMethod: "SSLCOMMERZ" });
  const first = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    idempotencyKey: `active-${Date.now()}`,
    actor: adminActor,
  });

  await assert.rejects(
    paymentService.createPaymentAttempt({
      orderId: order._id,
      userId: customer._id,
      method: "SSLCOMMERZ",
      idempotencyKey: `duplicate-${Date.now()}`,
      actor: adminActor,
    }),
    (error) => error.statusCode === 409,
  );
  assert.equal(await PaymentTransaction.countDocuments({ order: order._id }), 1);
  assert.ok(first.idempotencyKey);
  assert.ok(
    PaymentTransaction.schema.indexes().some(([keys, options]) =>
      keys.order === 1 &&
      options.unique &&
      options.partialFilterExpression?.status?.$in?.includes("pending") &&
      options.partialFilterExpression?.status?.$in?.includes("authorized")
    ),
  );
});

test("P7-T9A: pay-now retry reuses an active attempt idempotency key", async () => {
  const order = await makeOrder({ paymentMethod: "ONLINE" });
  const idempotencyKey = `retry-${Date.now()}`;
  await PaymentTransaction.create({
    order: order._id,
    user: customer._id,
    attemptNumber: 1,
    method: "SSLCOMMERZ",
    amount: order.total,
    currency: order.currency,
    status: "pending",
    idempotencyKey,
  });

  const originalInit = SSLCommerzPayment.prototype.init;
  const originalStoreId = config.SSLCZ_STORE_ID;
  const originalStorePassword = config.SSLCZ_STORE_PASSWD;
  config.SSLCZ_STORE_ID = "test-store";
  config.SSLCZ_STORE_PASSWD = "test-password";
  SSLCommerzPayment.prototype.init = async () => ({
    GatewayPageURL: "https://gateway.example/checkout",
  });

  try {
    const result = await paymentService.initPayment(order._id, customer);
    const attempt = await PaymentTransaction.findOne({ order: order._id });
    assert.equal(result.gatewayUrl, "https://gateway.example/checkout");
    assert.equal(attempt.idempotencyKey, idempotencyKey);
    assert.equal(attempt.status, "authorized");
  } finally {
    SSLCommerzPayment.prototype.init = originalInit;
    config.SSLCZ_STORE_ID = originalStoreId;
    config.SSLCZ_STORE_PASSWD = originalStorePassword;
  }
});

test("P7-T10: payment failure and reservation release commit together", async () => {
  const order = await orderService.createOrder(customer._id, {
    shippingAddress,
    paymentMethod: "SSLCOMMERZ",
    items: [{ product: product._id, qty: 2 }],
  });
  const payment = await PaymentTransaction.findOne({ order: order._id });
  payment.tranId = `FAIL-${Date.now()}`;
  await payment.save();

  await paymentService.handleFailure(payment.tranId);

  const [updatedOrder, updatedPayment, reservation, inventory] = await Promise.all([
    Order.findById(order._id),
    PaymentTransaction.findById(payment._id),
    InventoryReservation.findOne({ order: order._id }),
    Inventory.findOne({ product: product._id, warehouse: warehouse._id }),
  ]);
  assert.equal(updatedPayment.status, "failed");
  assert.equal(updatedOrder.stockReserved, false);
  assert.equal(reservation.status, "released");
  assert.equal(inventory.reservedStock, 0);
});
