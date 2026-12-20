import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createServer } from "node:http";
import supertest from "supertest";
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
import {
  resolveSellingPrice,
  validatePrice,
  validateSku,
  convertCurrency,
  calculateTotals,
  computeTax,
} from "../src/PricingService&controller/pricingService.js";
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";
import * as productService from "../src/ProductService&controller/productService.js";

let mongod;
let server;
let request;
let company;
let branchA;
let adminUser;
let productManager;
let warehouseOperator;
let brand;
let category;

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

const loginAs = async (user) => {
  const res = await request
    .post("/api/v1/auth/login")
    .timeout(10000)
    .send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const productPayload = (overrides) => ({
  name: `Test Product ${Date.now()}`,
  slug: `test-product-${Date.now()}`,
  sku: `SKU-${Date.now()}`,
  brand: brand._id,
  category: category._id,
  price: 1000,
  purchaseCost: 600,
  company: company._id,
  ...overrides,
});

// --- Direct middleware test helper ---
const runMiddleware = (middleware, user, shouldPass) => {
  return new Promise((resolve) => {
    const req = { user };
    let nextCalled = false;
    let errMessage = null;
    const res = {
      status: (code) => ({ json: (body) => { resolve({ status: code, body }); } }),
    };
    const next = (err) => {
      nextCalled = true;
      errMessage = err ? err.message : null;
      resolve({ status: err ? (err.statusCode || 500) : 200, body: err ? { message: err.message } : { ok: true }, nextCalled });
    };
    middleware(req, res, next);
    // If next wasn't called synchronously, something is wrong
    if (!nextCalled) {
      resolve({ status: 0, body: { message: "next not called" }, nextCalled: false });
    }
  });
};

test("setup: start in-memory MongoDB, connect, start test server", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Test Co", code: "TC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true,
  });
  branchA = await Branch.create({
    company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka",
    division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(),
    address: { city: "Dhaka", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() },
    isActive: true,
  });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  productManager = await createUser({ role: "product-manager", company: company._id, branch: branchA._id, name: "PM" });
  warehouseOperator = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WH Op" });
});

// ===== PricingService unit tests =====

test("P3-T1: PricingService.resolveSellingPrice returns correct margin and source", async () => {
  const product = { purchaseCost: 600, price: 1000, sku: "TEST-001" };
  const result = await resolveSellingPrice({ product });
  assert.strictEqual(result.sellingPrice, 1000);
  assert.strictEqual(result.cost, 600);
  assert.strictEqual(result.marginPercent, 66.67);
  assert.strictEqual(result.source, "product");
});

test("P3-T2: PricingService.validatePrice rejects negative and non-numeric", () => {
  assert.strictEqual(validatePrice(100, "price"), 100);
  assert.strictEqual(validatePrice(0, "price"), 0);
  assert.throws(() => validatePrice(-1, "price"), /Invalid/);
  assert.throws(() => validatePrice("abc", "price"), /Invalid/);
  assert.throws(() => validatePrice(null, "price"), /Invalid/);
});

test("P3-T3: PricingService.validateSku rejects empty", () => {
  assert.strictEqual(validateSku("ABC-123"), "ABC-123");
  assert.throws(() => validateSku(""), /required/);
  assert.throws(() => validateSku(null), /required/);
});

test("P3-T4: PricingService.convertCurrency preserves original + converted", async () => {
  const result = await convertCurrency({ amount: 1000, fromCurrency: "BDT", toCurrency: "USD", exchangeRate: 0.0083 });
  assert.strictEqual(result.originalAmount, 1000);
  assert.strictEqual(result.originalCurrency, "BDT");
  assert.strictEqual(result.convertedCurrency, "USD");
  assert.strictEqual(result.convertedAmount, 8.3);
  assert.strictEqual(result.exchangeRate, 0.0083);
});

test("P3-T5: PricingService.calculateTotals and computeTax", async () => {
  const items = [
    { price: 1000, qty: 2 },
    { price: 500, qty: 3 },
  ];
  const totals = calculateTotals({ items, discount: 100, shippingFee: 60 });
  assert.strictEqual(totals.subtotal, 3500);
  assert.strictEqual(totals.discount, 100);
  assert.strictEqual(totals.shippingFee, 60);
  assert.strictEqual(totals.total, 3460);

  const tax = computeTax(1000, { type: "percent", value: 5, inclusive: false });
  assert.strictEqual(tax.rate, 5);
  assert.strictEqual(tax.amount, 50);
  assert.strictEqual(tax.inclusive, false);
});

// ===== Permission middleware direct tests =====

test("P3-T6: requirePermission blocks warehouse-operator from product.create", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 403, `expected 403, got ${result.status}`);
  });
});

test("P3-T7: requirePermission allows product-manager for product.create", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "product-manager", allRoles: () => ["product-manager"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 200, `expected 200/next, got ${result.status}: ${JSON.stringify(result.body)}`);
  });
});

test("P3-T8: requirePermission blocks warehouse-operator from product.publish", () => {
  const middleware = requirePermission("product.publish");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 403, `expected 403, got ${result.status}`);
  });
});

test("P3-T9: requirePermission allows product-manager for product.publish", () => {
  const middleware = requirePermission("product.publish");
  const user = { role: "product-manager", allRoles: () => ["product-manager"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 200, `expected 200/next, got ${result.status}`);
  });
});

test("P3-T10: requirePermission blocks warehouse-operator from product.archive", () => {
  const middleware = requirePermission("product.archive");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 403, `expected 403, got ${result.status}`);
  });
});

test("P3-T11: requirePermission allows admin for product.archive", () => {
  const middleware = requirePermission("product.archive");
  const user = { role: "admin", allRoles: () => ["admin"] };
  return runMiddleware(middleware, user).then((result) => {
    assert.strictEqual(result.status, 200, `expected 200/next, got ${result.status}`);
  });
});

// ===== Product service tests (direct service calls, bypass HTTP) =====

test("P3-T14: createProduct rejects invalid price", async () => {
  await assert.rejects(
    productService.createProduct(
      { ...productPayload({ price: -500, sku: "BAD-PRICE-001" }) },
      productManager
    ),
    /Invalid/
  );
});

test("P3-T15: createProduct rejects duplicate SKU", async () => {
  // First create
  await productService.createProduct(
    { ...productPayload({ sku: "DUP-SKU-002" }) },
    productManager
  );
  // Second create with same SKU should fail
  await assert.rejects(
    productService.createProduct(
      { ...productPayload({ sku: "DUP-SKU-002", name: "Duplicate" }) },
      productManager
    ),
    /already exists/
  );
});

test("P3-T16: createProduct succeeds with valid data", async () => {
  const product = await productService.createProduct(
    { ...productPayload({ sku: "VALID-SKU-001" }) },
    productManager
  );
  assert.ok(product._id, "product should have an ID");
  assert.strictEqual(product.status, "draft", "new product should be in draft status");
  assert.strictEqual(product.company.toString(), company._id.toString(), "product should belong to company");
});

// ===== Product state machine tests =====

test("P3-T17: Product state machine - draft → pending-approval → approved → published → archived", async () => {
  const product = await productService.createProduct(
    { ...productPayload({ sku: "STATE-001" }) },
    productManager
  );

  // Submit for approval
  const submitted = await productService.submitProductForApproval(product._id, productManager);
  assert.strictEqual(submitted.status, "pending-approval");

  // Approve
  const approved = await productService.approveProduct(product._id, productManager);
  assert.strictEqual(approved.status, "approved");

  // Publish
  const published = await productService.publishProduct(product._id, productManager);
  assert.strictEqual(published.status, "published");

  // Archive
  const archived = await productService.archiveProduct(product._id, productManager);
  assert.strictEqual(archived.status, "archived");
  assert.strictEqual(archived.isActive, false);
});

// ===== Teardown =====

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
