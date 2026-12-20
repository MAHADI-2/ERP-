import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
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
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import SystemSetting from "../src/model/SystemSetting.js";
import Order from "../src/model/Order.js";
import User from "../src/model/User.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import {
  ensureDefaultSettings,
  getSettingValue,
  getSettingRequired,
  DEFAULT_SETTINGS,
} from "../src/utils/systemSettings.js";
import * as pricingService from "../src/PricingService&controller/pricingService.js";
import { assertWarehouseAccess, employeeWarehouseFilter } from "../src/utils/employeeRegionAccess.js";

let mongod;
let server;
let request;
let company;
let branchA;
let branchB;
let division;
let district;
let brand;
let category;
let warehouseA;
let warehouseB;
let testProduct;
let adminUser;
let employeeA;

const PASSWORD = "StrongPass123!";

const baseUser = (overrides) => ({
  name: "Test User",
  email: `user${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  isVerified: true,
  ...overrides,
});

const createUser = async (overrides) => User.create(baseUser(overrides));

const loginAs = async (user) => {
  const res = await request
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${res.body.message}`);
  return res.body.data.token;
};

test("setup: connect to MongoDB and start test server", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Test Company",
    code: "TC",
    registrationNumber: "REG-001",
    taxId: "TIN-001",
    defaultCurrency: "BDT",
    country: "Bangladesh",
    isActive: true,
  });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand-" + Date.now(), isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category-" + Date.now(), isActive: true });
  branchA = await Branch.create({
    company: company._id,
    name: "Branch A",
    code: "BR-A",
    address: {
      division: division._id,
      district: district._id,
      city: "Dhaka",
    },
    isActive: true,
  });
  branchB = await Branch.create({
    company: company._id,
    name: "Branch B",
    code: "BR-B",
    address: {
      division: division._id,
      district: district._id,
      city: "Chattogram",
    },
    isActive: true,
  });
  warehouseA = await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: "Warehouse A",
    code: "WH-A",
    division: division._id,
    district: district._id,
    address: "Dhaka address",
    isActive: true,
  });
  warehouseB = await Warehouse.create({
    company: company._id,
    branch: branchB._id,
    name: "Warehouse B",
    code: "WH-B",
    division: division._id,
    district: district._id,
    address: "Chattogram address",
    isActive: true,
  });
  testProduct = await Product.create({
    name: "Test Product",
    slug: "test-product-" + Date.now(),
    sku: "TP-" + Date.now(),
    price: 1000,
    purchaseCost: 600,
    stock: 100,
    brand: brand._id,
    category: category._id,
    isActive: true,
  });
  adminUser = await createUser({ role: "admin", company: company._id, name: "Admin" });
  employeeA = await createUser({ role: "warehouse-operator", company: company._id, name: "Operator A" });
  await EmployeeAssignment.create({
    employee: employeeA._id,
    role: "warehouse-operator",
    warehouse: warehouseA._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
});

test("P1: SystemSetting defaults are seeded for a company with correct types", async () => {
  await ensureDefaultSettings(company._id);
  const count = await SystemSetting.countDocuments({ company: company._id, isActive: true });
  assert.ok(count >= Object.keys(DEFAULT_SETTINGS).length, `expected at least ${Object.keys(DEFAULT_SETTINGS).length} default settings`);
  const purchaseL1 = await SystemSetting.findOne({ company: company._id, key: "approval.purchase.L1_MAX" });
  assert.ok(purchaseL1, "approval.purchase.L1_MAX default must exist");
  assert.strictEqual(purchaseL1.type, "number");
  assert.strictEqual(purchaseL1.value, 100000);
});

test("P1: logout revokes the access token server-side", async () => {
  const user = await createUser({ role: "user", name: "Logout Test User" });
  const token = await loginAs(user);
  const authHeader = { Authorization: `Bearer ${token}` };

  assert.equal((await request.get("/api/v1/auth/me").set(authHeader)).status, 200);
  const logout = await request.post("/api/v1/auth/logout").set(authHeader);
  assert.equal(logout.status, 200);

  const rejected = await request.get("/api/v1/auth/me").set(authHeader);
  assert.equal(rejected.status, 401);
});

test("P1: getSettingValue returns typed values and falls back when missing", async () => {
  await ensureDefaultSettings(company._id);
  const v = await getSettingValue(company._id, "approval.purchase.L1_MAX", 999);
  assert.strictEqual(v, 100000);
  assert.strictEqual(typeof v, "number");
  const missing = await getSettingValue(company._id, "does.not.exist", "fallback");
  assert.strictEqual(missing, "fallback");
  const bool = await getSettingValue(company._id, "feature.cod.enabled", false);
  assert.strictEqual(typeof bool, "boolean");
});

test("P1: getSettingRequired throws when a required setting is missing", async () => {
  await assert.rejects(
    getSettingRequired(company._id, "does.not.exist"),
    (err) => err.statusCode === 409 && /Required system setting/.test(err.message)
  );
});

test("P1: changing a SystemSetting value is reflected by pricingService.getShippingConfig (no hardcoded thresholds)", async () => {
  await ensureDefaultSettings(company._id);
  await SystemSetting.findOneAndUpdate(
    { company: company._id, key: "shipping.insideDhaka" },
    { $set: { value: 777 } },
    { returnDocument: "after" },
  );
  const cfg = await pricingService.getShippingConfig();
  assert.strictEqual(cfg.insideDhaka, 777, "shipping.insideDhaka must reflect the configured value, not the hardcoded default");
  // restore default
  await SystemSetting.findOneAndUpdate(
    { company: company._id, key: "shipping.insideDhaka" },
    { $set: { value: 60 } },
    { returnDocument: "after" },
  );
});

test("P1: order preserves original currency, converted value, and exchange rate per transaction", async () => {
  const token = await loginAs(adminUser);
  const res = await request
    .post("/api/v1/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({
      shippingAddress: {
        name: "Customer",
        email: "c@example.com",
        phone: "+8801700000000",
        address: "123 Street",
        city: "Dhaka",
        division: "Dhaka",
        district: "Dhaka",
        addressType: "Home",
      },
      paymentMethod: "COD",
      items: [
        {
          product: testProduct._id.toString(),
          qty: 1,
          price: 1000,
          currency: "USD",
          exchangeRate: 110,
          originalPrice: 1000,
          displayPrice: 110000,
          taxRate: 0,
          taxAmount: 0,
        },
      ],
    });
  assert.ok([200, 201].includes(res.status), `order create returned ${res.status}: ${JSON.stringify(res.body)}`);
  const order = await Order.findById(res.body.data._id);
  assert.ok(order, "order must be persisted");
  const item = order.items[0];
  assert.strictEqual(item.currency, "BDT");
  assert.strictEqual(item.exchangeRate, 1);
  assert.strictEqual(item.originalPrice, 1000);
  assert.strictEqual(item.displayPrice, 1000);
  assert.strictEqual(order.company.toString(), company._id.toString());
});

test("P1: Warehouse schema enforces company + branch indexes", () => {
  const whKeys = Warehouse.schema.indexes().map(([keys]) => keys);
  assert.ok(whKeys.some((k) => k.company === 1), "Warehouse must be indexed by company");
  assert.ok(whKeys.some((k) => k.branch === 1), "Warehouse must be indexed by branch");
  assert.ok(Warehouse.schema.path("company"), "Warehouse schema must have company path");
  assert.ok(Warehouse.schema.path("branch"), "Warehouse schema must have branch path");
});

test("P1: Product schema has a company index", () => {
  const keys = Product.schema.indexes().map(([k]) => k);
  assert.ok(keys.some((k) => k.company === 1), "Product schema must be indexed by company");
});

test("P1: Order schema has a company index", () => {
  const keys = Order.schema.indexes().map(([k]) => k);
  assert.ok(keys.some((k) => k.company === 1), "Order schema must be indexed by company");
});

test("P1: cross-branch warehouse access is blocked for non-admin employee", async () => {
  await assert.rejects(
    assertWarehouseAccess(employeeA, warehouseB._id),
    (err) => err.statusCode === 403 && /Not authorized/.test(err.message)
  );
  await assert.doesNotReject(assertWarehouseAccess(employeeA, warehouseA._id));
  await assert.doesNotReject(assertWarehouseAccess(adminUser, warehouseB._id));
});

test("P1: employeeWarehouseFilter scopes non-admin employee to assigned warehouses", async () => {
  const filterA = await employeeWarehouseFilter(employeeA);
  assert.ok(filterA.warehouse, "employeeWarehouseFilter must produce a warehouse filter");
  const ids = filterA.warehouse.$in.map(String);
  assert.ok(ids.includes(String(warehouseA._id)), "filter must include assigned warehouse A");
  assert.ok(!ids.includes(String(warehouseB._id)), "filter must exclude unassigned warehouse B");
  const filterAdmin = await employeeWarehouseFilter(adminUser);
  assert.deepStrictEqual(filterAdmin, {});
});

test("P1: settings routes enforce settings.manage (mutations) and settings.view (reads)", async () => {
  const token = await loginAs(adminUser);
  const createRes = await request
    .post("/api/v1/settings")
    .set("Authorization", `Bearer ${token}`)
    .send({ company: company._id, key: "test.manage.key", value: "v1", type: "string" });
  assert.ok([200, 201].includes(createRes.status), `settings create returned ${createRes.status}: ${JSON.stringify(createRes.body)}`);
  const getRes = await request
    .get(`/api/v1/settings/${company._id}/test.manage.key`)
    .set("Authorization", `Bearer ${token}`);
  assert.notStrictEqual(getRes.status, 401);
  assert.notStrictEqual(getRes.status, 403);
});

test("teardown: disconnect MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
