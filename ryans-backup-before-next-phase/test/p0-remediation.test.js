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
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Order from "../src/model/Order.js";
import Refund from "../src/model/Refund.js";
import Product from "../src/model/Product.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let company, branchA, branchB, division, district, warehouseA, warehouseB;
let adminUser, businessOwner, branchMgrA, warehouseOp, salesRep, accountant, supportAgent;
let tokens = {};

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
  const res = await request.post("/api/v1/auth/login").timeout(10000).send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const assignWarehouse = async (user, wh, role) => {
  await EmployeeAssignment.create({ employee: user._id, role, warehouse: wh._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id });
};

test("P0-SETUP: connect and seed data", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  company = await Company.create({ name: "P0 Co", code: "P0", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BRA", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BRB", city: "Chattogram", division: division._id, district: district._id, address: { city: "Chattogram", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "WH-A", code: "WHA", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "WH-B", code: "WHB", division: division._id, district: district._id, address: "Chattogram", isActive: true });

  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  businessOwner = await createUser({ role: "business-owner", company: company._id, branch: branchA._id, name: "Owner" });
  branchMgrA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "BM A" });
  warehouseOp = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WO" });
  salesRep = await createUser({ role: "sales-representative", company: company._id, branch: branchA._id, name: "SR" });
  accountant = await createUser({ role: "accountant", company: company._id, branch: branchA._id, name: "ACCT" });
  supportAgent = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "CS" });

  for (const u of [branchMgrA, warehouseOp, salesRep, accountant, supportAgent]) {
    await assignWarehouse(u, warehouseA, u.role);
  }

  for (const u of [adminUser, businessOwner, branchMgrA, warehouseOp, salesRep, accountant, supportAgent]) {
    tokens[u.role] = await loginAs(u);
  }

  const brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  const category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  await Product.create({
    name: "Test Product", slug: "test-product", sku: "TP-001", brand: brand._id, category: category._id,
    price: 1000, purchaseCost: 600, stock: 100, minStockThreshold: 5, isActive: true,
  });
});

// ============================================================
// P0-T1: isAdmin - Warehouse Operator cannot access administrator-only routes
// ============================================================
test("P0-T1: Warehouse Operator cannot access brands admin", async () => {
  const res = await request.get("/api/v1/brands/admin/all")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`);
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T2: Warehouse Operator cannot access categories", async () => {
  const res = await request.post("/api/v1/categories")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ name: "Test", slug: "test" });
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T3: Warehouse Operator cannot access coupons", async () => {
  const res = await request.get("/api/v1/coupons")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`);
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T4: Warehouse Operator cannot access audit logs", async () => {
  const res = await request.get("/api/v1/audit-logs")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`);
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T5: Warehouse Operator cannot access employee management", async () => {
  const res = await request.get("/api/v1/employees")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`);
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T6: Sales Representative cannot assign employee roles", async () => {
  const res = await request.post(`/api/v1/employees/${adminUser._id}/roles`)
    .set("Authorization", `Bearer ${tokens["sales-representative"]}`)
    .send({ role: "warehouse-manager" });
  assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
});

test("P0-T7: SUPER_ADMIN retains legitimate access to brands admin", async () => {
  const res = await request.get("/api/v1/brands/admin/all")
    .set("Authorization", `Bearer ${tokens["admin"]}`);
  assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
});

test("P0-T8: BUSINESS_OWNER retains legitimate access to brands admin", async () => {
  const res = await request.get("/api/v1/brands/admin/all")
    .set("Authorization", `Bearer ${tokens["business-owner"]}`);
  assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
});

test("P0-T9: Branch Manager receives permitted branch-scoped access to staff dashboard", async () => {
  const res = await request.get("/api/v1/staff/dashboard")
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
});

test("P0-T10: Procurement Manager role has authorized procurement permissions", async () => {
  // Verify procurement-manager has purchase.create permission in the matrix
  const { requirePermission } = await import("../src/midleware/Authorization/permissionMiddleware.js");
  const middleware = requirePermission("purchase.create");
  const user = { role: "procurement-manager", isBlocked: false, allRoles: () => ["procurement-manager"] };
  let authorized = false;
  middleware({ user }, { status: () => ({ json: () => {} }) }, (err) => { if (!err) authorized = true; });
  assert.strictEqual(authorized, true, "procurement-manager should have purchase.create permission");
});

// ============================================================
// P0-T11: Refund cannot be completed using an unverified reference number
// ============================================================
test("P0-T11: Online refund cannot be completed without gateway verification", async () => {
  const product = await Product.findOne({ sku: "TP-001" });
  const order = await Order.create({
    orderNumber: "ORD-TEST-001",
    user: adminUser._id,
    customer: adminUser._id,
    items: [{ product: product._id, name: "Test Product", qty: 1, price: 1000 }],
    total: 1000,
    paymentMethod: "ONLINE",
    paymentStatus: "paid",
    warehouse: warehouseA._id,
    company: company._id,
    branch: branchA._id,
    status: "delivered",
    orderStatus: "delivered",
    shippingAddress: {
      name: "Test Customer",
      phone: "+8801700000000",
      address: "123 Test Street",
      city: "Dhaka",
    },
  });

  // Create refund request
  const createRes = await request.post("/api/v1/refunds")
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`)
    .send({
      orderId: order._id,
      amount: 1000,
      reason: "Test refund",
      method: "original_payment",
    });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const refundId = createRes.body.data._id;

  // Approve refund
  const approveRes = await request.post(`/api/v1/refunds/${refundId}/approve`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(approveRes.status, 200, JSON.stringify(approveRes.body));

  // Process refund
  const processRes = await request.post(`/api/v1/refunds/${refundId}/process`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ transactionId: "fake-tx-123" });
  assert.strictEqual(processRes.status, 200, JSON.stringify(processRes.body));

  // Complete refund WITHOUT gateway verification - should FAIL
  const completeRes = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ transactionId: "fake-tx-123" });
  assert.strictEqual(completeRes.status, 409, `Expected 409 for unverified online refund, got ${completeRes.status}`);
  assert.ok(completeRes.body.message.includes("gateway verification"), `Expected gateway verification error, got: ${completeRes.body.message}`);

  // Verify refund is still in processing state
  const refundAfter = await Refund.findById(refundId);
  assert.strictEqual(refundAfter.status, "processing", "Refund should still be processing without gateway verification");
});

// ============================================================
// P0-T12: Refund cannot be executed twice (idempotency)
// ============================================================
test("P0-T12: Manual refund cannot be completed twice", async () => {
  const product = await Product.findOne({ sku: "TP-001" });
  const order = await Order.create({
    orderNumber: "ORD-TEST-002",
    user: adminUser._id,
    customer: adminUser._id,
    items: [{ product: product._id, name: "Test Product", qty: 1, price: 1000 }],
    total: 1000,
    paymentMethod: "COD",
    paymentStatus: "paid",
    warehouse: warehouseA._id,
    company: company._id,
    branch: branchA._id,
    status: "delivered",
    orderStatus: "delivered",
    shippingAddress: {
      name: "Test Customer",
      phone: "+8801700000000",
      address: "123 Test Street",
      city: "Dhaka",
    },
  });

  // Create refund request
  const createRes = await request.post("/api/v1/refunds")
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`)
    .send({
      orderId: order._id,
      amount: 1000,
      reason: "Test manual refund",
      method: "cash",
    });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const refundId = createRes.body.data._id;

  // Approve refund
  await request.post(`/api/v1/refunds/${refundId}/approve`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);

  // Process refund
  await request.post(`/api/v1/refunds/${refundId}/process`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`);

  // Complete refund with valid manual evidence
  const completeRes1 = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ notes: "Manual refund paid via bank transfer, ref: BANK-001" });
  assert.strictEqual(completeRes1.status, 200, JSON.stringify(completeRes1.body));
  assert.strictEqual(completeRes1.body.data.status, "completed");

  // Try to complete again - should be idempotent (return same completed refund)
  const completeRes2 = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ notes: "Duplicate attempt" });
  assert.strictEqual(completeRes2.status, 200, JSON.stringify(completeRes2.body));
  assert.strictEqual(completeRes2.body.data.status, "completed");

  // Verify refund is completed (not duplicated)
  const refundAfter = await Refund.findById(refundId);
  assert.strictEqual(refundAfter.status, "completed");
  assert.strictEqual(refundAfter.completionNotes, "Manual refund paid via bank transfer, ref: BANK-001");
});

// ============================================================
// P0-T13: Manual refund requires valid documented evidence
// ============================================================
test("P0-T13: Manual refund completion without evidence is rejected", async () => {
  const product = await Product.findOne({ sku: "TP-001" });
  const order = await Order.create({
    orderNumber: "ORD-TEST-003",
    user: adminUser._id,
    customer: adminUser._id,
    items: [{ product: product._id, name: "Test Product", qty: 1, price: 1000 }],
    total: 1000,
    paymentMethod: "COD",
    paymentStatus: "paid",
    warehouse: warehouseA._id,
    company: company._id,
    branch: branchA._id,
    status: "delivered",
    orderStatus: "delivered",
    shippingAddress: {
      name: "Test Customer",
      phone: "+8801700000000",
      address: "123 Test Street",
      city: "Dhaka",
    },
  });

  // Create refund request
  const createRes = await request.post("/api/v1/refunds")
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`)
    .send({
      orderId: order._id,
      amount: 1000,
      reason: "Test manual refund no evidence",
      method: "cash",
    });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const refundId = createRes.body.data._id;

  // Approve refund
  await request.post(`/api/v1/refunds/${refundId}/approve`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);

  // Process refund
  await request.post(`/api/v1/refunds/${refundId}/process`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`);

  // Complete refund WITHOUT completion notes - should FAIL
  const completeRes = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({});
  assert.strictEqual(completeRes.status, 400, `Expected 400 for missing evidence, got ${completeRes.status}`);
  assert.ok(completeRes.body.message.includes("documented completion evidence"), `Expected evidence error, got: ${completeRes.body.message}`);

  // Verify refund is still in processing state
  const refundAfter = await Refund.findById(refundId);
  assert.strictEqual(refundAfter.status, "processing", "Refund should still be processing without evidence");
});

// ============================================================
// P0-T14: Legacy role names cannot accidentally grant access
// ============================================================
test("P0-T14: Legacy 'manager' role name does not grant access to purchase order analytics", async () => {
  const legacyManager = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "Legacy Manager" });
  await User.collection.updateOne({ _id: legacyManager._id }, { $set: { role: "manager" } });
  const legacyToken = await loginAs(legacyManager);

  const res = await request.get("/api/v1/purchase-orders/analytics")
    .set("Authorization", `Bearer ${legacyToken}`);
  assert.strictEqual(res.status, 403, `Legacy 'manager' should not access purchase analytics, got ${res.status}`);
});

test("P0-T15: Legacy 'sr' role name does not grant access to refunds list", async () => {
  const legacySr = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "Legacy SR" });
  await User.collection.updateOne({ _id: legacySr._id }, { $set: { role: "sr" } });
  const legacyToken = await loginAs(legacySr);

  const res = await request.get("/api/v1/refunds")
    .set("Authorization", `Bearer ${legacyToken}`);
  assert.strictEqual(res.status, 403, `Legacy 'sr' should not access refunds, got ${res.status}`);
});

test("P0-T16: Legacy 'marketing' role name does not grant access to supplier invoices", async () => {
  const legacyPM = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "Legacy Marketing" });
  await User.collection.updateOne({ _id: legacyPM._id }, { $set: { role: "marketing" } });
  const legacyToken = await loginAs(legacyPM);

  const res = await request.get("/api/v1/supplier-invoices")
    .set("Authorization", `Bearer ${legacyToken}`);
  assert.strictEqual(res.status, 403, `Legacy 'marketing' should not access supplier invoices, got ${res.status}`);
});

// ============================================================
// P0-T17: Customer and warehouse isolation remains intact
// ============================================================
test("P0-T17: Customer cannot access staff routes", async () => {
  const customer = await createUser({ role: "user", name: "Test Customer" });
  const customerToken = await loginAs(customer);

  const res = await request.get("/api/v1/staff/dashboard")
    .set("Authorization", `Bearer ${customerToken}`);
  assert.strictEqual(res.status, 403, `Customer should not access staff dashboard, got ${res.status}`);
});

test("P0-T18: Warehouse Operator cannot access another warehouse's data", async () => {
  // Create operator assigned to warehouse B
  const opB = await createUser({ role: "warehouse-operator", company: company._id, branch: branchB._id, name: "Op B" });
  await EmployeeAssignment.create({ employee: opB._id, role: "warehouse-operator", warehouse: warehouseB._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id });
  const tokenB = await loginAs(opB);

  const res = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${tokenB}`);
  assert.strictEqual(res.status, 200);
  // Should not see warehouse A inventory
  for (const item of res.body.data.items || []) {
    assert.notStrictEqual(String(item.warehouse), String(warehouseA._id), "Operator B should not see warehouse A inventory");
  }
});

// ============================================================
// P0-T19: Existing workflows continue working
// ============================================================
test("P0-T19: Branch Manager can access staff dashboard and reports", async () => {
  const dashRes = await request.get("/api/v1/staff/dashboard")
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(dashRes.status, 200, `Branch manager dashboard: ${JSON.stringify(dashRes.body)}`);

  const reportsRes = await request.get("/api/v1/staff/reports")
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(reportsRes.status, 200, `Branch manager reports: ${JSON.stringify(reportsRes.body)}`);
});

test("P0-T20: Accountant can access finance routes", async () => {
  const res = await request.get("/api/v1/staff/payments")
    .set("Authorization", `Bearer ${tokens["accountant"]}`);
  assert.strictEqual(res.status, 200, `Accountant payments: ${JSON.stringify(res.body)}`);
});

test("P0-T21: SUPER_ADMIN can access administrator-only routes", async () => {
  const res = await request.get("/api/v1/audit-logs")
    .set("Authorization", `Bearer ${tokens["admin"]}`);
  assert.strictEqual(res.status, 200, `Admin audit logs: ${JSON.stringify(res.body)}`);
});

test("P0-TEARDOWN: close server and disconnect", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
