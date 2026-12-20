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

import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Order from "../src/model/Order.js";
import Product from "../src/model/Product.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import Shipment from "../src/model/Shipment.js";
import Inventory from "../src/model/Inventory.js";
import Supplier from "../src/model/Supplier.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let company, branchA, branchB, division, district, warehouseA, warehouseB;
let branchMgrA, branchMgrB;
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
  await EmployeeAssignment.create({ employee: user._id, role, warehouse: wh._id, activeFrom: new Date(), isActive: true, createdBy: branchMgrA._id });
};

test("BS-SETUP: connect and seed cross-branch data", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  company = await Company.create({ name: "BS Co", code: "BSC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BRA", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BRB", city: "Chattogram", division: division._id, district: district._id, address: { city: "Chattogram", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "WH-A", code: "WHA", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "WH-B", code: "WHB", division: division._id, district: district._id, address: "Chattogram", isActive: true });

  branchMgrA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "BM A" });
  branchMgrB = await createUser({ role: "branch-manager", company: company._id, branch: branchB._id, name: "BM B" });
  await assignWarehouse(branchMgrA, warehouseA, "branch-manager");
  await assignWarehouse(branchMgrB, warehouseB, "branch-manager");

  tokens["branch-manager-a"] = await loginAs(branchMgrA);
  tokens["branch-manager-b"] = await loginAs(branchMgrB);

  const brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  const category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  const product = await Product.create({
    name: "Test Product", slug: "test-product", sku: "TP-BS-001", brand: brand._id, category: category._id,
    price: 1000, purchaseCost: 600, stock: 100, minStockThreshold: 5, isActive: true,
  });
  const supplier = await Supplier.create({ name: "Test Supplier", companyName: "Test Supplier Co", contactPerson: "T S", phone: "+8801700000000", email: "sup@example.com", isActive: true });

  const orderA = await Order.create({
    orderNumber: "ORD-BS-A-001", user: branchMgrA._id, company: company._id, warehouse: warehouseA._id,
    paymentMethod: "COD", paymentStatus: "collected", orderStatus: "delivered",
    items: [{ product: product._id, name: "Test Product", sku: "TP-BS-001", price: 1000, purchaseCost: 600, qty: 1 }],
    subtotal: 1000, discount: 0, shippingFee: 0, total: 1000,
    shippingAddress: { name: "Buyer A", email: "a@example.com", phone: "+8801700000001", address: "Dhaka", city: "Dhaka" },
  });
  const orderB = await Order.create({
    orderNumber: "ORD-BS-B-001", user: branchMgrB._id, company: company._id, warehouse: warehouseB._id,
    paymentMethod: "COD", paymentStatus: "collected", orderStatus: "delivered",
    items: [{ product: product._id, name: "Test Product", sku: "TP-BS-001", price: 1000, purchaseCost: 600, qty: 1 }],
    subtotal: 1000, discount: 0, shippingFee: 0, total: 1000,
    shippingAddress: { name: "Buyer B", email: "b@example.com", phone: "+8801700000002", address: "Chattogram", city: "Chattogram" },
  });

  await Inventory.create({ product: product._id, warehouse: warehouseA._id, physicalStock: 50, reservedStock: 0, inTransitStock: 0, damagedStock: 0 });
  await Inventory.create({ product: product._id, warehouse: warehouseB._id, physicalStock: 50, reservedStock: 0, inTransitStock: 0, damagedStock: 0 });

  await PurchaseOrder.create({
    poNumber: "PO-BS-A-001", supplier: supplier._id, supplierName: "Test Supplier", company: company._id, destinationWarehouse: warehouseA._id, status: "approved",
    items: [{ product: product._id, name: "Test Product", sku: "TP-BS-001", orderedQuantity: 1, unitPurchaseCost: 600 }],
    subtotal: 1000, totalPurchaseAmount: 1000, createdBy: branchMgrA._id,
  });
  await PurchaseOrder.create({
    poNumber: "PO-BS-B-001", supplier: supplier._id, supplierName: "Test Supplier", company: company._id, destinationWarehouse: warehouseB._id, status: "approved",
    items: [{ product: product._id, name: "Test Product", sku: "TP-BS-001", orderedQuantity: 1, unitPurchaseCost: 600 }],
    subtotal: 1000, totalPurchaseAmount: 1000, createdBy: branchMgrB._id,
  });

  await Shipment.create({
    shipmentNumber: "SHIP-BS-A-001", order: orderA._id, orderNumber: "ORD-BS-A-001", company: company._id, warehouse: warehouseA._id,
    status: "booked", createdBy: branchMgrA._id,
  });
  await Shipment.create({
    shipmentNumber: "SHIP-BS-B-001", order: orderB._id, orderNumber: "ORD-BS-B-001", company: company._id, warehouse: warehouseB._id,
    status: "booked", createdBy: branchMgrB._id,
  });
});

test("BS-T1: Branch manager A cannot read branch B orders", async () => {
  const res = await request.get("/api/v1/orders/admin/all")
    .set("Authorization", `Bearer ${tokens["branch-manager-a"]}`);
  assert.strictEqual(res.status, 200, `orders list failed: ${JSON.stringify(res.body)}`);
  const orderNumbers = (res.body.orders || []).map((o) => o.orderNumber);
  assert.ok(orderNumbers.includes("ORD-BS-A-001"), "BM A should see own branch order A");
  assert.ok(!orderNumbers.includes("ORD-BS-B-001"), "BM A must NOT see branch B order B");
});

test("BS-T2: Branch manager B cannot read branch A orders", async () => {
  const res = await request.get("/api/v1/orders/admin/all")
    .set("Authorization", `Bearer ${tokens["branch-manager-b"]}`);
  assert.strictEqual(res.status, 200);
  const orderNumbers = (res.body.orders || []).map((o) => o.orderNumber);
  assert.ok(orderNumbers.includes("ORD-BS-B-001"), "BM B should see own branch order B");
  assert.ok(!orderNumbers.includes("ORD-BS-A-001"), "BM B must NOT see branch A order A");
});

test("BS-T3: Branch manager A cannot read branch B inventory", async () => {
  const res = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${tokens["branch-manager-a"]}`);
  assert.strictEqual(res.status, 200);
  const whIds = (res.body.data.items || []).map((i) => String(i.warehouse && i.warehouse._id ? i.warehouse._id : i.warehouse));
  assert.ok(whIds.includes(String(warehouseA._id)), "BM A should see warehouse A inventory");
  assert.ok(!whIds.includes(String(warehouseB._id)), "BM A must NOT see warehouse B inventory");
});

test("BS-T3A: Branch Manager without assignment sees only own branch stock and Owner sees company stock", async () => {
  const branchOnlyManager = await createUser({
    role: "branch-manager",
    company: company._id,
    branch: branchA._id,
    name: "Branch-only manager",
  });
  const branchOnlyToken = await loginAs(branchOnlyManager);
  const branchInventory = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${branchOnlyToken}`);
  assert.equal(branchInventory.status, 200, JSON.stringify(branchInventory.body));
  const branchWarehouseIds = (branchInventory.body.data.items || [])
    .map((item) => String(item.warehouse?._id || item.warehouse));
  assert.ok(branchWarehouseIds.includes(String(warehouseA._id)));
  assert.ok(!branchWarehouseIds.includes(String(warehouseB._id)));

  const owner = await createUser({ role: "business-owner", company: company._id, name: "Unassigned owner" });
  const ownerToken = await loginAs(owner);
  const ownerInventory = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${ownerToken}`);
  assert.equal(ownerInventory.status, 200, JSON.stringify(ownerInventory.body));
  const ownerWarehouseIds = (ownerInventory.body.data.items || [])
    .map((item) => String(item.warehouse?._id || item.warehouse));
  assert.ok(ownerWarehouseIds.includes(String(warehouseA._id)));
  assert.ok(ownerWarehouseIds.includes(String(warehouseB._id)));
});

test("BS-T3B: Branch Manager retains branch inventory access when an old assignment has expired", async () => {
  const branchManager = await createUser({
    role: "branch-manager",
    company: company._id,
    branch: branchA._id,
    name: "Branch manager with expired assignment",
  });
  await EmployeeAssignment.create({
    employee: branchManager._id,
    role: "branch-manager",
    branch: branchA._id,
    warehouse: warehouseA._id,
    activeFrom: new Date(Date.now() - 60_000),
    activeTo: new Date(Date.now() - 30_000),
    isActive: false,
    createdBy: branchMgrA._id,
  });
  const token = await loginAs(branchManager);
  const response = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${token}`);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  const warehouseIds = response.body.data.items
    .map((item) => String(item.warehouse?._id || item.warehouse));
  assert.ok(warehouseIds.includes(String(warehouseA._id)));
  assert.ok(!warehouseIds.includes(String(warehouseB._id)));
});

test("BS-T4: Branch manager A cannot read branch B purchase orders", async () => {
  const res = await request.get("/api/v1/purchase-orders")
    .set("Authorization", `Bearer ${tokens["branch-manager-a"]}`);
  assert.strictEqual(res.status, 200);
  const pos = (res.body.data.items || []);
  const poNumbers = pos.map((p) => p.poNumber);
  assert.ok(poNumbers.includes("PO-BS-A-001"), "BM A should see own branch PO A");
  assert.ok(!poNumbers.includes("PO-BS-B-001"), "BM A must NOT see branch B PO B");
});

test("BS-T5: Branch manager A cannot read branch B shipments", async () => {
  const res = await request.get("/api/v1/shipments")
    .set("Authorization", `Bearer ${tokens["branch-manager-a"]}`);
  assert.strictEqual(res.status, 200);
  const shipments = (res.body.data.items || []);
  const numbers = shipments.map((s) => s.shipmentNumber);
  assert.ok(numbers.includes("SHIP-BS-A-001"), "BM A should see own branch shipment A");
  assert.ok(!numbers.includes("SHIP-BS-B-001"), "BM A must NOT see branch B shipment B");
});

test("BS-TEARDOWN: close server and disconnect", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
