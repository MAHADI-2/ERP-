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
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import User from "../src/model/User.js";
import Product from "../src/model/Product.js";
import ProductBom from "../src/model/ProductBom.js";
import ProductionOrder from "../src/model/ProductionOrder.js";
import ProductionConsumption from "../src/model/ProductionConsumption.js";
import Inventory from "../src/model/Inventory.js";
import StockMovement from "../src/model/StockMovement.js";
import AccountingPeriod from "../src/model/AccountingPeriod.js";
import ChartOfAccount from "../src/model/ChartOfAccount.js";
import JournalEntry from "../src/model/JournalEntry.js";
import { withTransaction } from "../src/utils/transaction.js";
import { normalizeRole } from "../src/utils/employeeRoles.js";

let mongod;
let server;
let request;
let company;
let division;
let district;
let branchA;
let warehouseA;
let warehouseB;
let admin;
let warehouseManager;
let productA;
let productB;
let bom;
let warehouseOperator;
let accountant;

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
  const res = await request.post("/api/v1/auth/login").timeout(10000).send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

test("setup: connect to MongoDB and create fixtures", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "Mfg Co", code: "MFC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse B", code: "WH-B", division: division._id, district: district._id, address: "Dhaka", isActive: true });

  admin = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  warehouseManager = await createUser({ role: "warehouse-manager", company: company._id, branch: branchA._id, name: "WM" });
  warehouseOperator = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WO" });
  accountant = await createUser({ role: "accountant", company: company._id, branch: branchA._id, name: "Acct" });
  await import("../src/model/EmployeeAssignment.js").then((m) => m.default.create({ employee: warehouseManager._id, role: "warehouse-manager", warehouse: warehouseA._id, activeFrom: new Date(), isActive: true, createdBy: admin._id }));
  await import("../src/model/EmployeeAssignment.js").then((m) => m.default.create({ employee: warehouseManager._id, role: "warehouse-manager", warehouse: warehouseB._id, activeFrom: new Date(), isActive: true, createdBy: admin._id }));
  await import("../src/model/EmployeeAssignment.js").then((m) => m.default.create({ employee: warehouseOperator._id, role: "warehouse-operator", warehouse: warehouseA._id, activeFrom: new Date(), isActive: true, createdBy: admin._id }));

  productA = await Product.create({ name: "Finished Chair", slug: "finished-chair", sku: "CHAIR-001", price: 5000, purchaseCost: 3000, company: company._id, isActive: true, status: "published" });
  productB = await Product.create({ name: "Raw Wood", slug: "raw-wood", sku: "WOOD-001", price: 1000, purchaseCost: 600, company: company._id, isActive: true, status: "published" });

  bom = await ProductBom.create({
    product: productA._id,
    name: "Chair BOM v1",
    version: "1.0",
    outputQuantity: 1,
    outputUnit: "pcs",
    components: [{ product: productB._id, name: "Raw Wood", quantityRequired: 2, unit: "pcs", scrapPercentage: 0 }],
    createdBy: admin._id,
    createdByName: admin.name,
  });

  await Inventory.create({ product: productB._id, warehouse: warehouseA._id, physicalStock: 100, reservedStock: 0, inTransitStock: 0, damagedStock: 0, minStockThreshold: 5, reorderLevel: 10, batches: [] });
  await Inventory.create({ product: productA._id, warehouse: warehouseB._id, physicalStock: 0, reservedStock: 0, inTransitStock: 0, damagedStock: 0, minStockThreshold: 0, reorderLevel: 0, batches: [] });
});

test("MF-1: create BOM and list BOMs", async () => {
  const token = await loginAs(admin);
  const res = await request.get("/api/v1/production/boms").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.ok(res.body.data.some((b) => String(b._id) === String(bom._id)));
});

test("MF-2: warehouse operator cannot create BOM (needs production.manage)", async () => {
  const token = await loginAs(warehouseOperator);
  const res = await request.post("/api/v1/production/boms").set("Authorization", `Bearer ${token}`).send({
    product: productA._id, name: "Dup", version: "1.0", outputQuantity: 1,
    components: [{ product: productB._id, name: "Raw Wood", quantityRequired: 1 }],
  });
  assert.strictEqual(res.status, 403);
});

test("MF-3: create production order", async () => {
  const token = await loginAs(warehouseManager);
  const res = await request.post("/api/v1/production/orders").set("Authorization", `Bearer ${token}`).send({
    product: productA._id, bomId: bom._id, plannedQuantity: 5,
    sourceWarehouse: warehouseA._id, destinationWarehouse: warehouseB._id,
  });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.data.status, "draft");
  assert.strictEqual(res.body.data.plannedQuantity, 5);
  assert.strictEqual(res.body.data.productionOrderNumber.startsWith("PRO-"), true);
});

test("MF-4: reserve materials consumes stock", async () => {
  const token = await loginAs(warehouseManager);
  const createRes = await request.post("/api/v1/production/orders").set("Authorization", `Bearer ${token}`).send({
    product: productA._id, bomId: bom._id, plannedQuantity: 3,
    sourceWarehouse: warehouseA._id, destinationWarehouse: warehouseB._id,
  });
  const orderId = createRes.body.data._id;
  const res = await request.post(`/api/v1/production/orders/${orderId}/reserve-materials`).set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.data.status, "material-reserved");

  const stock = await Inventory.findOne({ product: productB._id, warehouse: warehouseA._id }).lean();
  assert.strictEqual(stock.physicalStock, 94, "wood stock should decrease by 3*2=6 (100-6=94)");
  const movement = await StockMovement.findOne({ referenceId: orderId, operation: "production-consume" }).lean();
  assert.ok(movement, "stock movement recorded for consumption");
});

test("MF-5: consume then complete production creates finished goods", async () => {
  const token = await loginAs(warehouseManager);
  const createRes = await request.post("/api/v1/production/orders").set("Authorization", `Bearer ${token}`).send({
    product: productA._id, bomId: bom._id, plannedQuantity: 2,
    sourceWarehouse: warehouseA._id, destinationWarehouse: warehouseB._id,
  });
  const orderId = createRes.body.data._id;
  await request.post(`/api/v1/production/orders/${orderId}/reserve-materials`).set("Authorization", `Bearer ${token}`);
  await request.post(`/api/v1/production/orders/${orderId}/consume-materials`).set("Authorization", `Bearer ${token}`).send({
    consumptions: [{ product: productB._id, quantity: 4, reason: "Used 2 per chair" }],
  });
  const res = await request.post(`/api/v1/production/orders/${orderId}/complete`).set("Authorization", `Bearer ${token}`).send({
    producedQuantity: 2, scrappedQuantity: 0,
  });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.data.status, "completed");
  assert.strictEqual(res.body.data.producedQuantity, 2);

  const finished = await Inventory.findOne({ product: productA._id, warehouse: warehouseB._id }).lean();
  assert.ok(finished, "finished goods inventory row created");
  assert.strictEqual(finished.physicalStock, 2, "finished goods stock should be 2");
  const produceMovement = await StockMovement.findOne({ referenceId: orderId, operation: "production-produce" }).lean();
  assert.ok(produceMovement, "stock movement recorded for production");
});

test("MF-6: cannot complete production without consumption", async () => {
  const token = await loginAs(warehouseManager);
  const createRes = await request.post("/api/v1/production/orders").set("Authorization", `Bearer ${token}`).send({
    product: productA._id, bomId: bom._id, plannedQuantity: 1,
    sourceWarehouse: warehouseA._id, destinationWarehouse: warehouseB._id,
  });
  const orderId = createRes.body.data._id;
  const res = await request.post(`/api/v1/production/orders/${orderId}/complete`).set("Authorization", `Bearer ${token}`).send({ producedQuantity: 1 });
  assert.strictEqual(res.status, 409);
});

test("MF-7: production analytics", async () => {
  const token = await loginAs(admin);
  const res = await request.get("/api/v1/production/analytics?type=month").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.totalOrders >= 0);
});

test("AC-1: create, close and reopen accounting period", async () => {
  const token = await loginAs(admin);
  const start = new Date(Date.UTC(2026, 0, 1));
  const end = new Date(Date.UTC(2026, 0, 31, 23, 59, 59, 999));
  const createRes = await request.post("/api/v1/accounting-periods").set("Authorization", `Bearer ${token}`).send({
    company: company._id, name: "January 2026", startDate: start, endDate: end,
  });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const periodId = createRes.body.data._id;
  assert.strictEqual(createRes.body.data.status, "open");

  const closeRes = await request.patch(`/api/v1/accounting-periods/${periodId}/close`).set("Authorization", `Bearer ${token}`).send({ closureNote: "Month end" });
  assert.strictEqual(closeRes.status, 200);
  assert.strictEqual(closeRes.body.data.status, "closed");
  assert.ok(closeRes.body.data.closedAt);

  const reopenRes = await request.patch(`/api/v1/accounting-periods/${periodId}/reopen`).set("Authorization", `Bearer ${token}`).send({});
  assert.strictEqual(reopenRes.status, 200);
  assert.strictEqual(reopenRes.body.data.status, "reopened");
});

test("AC-2: cannot post journal entry to closed period", async () => {
  const adminToken = await loginAs(admin);
  const acctToken = await loginAs(accountant);
  const start = new Date(Date.UTC(2026, 1, 1));
  const end = new Date(Date.UTC(2026, 1, 28, 23, 59, 59, 999));
  const createRes = await request.post("/api/v1/accounting-periods").set("Authorization", `Bearer ${adminToken}`).send({
    company: company._id, name: "February 2026", startDate: start, endDate: end,
  });
  const periodId = createRes.body.data._id;
  await request.patch(`/api/v1/accounting-periods/${periodId}/close`).set("Authorization", `Bearer ${adminToken}`).send({});

  const coa = await ChartOfAccount.create({ company: company._id, code: "1000", name: "Cash", type: "asset", currency: "BDT", isActive: true });
  const coa2 = await ChartOfAccount.create({ company: company._id, code: "4000", name: "Sales", type: "revenue", currency: "BDT", isActive: true });

  const postRes = await request.post("/api/v1/journal-entries").set("Authorization", `Bearer ${adminToken}`).send({
    company: company._id, entryNumber: "JE-001", entryDate: new Date(Date.UTC(2026, 1, 15)),
    currency: "BDT", description: "Test post",
    lines: [{ account: coa._id, debit: 100, credit: 0 }, { account: coa2._id, debit: 0, credit: 100 }],
  });
  assert.strictEqual(postRes.status, 201, JSON.stringify(postRes.body));
  const entryId = postRes.body.data._id;

  await request.patch(`/api/v1/journal-entries/${entryId}/submit`).set("Authorization", `Bearer ${adminToken}`);
  const approveRes = await request.patch(`/api/v1/journal-entries/${entryId}/approve`).set("Authorization", `Bearer ${acctToken}`);
  assert.strictEqual(approveRes.status, 200, JSON.stringify(approveRes.body));

  const postRes2 = await request.patch(`/api/v1/journal-entries/${entryId}/post`).set("Authorization", `Bearer ${acctToken}`);
  assert.strictEqual(postRes2.status, 409, "posting to closed period should be rejected");
});

test("teardown: close server and database", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
