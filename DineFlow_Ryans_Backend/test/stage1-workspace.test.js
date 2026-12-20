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
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import AppError from "../src/utils/AppError.js";

let mongod;
let server;
let request;

const PASSWORD = "StrongPass123!";
const baseUser = (overrides) => ({
  name: "Test User",
  email: `user${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  isVerified: true,
  ...overrides,
});

const createUser = async (overrides) => {
  const u = await User.create(baseUser(overrides));
  return u;
};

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
});

test("WORKSPACE: admin gets full menu, all permissions, employee context", async () => {
  const user = await createUser({ role: "admin", name: "Admin One" });
  const token = await loginAs(user);
  const res = await request
    .get("/api/v1/me/workspace")
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, res.body.message);
  const data = res.body.data;
  assert.ok(data.employee, "employee context missing");
  assert.strictEqual(data.employee.role, "admin");
  assert.ok(Array.isArray(data.menu), "menu missing");
  assert.ok(Array.isArray(data.permissions), "permissions missing");
  assert.ok(data.homeRoute, "home route missing");
  assert.ok(data.permissions.includes("product.create"), "admin missing product.create");
  assert.ok(data.permissions.includes("finance.manage"), "admin missing finance.manage");
  assert.ok(data.permissions.includes("employee.manage"), "admin missing employee.manage");
  assert.ok(data.permissions.includes("audit.view"), "admin missing audit.view");
  assert.ok(data.menu.some((m) => m.route === "/staff/audit-log"), "audit log menu missing");
  assert.ok(data.menu.some((m) => m.route === "/staff/payroll"), "payroll menu missing for admin");
  assert.ok(data.menu.some((m) => m.route === "/staff/purchase-orders"), "purchase orders menu missing for admin");
});

test("WORKSPACE: warehouse-operator gets minimal menu, no finance/settings permissions", async () => {
  const user = await createUser({ role: "warehouse-operator", name: "Op One" });
  const token = await loginAs(user);
  const res = await request
    .get("/api/v1/me/workspace")
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, res.body.message);
  const data = res.body.data;
  assert.strictEqual(data.employee.role, "warehouse-operator");
  assert.ok(!data.permissions.includes("finance.manage"), "operator should not have finance.manage");
  assert.ok(!data.permissions.includes("settings.manage"), "operator should not have settings.manage");
  assert.ok(data.permissions.includes("inventory.view"), "operator missing inventory.view");
  assert.ok(data.permissions.includes("inventory.receive"), "operator missing inventory.receive");
  assert.ok(data.menu.some((m) => m.route === "/staff/pick-list"), "pick-list menu missing");
  assert.ok(
    data.menu.some((m) => m.label === "GRNs / Receiving" && m.route === "/staff/grns"),
    "GRNs / Receiving menu missing for operator"
  );
  assert.ok(!data.menu.some((m) => m.route === "/staff/finance"), "finance menu should not appear for operator");
  assert.ok(!data.menu.some((m) => m.route === "/staff/payroll"), "payroll menu should not appear for operator");
});

test("WORKSPACE: warehouse manager sees GRNs / Receiving", async () => {
  const { getWorkspace, invalidateWorkspace } = await import("../src/EmployeeService&controller/workspaceService.js");
  const user = await createUser({ role: "warehouse-manager", name: "Warehouse Manager" });
  const workspace = await getWorkspace(user);

  assert.ok(workspace.permissions.includes("inventory.receive"));
  assert.ok(workspace.menu.some((item) => item.label === "GRNs / Receiving" && item.route === "/staff/grns"));
  invalidateWorkspace(user._id);
});

test("WORKSPACE: requested menus are visible to their intended roles", async () => {
  const cases = [
    { role: "warehouse-manager", label: "Shipments", route: "/staff/shipments", permission: "shipment.assign" },
    { role: "operations-manager", label: "Dispatch Assignment", route: "/staff/dispatch-assignments", permission: "work.assign" },
    { role: "delivery-coordinator", label: "Dispatch Queue", route: "/staff/dispatch", permission: "shipment.manage" },
    { role: "customer-support-agent", label: "Support Tickets", route: "/staff/support-tickets", permission: "ticket.view" },
    { role: "customer-support-agent", label: "Warranty Claims", route: "/staff/warranty-claims", permission: "warranty.view" },
    { role: "marketing-manager", label: "Coupons", route: "/staff/coupons", permission: "coupon.view" },
    { role: "accountant", label: "Refunds to Pay", route: "/staff/refunds", permission: "refund.pay" },
    { role: "branch-manager", label: "Purchase Orders", route: "/staff/purchase-orders", permission: "purchase.view" },
  ];

  const workspaceByRole = new Map();
  for (const { role } of cases) {
    if (workspaceByRole.has(role)) continue;
    const user = await createUser({ role, name: role });
    const token = await loginAs(user);
    const res = await request.get("/api/v1/me/workspace").set("Authorization", `Bearer ${token}`);
    assert.strictEqual(res.status, 200, `${role} workspace failed: ${res.body.message}`);
    workspaceByRole.set(role, res.body.data);
  }

  for (const { role, label, route, permission } of cases) {
    const workspace = workspaceByRole.get(role);
    assert.ok(workspace.permissions.includes(permission), `${role} missing ${permission}`);
    assert.ok(
      workspace.menu.some((item) => item.label === label && item.route === route),
      `${role} menu missing ${label} at ${route}`
    );
  }
});

test("WORKSPACE: business owner can access purchase orders", async () => {
  const { getWorkspace, invalidateWorkspace } = await import("../src/EmployeeService&controller/workspaceService.js");
  const owner = await createUser({
    role: "business-owner",
    company: new mongoose.Types.ObjectId(),
    name: "Purchase Approver",
  });
  const workspace = await getWorkspace(owner);

  assert.ok(workspace.menu.some((item) => item.route === "/staff/purchase-orders"));
  invalidateWorkspace(owner._id);
});

test("PERMISSIONS: Marketing Manager can view coupons but cannot manage them", async () => {
  const user = await createUser({ role: "marketing-manager", name: "Marketing Manager" });
  const token = await loginAs(user);

  const list = await request.get("/api/v1/coupons").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(list.status, 200, list.body.message);

  const create = await request.post("/api/v1/coupons").set("Authorization", `Bearer ${token}`).send({});
  assert.strictEqual(create.status, 403);
});

test("WORKSPACE: customer (role user) cannot access staff workspace (403)", async () => {
  const user = await createUser({ role: "user", name: "Cust One" });
  const token = await loginAs(user);
  const res = await request
    .get("/api/v1/me/workspace")
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 403, `expected 403, got ${res.status}`);
});

test("WORKSPACE: unauthenticated request rejected (401)", async () => {
  const res = await request.get("/api/v1/me/workspace");
  assert.strictEqual(res.status, 401);
});

test("PERMISSIONS: warehouse operator cannot access finance reports (403)", async () => {
  const user = await createUser({ role: "warehouse-operator", name: "Op Two" });
  const token = await loginAs(user);
  const res = await request
    .get("/api/v1/finance/sales")
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 403, `expected 403, got ${res.status}`);
});

test("PERMISSIONS: Branch Manager can load the Expenses sidebar page", async () => {
  const user = await createUser({ role: "branch-manager", name: "Expense Viewer" });
  const token = await loginAs(user);
  const res = await request.get("/api/v1/expenses").set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200, res.body.message);
  assert.ok(Array.isArray(res.body.data.items));
});

test("PERMISSIONS: admin can access finance reports (200)", async () => {
  const user = await createUser({ role: "admin", name: "Admin Two" });
  const token = await loginAs(user);
  const res = await request
    .get("/api/v1/finance/sales")
    .set("Authorization", `Bearer ${token}`);
  assert.ok(res.status === 200 || res.status === 204, `expected success for admin finance, got ${res.status}: ${res.body.message}`);
});

test("DATA: cost price is REQUIRED before product approval", async () => {
  const admin = await createUser({ role: "admin", name: "Admin Three" });
  const token = await loginAs(admin);
  console.log("Connection state:", mongoose.connection.readyState);

  const brand = await Brand.create({ name: `Test Brand ${Date.now()}`, slug: "test-brand-" + Date.now(), isActive: true });
  console.log("Brand created:", brand._id);
  const category = await Category.create({ name: `Test Category ${Date.now()}`, slug: "test-category-" + Date.now(), isActive: true });
  console.log("Category created:", category._id);

  const product = await Product.create({
    name: "Cost-Enforcement Product",
    slug: "cost-enforcement-" + Date.now(),
    sku: "CE-" + Date.now(),
    price: 10000,
    purchaseCost: 0,
    brand: brand._id,
    category: category._id,
    status: "pending-approval",
    isActive: true,
  });
  console.log("Product created:", product._id);

  // Approve without cost price -> 400
  const noCost = await request
    .post(`/api/v1/products/${product._id}/approve`)
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(noCost.status, 400, `expected 400 without cost, got ${noCost.status}: ${noCost.body.message}`);

  // Set cost price and approve -> 200
  await Product.findByIdAndUpdate(product._id, { purchaseCost: 6000 });
  const withCost = await request
    .post(`/api/v1/products/${product._id}/approve`)
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(withCost.status, 200, `expected 200 with cost, got ${withCost.status}: ${withCost.body.message}`);
});

test("teardown: close server and database", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
