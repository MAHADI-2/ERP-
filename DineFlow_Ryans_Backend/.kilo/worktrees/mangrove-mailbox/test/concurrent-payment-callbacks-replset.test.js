import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { createTestMongoReplicaSet } from "./helpers/memoryMongo.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import { resetTransactionSupportForTests } from "../src/utils/transaction.js";
import Company from "../src/model/Company.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Warehouse from "../src/model/Warehouse.js";
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import Order from "../src/model/Order.js";
import PaymentTransaction from "../src/model/PaymentTransaction.js";
import FinancialTransaction from "../src/model/FinancialTransaction.js";
import JournalEntry from "../src/model/JournalEntry.js";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";
import * as paymentService from "../src/PaymentService&controller/paymentService.js";

const PASSWORD = "StrongPass123!";

const shippingAddress = {
  name: "Callback Customer",
  email: "callback-customer@example.com",
  phone: "+8801700000001",
  address: "House 1, Road 1",
  division: "Dhaka",
  district: "Dhaka",
  city: "Dhaka",
  area: "Gulshan",
  addressType: "Home",
};

let replSet;
let server;
let request;
let company;
let division;
let district;
let warehouse;
let product;
let admin;
let customer;

const createCustomer = (suffix) =>
  User.create({
    name: `Callback Customer ${suffix}`,
    email: `callback-${suffix}-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    company: company._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });

const createOrder = ({ orderNumber, user, total, qty = 1, price = total }) =>
  Order.create({
    orderNumber,
    company: company._id,
    user: user._id,
    warehouse: warehouse._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    stockReserved: false,
    stockFinalized: false,
    currency: "BDT",
    exchangeRate: 1,
    items: [
      {
        product: product._id,
        name: product.name,
        sku: product.sku,
        qty,
        price,
        purchaseCost: 60,
      },
    ],
    shippingAddress: {
      ...shippingAddress,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    subtotal: total,
    shippingFee: 0,
    discount: 0,
    total,
  });

/**
 * Create an AUTHORIZED payment attempt for an amount and bind a deterministic
 * tranId so concurrent callbacks can be addressed to the same attempt.
 */
const createAuthorizedAttempt = async ({
  order,
  user,
  amount,
  idempotencyKey,
  tranId,
}) => {
  const attempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: user._id,
    method: "SSLCOMMERZ",
    originalAmount: amount,
    exchangeRate: 1,
    actor: admin,
    idempotencyKey,
  });
  await paymentService.authorizePayment(attempt._id, admin);
  await PaymentTransaction.findByIdAndUpdate(attempt._id, { tranId });
  return PaymentTransaction.findById(attempt._id);
};

const setValidatingGateway = (amountForTran) => {
  paymentService.setPaymentGatewayForTests({
    validate: async (payload) => {
      // The gateway validation carries the tran_id; val_id may carry a suffix
      // on retries (e.g. "<tranId>-val-2"), so resolve the amount from tran_id.
      const tranId = payload.val_id;
      const lookupId = amountForTran(tranId) !== undefined ? tranId : String(tranId).replace(/-val-\d+$/, "");
      const amount = amountForTran(lookupId);
      if (amount === undefined) {
        return {
          status: "INVALID",
          tran_id: lookupId,
          amount: 0,
          currency_type: "BDT",
          currency: "BDT",
        };
      }
      return {
        status: "VALID",
        tran_id: lookupId,
        amount,
        currency_type: "BDT",
        currency: "BDT",
        bank_tran_id: `BANK-${lookupId}`,
        card_type: "TEST-CARD",
        card_no: "424242xxxxxx4242",
      };
    },
  });
};

test.before(async () => {
  replSet = await createTestMongoReplicaSet();
  await mongoose.connect(replSet.getUri());
  resetTransactionSupportForTests();
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";

  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Concurrent Callback Co",
    code: `CCC${Date.now()}`,
    defaultCurrency: "BDT",
    country: "Bangladesh",
    isActive: true,
  });
  division = await Division.create({ name: "Dhaka", code: `DHD${Date.now()}`, isActive: true });
  district = await District.create({ name: "Dhaka", code: `DST${Date.now()}`, division: division._id, isActive: true });
  warehouse = await Warehouse.create({
    company: company._id,
    name: "Callback Warehouse",
    code: `CW${Date.now()}`,
    division: division._id,
    district: district._id,
    address: "Dhaka",
    isActive: true,
  });

  admin = await User.create({
    name: "Callback Admin",
    email: `callback-admin-${Date.now()}@example.com`,
    phone: "+8801700000002",
    password: PASSWORD,
    role: "admin",
    company: company._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  customer = await createCustomer("primary");

  const brand = await Brand.create({
    name: "Callback Brand",
    slug: `callback-brand-${Date.now()}`,
    isActive: true,
  });
  const category = await Category.create({
    name: "Callback Category",
    slug: `callback-category-${Date.now()}`,
    isActive: true,
  });
  product = await Product.create({
    name: "Callback Product",
    slug: `callback-product-${Date.now()}`,
    sku: `CB-${Date.now()}`,
    brand: brand._id,
    category: category._id,
    price: 100,
    purchaseCost: 60,
    stock: 100,
    isActive: true,
  });
});

test.after(async () => {
  paymentService.setPaymentGatewayForTests(null);
  await new Promise((resolve) => server?.close(resolve));
  await mongoose.disconnect();
  await replSet?.stop();
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

test("concurrent duplicate callbacks for the same payment capture exactly once over HTTP", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-DUP-${Date.now()}`,
    user: customer,
    total: 200,
    qty: 2,
    price: 100,
  });
  const tranId = `TRAN-CC-DUP-${Date.now()}`;
  const attempt = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 200,
    idempotencyKey: `cc-dup-${Date.now()}`,
    tranId,
  });

  setValidatingGateway((id) => (id === tranId ? 200 : undefined));

  // Two duplicate callbacks for the SAME transaction fire concurrently. Each
  // carries a different gateway val_id (real-world retries) but the same
  // tran_id, so both target the same payment attempt.
  const [first, second] = await Promise.all([
    request
      .post(`/api/v1/payment/success/${tranId}`)
      .send({ tran_id: tranId, val_id: `${tranId}-val-1` }),
    request
      .post(`/api/v1/payment/success/${tranId}`)
      .send({ tran_id: tranId, val_id: `${tranId}-val-2` }),
  ]);

  assert.equal(first.status, 302, JSON.stringify(first.body));
  assert.equal(second.status, 302, JSON.stringify(second.body));

  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    200,
    "paidAmount must be captured exactly once (no double count)",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "paid",
    "paymentStatus must be paid",
  );
  assert.equal(
    persistedOrder.orderStatus,
    "processing",
    "order must advance to processing on full payment",
  );
  assert.equal(
    persistedOrder.total - persistedOrder.paidAmount,
    0,
    "outstanding balance must be 0",
  );

  const captured = await PaymentTransaction.find({
    order: order._id,
    status: "captured",
  });
  assert.equal(
    captured.length,
    1,
    "exactly one PaymentTransaction may be captured",
  );
  assert.equal(
    String(captured[0]._id),
    String(attempt._id),
    "the captured transaction must be the attempt",
  );

  // Exactly one posted accounting journal for the single captured payment.
  const journals = await JournalEntry.find({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attempt._id,
    sourceEvent: "captured",
  });
  assert.equal(journals.length, 1, "exactly one journal per captured payment");
  assert.equal(journals[0].status, "posted", "journal must be posted");
  assert.equal(
    journals[0].totalDebit,
    200,
    "journal debit must equal captured amount",
  );
  assert.equal(
    journals[0].totalCredit,
    200,
    "journal credit must equal captured amount",
  );
  assert.equal(
    journals[0].totalDebit,
    journals[0].totalCredit,
    "journal must balance",
  );

  // No duplicate financial collection records.
  const collections = await FinancialTransaction.countDocuments({
    order: order._id,
    type: "payment_collection",
    sourceId: attempt._id,
  });
  assert.equal(
    collections,
    1,
    "exactly one payment_collection financial transaction",
  );

  // Only one status history transition was written.
  const history = await OrderStatusHistory.countDocuments({
    order: order._id,
    status: "processing",
  });
  assert.equal(history, 1, "exactly one processing status history entry");

  paymentService.setPaymentGatewayForTests(null);
});

test("concurrent legitimate partial payments for the same order accumulate atomically", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-PART-${Date.now()}`,
    user: customer,
    total: 300,
    qty: 3,
    price: 100,
  });

  const tranA = `TRAN-CC-PART-A-${Date.now()}`;
  const tranB = `TRAN-CC-PART-B-${Date.now()}`;
  const tranC = `TRAN-CC-PART-C-${Date.now()}`;

  const attemptA = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-part-a-${Date.now()}`,
    tranId: tranA,
  });
  // The application allows only one ACTIVE (pending/authorized) attempt per
  // order (unique partial index + service guard). Free that slot between
  // creations, then restore all three to AUTHORIZED so every one is
  // capturable when its callback fires concurrently.
  await PaymentTransaction.updateOne(
    { _id: attemptA._id },
    { $set: { status: "captured", validatedAt: new Date() } },
  );
  const attemptB = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-part-b-${Date.now()}`,
    tranId: tranB,
  });
  await PaymentTransaction.updateOne(
    { _id: attemptB._id },
    { $set: { status: "captured", validatedAt: new Date() } },
  );
  const attemptC = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-part-c-${Date.now()}`,
    tranId: tranC,
  });
  await PaymentTransaction.updateMany(
    { _id: { $in: [attemptA._id, attemptB._id, attemptC._id] } },
    { $set: { status: "authorized" }, $unset: { validatedAt: 1 } },
  );

  setValidatingGateway((id) => {
    if (id === tranA) return 100;
    if (id === tranB) return 100;
    if (id === tranC) return 100;
    return undefined;
  });

  // Fire three separate legitimate partial-payment callbacks concurrently.
  const responses = await Promise.all([
    request
      .post(`/api/v1/payment/success/${tranA}`)
      .send({ tran_id: tranA, val_id: tranA }),
    request
      .post(`/api/v1/payment/success/${tranB}`)
      .send({ tran_id: tranB, val_id: tranB }),
    request
      .post(`/api/v1/payment/success/${tranC}`)
      .send({ tran_id: tranC, val_id: tranC }),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 302, JSON.stringify(response.body));
  }

  // Atomic accumulation: no lost update, exactly 100 + 100 + 100.
  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    300,
    "paidAmount must accumulate atomically to 300 (no lost update)",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "paid",
    "paymentStatus must be paid when paidAmount === total",
  );
  assert.equal(
    persistedOrder.orderStatus,
    "processing",
    "order must be processing once fully paid",
  );
  assert.equal(
    persistedOrder.total - persistedOrder.paidAmount,
    0,
    "outstanding balance must be 0",
  );

  // Each attempt captured exactly once.
  for (const [label, attempt] of [
    ["A", attemptA],
    ["B", attemptB],
    ["C", attemptC],
  ]) {
    const txn = await PaymentTransaction.findById(attempt._id);
    assert.equal(txn.status, "captured", `attempt ${label} must be captured`);
    const journalCount = await JournalEntry.countDocuments({
      company: company._id,
      sourceType: "PaymentTransaction",
      sourceId: attempt._id,
      sourceEvent: "captured",
    });
    assert.equal(
      journalCount,
      1,
      `attempt ${label} must have exactly one posted journal`,
    );
    const journal = await JournalEntry.findOne({
      sourceType: "PaymentTransaction",
      sourceId: attempt._id,
      sourceEvent: "captured",
    });
    assert.equal(journal.status, "posted", `journal ${label} must be posted`);
    assert.equal(journal.totalDebit, 100, `journal ${label} debit must be 100`);
    assert.equal(
      journal.totalDebit,
      journal.totalCredit,
      `journal ${label} must balance`,
    );
  }

  const capturedCount = await PaymentTransaction.countDocuments({
    order: order._id,
    status: "captured",
  });
  assert.equal(
    capturedCount,
    3,
    "all three legitimate partial payments must be captured",
  );

  const totalCollected = await FinancialTransaction.aggregate([
    { $match: { order: order._id, type: "payment_collection" } },
    { $group: { _id: null, sum: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  assert.equal(
    totalCollected[0].count,
    3,
    "exactly three payment_collection entries",
  );
  assert.equal(totalCollected[0].sum, 300, "sum of collections must equal 300");

  paymentService.setPaymentGatewayForTests(null);
});

test("concurrent overpayment: payment that would exceed the order total is rejected and rolled back", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-OVER-${Date.now()}`,
    user: customer,
    total: 150,
    qty: 1,
    price: 150,
  });

  const tranOver = `TRAN-CC-OVER-${Date.now()}`;
  const tranOk = `TRAN-CC-OVER-OK-${Date.now()}`;

  const attemptOver = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 200,
    idempotencyKey: `cc-over-${Date.now()}`,
    tranId: tranOver,
  });
  // Free the unique-active-attempt slot before creating the second attempt,
  // then restore both so they are capturable when the callbacks race.
  await PaymentTransaction.updateOne(
    { _id: attemptOver._id },
    { $set: { status: "captured", validatedAt: new Date() } },
  );
  const attemptOk = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 150,
    idempotencyKey: `cc-over-ok-${Date.now()}`,
    tranId: tranOk,
  });
  await PaymentTransaction.updateMany(
    { _id: { $in: [attemptOver._id, attemptOk._id] } },
    { $set: { status: "authorized" }, $unset: { validatedAt: 1 } },
  );

  setValidatingGateway((id) => {
    if (id === tranOver) return 200;
    if (id === tranOk) return 150;
    return undefined;
  });

  // Concurrently fire an overpaying callback and a legitimate full-payment callback.
  const [overRes, okRes] = await Promise.all([
    request
      .post(`/api/v1/payment/success/${tranOver}`)
      .send({ tran_id: tranOver, val_id: tranOver }),
    request
      .post(`/api/v1/payment/success/${tranOk}`)
      .send({ tran_id: tranOk, val_id: tranOk }),
  ]);

  assert.equal(
    overRes.status,
    400,
    `overpayment must be rejected: ${JSON.stringify(overRes.body)}`,
  );
  assert.equal(
    okRes.status,
    302,
    `valid payment must succeed: ${JSON.stringify(okRes.body)}`,
  );

  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    150,
    "paidAmount must reflect only the valid payment",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "paid",
    "paymentStatus must be paid",
  );
  assert.equal(
    persistedOrder.total - persistedOrder.paidAmount,
    0,
    "outstanding balance must be 0",
  );
  assert.ok(
    persistedOrder.paidAmount <= persistedOrder.total,
    "paidAmount must never exceed total",
  );

  // Overpaying attempt rolled back and never captured.
  const overAttempt = await PaymentTransaction.findById(attemptOver._id);
  assert.notEqual(
    overAttempt.status,
    "captured",
    "overpaying attempt must not be captured",
  );
  const overJournal = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attemptOver._id,
    sourceEvent: "captured",
  });
  assert.equal(
    overJournal,
    0,
    "no journal must be posted for an overpaying attempt",
  );

  // Valid attempt captured exactly once with one journal.
  const okAttempt = await PaymentTransaction.findById(attemptOk._id);
  assert.equal(okAttempt.status, "captured", "valid attempt must be captured");
  const okJournal = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attemptOk._id,
    sourceEvent: "captured",
  });
  assert.equal(okJournal, 1, "valid attempt must have exactly one journal");

  paymentService.setPaymentGatewayForTests(null);
});

test("concurrent concurrent race on two full-value payments captures only one and rolls back the other", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-RACE-${Date.now()}`,
    user: customer,
    total: 100,
    qty: 1,
    price: 100,
  });

  const tranX = `TRAN-CC-RACE-X-${Date.now()}`;
  const tranY = `TRAN-CC-RACE-Y-${Date.now()}`;

  const attemptX = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-race-x-${Date.now()}`,
    tranId: tranX,
  });
  await PaymentTransaction.updateOne(
    { _id: attemptX._id },
    { $set: { status: "captured", validatedAt: new Date() } },
  );
  const attemptY = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-race-y-${Date.now()}`,
    tranId: tranY,
  });
  await PaymentTransaction.updateMany(
    { _id: { $in: [attemptX._id, attemptY._id] } },
    { $set: { status: "authorized" }, $unset: { validatedAt: 1 } },
  );

  setValidatingGateway((id) =>
    id === tranX || id === tranY ? 100 : undefined,
  );

  const responses = await Promise.all([
    request
      .post(`/api/v1/payment/success/${tranX}`)
      .send({ tran_id: tranX, val_id: tranX }),
    request
      .post(`/api/v1/payment/success/${tranY}`)
      .send({ tran_id: tranY, val_id: tranY }),
  ]);

  const statuses = responses.map((response) => response.status).sort();
  const captured = await PaymentTransaction.find({
    order: order._id,
    status: "captured",
  });

  assert.equal(
    captured.length,
    1,
    "only one of the two concurrent full-value payments may be captured",
  );
  // Exactly one callback must win (302) and the other must lose (400/409).
  assert.deepEqual(
    statuses,
    [302, 409],
    `one callback must succeed and the other be rejected: received ${JSON.stringify(statuses)}`,
  );

  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    100,
    "paidAmount must be exactly the order total (no over-capture)",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "paid",
    "paymentStatus must be paid",
  );
  assert.equal(
    persistedOrder.total - persistedOrder.paidAmount,
    0,
    "outstanding balance must be 0",
  );

  // Exactly one journal among the two competing captured attempts.
  const journals = await JournalEntry.find({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: { $in: [attemptX._id, attemptY._id] },
    sourceEvent: "captured",
  });
  assert.equal(
    journals.length,
    1,
    "exactly one journal across the two competing full-value payments",
  );
  assert.equal(
    journals[0].status,
    "posted",
    "the single journal must be posted",
  );
  assert.equal(
    journals[0].totalDebit,
    100,
    "journal debit must equal captured amount",
  );
  assert.equal(
    journals[0].totalDebit,
    journals[0].totalCredit,
    "journal must balance",
  );

  paymentService.setPaymentGatewayForTests(null);
});

test("failed callback rolls back entire payment transaction and leaves database consistent", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-ROLLBACK-${Date.now()}`,
    user: customer,
    total: 120,
    qty: 1,
    price: 120,
  });

  const tranInvalid = `TRAN-CC-ROLLBACK-${Date.now()}`;
  const attempt = await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 120,
    idempotencyKey: `cc-rollback-${Date.now()}`,
    tranId: tranInvalid,
  });

  // Gateway returns INVALID -> handleSuccess must reject BEFORE mutating the DB.
  setValidatingGateway(() => undefined);

  const response = await request
    .post(`/api/v1/payment/success/${tranInvalid}`)
    .send({ tran_id: tranInvalid, val_id: tranInvalid });
  assert.equal(
    response.status,
    400,
    `invalid validation must be rejected: ${JSON.stringify(response.body)}`,
  );

  // Full database consistency after the failed callback.
  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    0,
    "paidAmount must remain 0 after failed callback",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "pending",
    "paymentStatus must remain pending after failed callback",
  );
  assert.equal(
    persistedOrder.orderStatus,
    "pending",
    "orderStatus must remain pending after failed callback",
  );
  assert.equal(
    persistedOrder.total - persistedOrder.paidAmount,
    120,
    "outstanding balance must remain full total",
  );

  const persistedAttempt = await PaymentTransaction.findById(attempt._id);
  assert.notEqual(
    persistedAttempt.status,
    "captured",
    "failed callback must not capture the attempt",
  );

  const journals = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attempt._id,
    sourceEvent: "captured",
  });
  assert.equal(journals, 0, "no journal must be posted for a failed callback");

  const collections = await FinancialTransaction.countDocuments({
    order: order._id,
    type: "payment_collection",
  });
  assert.equal(
    collections,
    0,
    "no payment_collection row must exist for a failed callback",
  );

  const history = await OrderStatusHistory.countDocuments({ order: order._id });
  assert.equal(
    history,
    0,
    "no status history must be written for a failed callback",
  );

  paymentService.setPaymentGatewayForTests(null);
});

test("failed callback inside transaction rolls back order and payment state consistency", async () => {
  const order = await createOrder({
    orderNumber: `ORD-CC-TXROLL-${Date.now()}`,
    user: customer,
    total: 100,
    qty: 1,
    price: 100,
  });

  const tranId = `TRAN-CC-TXROLL-${Date.now()}`;
  await createAuthorizedAttempt({
    order,
    user: customer,
    amount: 100,
    idempotencyKey: `cc-txroll-${Date.now()}`,
    tranId,
  });

  // Make the gateway validate return a mismatched amount so the overpayment
  // guard inside the transaction throws AFTER the atomic claim; the whole
  // withTransaction unit must roll back.
  setValidatingGateway((id) => (id === tranId ? 100.01 : undefined));

  // 100.01 on a 100 order trips the overpayment guard inside withTransaction.
  // The attempt/order/journal state must remain untouched (rolled back).
  const failure = await request
    .post(`/api/v1/payment/success/${tranId}`)
    .send({ tran_id: tranId, val_id: tranId });
  assert.ok(
    failure.status === 400 || failure.status === 409,
    `transaction rollback must reject with 400/409: ${JSON.stringify(failure.body)}`,
  );

  const persistedOrder = await Order.findById(order._id);
  assert.equal(
    persistedOrder.paidAmount,
    0,
    "paidAmount must be rolled back to 0",
  );
  assert.equal(
    persistedOrder.paymentStatus,
    "pending",
    "paymentStatus must be rolled back to pending",
  );
  assert.equal(
    persistedOrder.orderStatus,
    "pending",
    "orderStatus must be rolled back to pending",
  );

  const attemptNow = await PaymentTransaction.findOne({ tranId });
  assert.notEqual(
    attemptNow.status,
    "captured",
    "attempt must not be captured after rollback",
  );

  const journals = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attemptNow._id,
    sourceEvent: "captured",
  });
  assert.equal(
    journals,
    0,
    "no journal must survive a rolled-back transaction",
  );

  paymentService.setPaymentGatewayForTests(null);
});
