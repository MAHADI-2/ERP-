import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";

// Enforces the MONGO_URL_TEST guard (set and != MONGO_URL) before anything
// connects. The actual connection below uses MongoMemoryServer (in-memory)
// because MONGO_URL_TEST points at a local replica set that is not running in
// this environment; see test/helpers/testDb.js.
import "../test/helpers/testDb.js";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Warehouse from "../src/model/Warehouse.js";
import Order from "../src/model/Order.js";

let mongod;
let server;
let request;

const PASSWORD = "StrongPass123!";

const baseUser = (overrides) => ({
  name: "Test User",
  email: `user${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  role: "user",
  isVerified: true,
  status: "active",
  isBlocked: false,
  ...overrides,
});

const createUser = async (overrides) => User.create(baseUser(overrides));

const loginAs = async (user) => {
  const res = await request
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const assertDashboardOk = async (token, role) => {
  const res = await request.get("/api/v1/staff/dashboard").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, `${role} dashboard expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.ok(res.body && res.body.data, `${role} dashboard payload missing`);
};

const assertWorkspaceOk = async (token, role) => {
  const res = await request.get("/api/v1/me/workspace").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, `${role} workspace expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.data && res.body.data.menu, `${role} workspace menu missing`);
  assert.ok(Array.isArray(res.body.data.menu), `${role} workspace menu must be an array`);
  assert.ok(res.body.data.menu.length > 0, `${role} should have at least one permitted menu item`);
  return res.body.data;
};

test("setup: connect to in-memory MongoDB and start test server", async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);
});

test("Super Admin: 200 on /api/v1/staff/dashboard and a full workspace menu", async () => {
  const user = await createUser({ role: "admin", name: "Super Admin" });
  const token = await loginAs(user);

  await assertDashboardOk(token, "admin");

  const data = await assertWorkspaceOk(token, "admin");
  assert.strictEqual(data.employee.role, "admin");
  assert.ok(data.menu.length > 10, `admin menu should be full, got ${data.menu.length} items`);
  assert.ok(data.menu.some((m) => m.route === "/staff/audit-log"), "admin menu missing audit-log");
  assert.ok(data.permissions.includes("employee.manage"), "admin missing employee.manage");
  assert.ok(data.permissions.includes("finance.manage"), "admin missing finance.manage");
  assert.ok(data.permissions.includes("audit.view"), "admin missing audit.view");
});

test("Staff roles: 200 on their own dashboard (/api/v1/staff/dashboard) and workspace", async () => {
  // Every role below holds reports.view, so /api/v1/staff/dashboard is its own dashboard.
  const roles = [
    "business-owner", "branch-manager", "operations-manager", "product-manager",
    "procurement-manager", "warehouse-manager", "marketing-manager", "accountant",
  ];
  for (const role of roles) {
    const user = await createUser({ role, name: role });
    const token = await loginAs(user);
    await assertDashboardOk(token, role);
    await assertWorkspaceOk(token, role);
  }
});

test("Legacy OPERATIONS_MANAGER spelling receives its canonical workspace", async () => {
  const { getWorkspace, invalidateWorkspace } = await import("../src/EmployeeService&controller/workspaceService.js");
  const user = new User({ role: "OPERATIONS_MANAGER", name: "Legacy Operations Manager" });

  const workspace = await getWorkspace(user);

  assert.strictEqual(workspace.employee.role, "operations-manager");
  assert.ok(workspace.permissions.includes("reports.view"));
  assert.ok(workspace.menu.some((item) => item.route === "/staff/dashboard"));
  assert.ok(workspace.menu.some((item) => item.route === "/staff/orders"));
  invalidateWorkspace(user._id);
});

test("Operations Manager sees pending orders in its branch dashboard", async () => {
  const company = await Company.create({ name: "Ops Dashboard Co", code: "ODC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  const division = await Division.create({ name: "Ops Division", code: "OD", isActive: true });
  const district = await District.create({ name: "Ops District", code: "ODS", division: division._id, isActive: true });
  const branch = await Branch.create({
    company: company._id,
    name: "Ops Branch",
    code: "OPS-BR",
    address: { division: division._id, district: district._id, city: "Dhaka" },
    isActive: true,
  });
  const warehouse = await Warehouse.create({
    company: company._id,
    branch: branch._id,
    name: "Ops Warehouse",
    code: "OPS-WH",
    division: division._id,
    district: district._id,
    address: "Dhaka",
    isActive: true,
  });
  const operationsManager = await createUser({ role: "operations-manager", company: company._id, branch: branch._id, name: "Ops Manager" });
  const customer = await createUser({ role: "user", company: company._id, name: "Order Customer" });
  await Order.create({
    orderNumber: "OPS-DASH-PENDING-1",
    company: company._id,
    user: customer._id,
    warehouse: warehouse._id,
    orderStatus: "processing",
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    shippingAddress: { name: customer.name, phone: customer.phone, address: "House 1", city: "Dhaka" },
    items: [],
    subtotal: 100,
    total: 100,
  });

  const { getStaffDashboard } = await import("../src/DashboardService&controller/dashboardService.js");
  const dashboard = await getStaffDashboard(operationsManager);

  assert.strictEqual(dashboard.totals.pendingOrders, 1);
  assert.strictEqual(dashboard.kpis.pendingOrders.value, 1);
  assert.strictEqual(dashboard.scope.assignmentRequired, false);
  assert.ok(dashboard.workQueue.some((item) => item.label === "Orders to process" && item.action === "1 active order"));
});

test("Comprehensive dashboard reports missing regional assignment instead of showing zero data", async () => {
  const { getComprehensiveDashboard } = await import("../src/DashboardService&controller/dashboardService.js");
  const operationsManager = await createUser({ role: "operations-manager", name: "Unassigned Ops Manager" });

  const dashboard = await getComprehensiveDashboard({}, operationsManager);

  assert.match(dashboard.restricted, /No warehouse regions assigned/);
});

test("Roles without reports.view: 200 on workspace, 403 on /api/v1/staff/dashboard", async () => {
  const roles = ["warehouse-operator", "sales-representative", "customer-support-agent", "delivery-coordinator"];
  for (const role of roles) {
    const user = await createUser({ role, name: role });
    const token = await loginAs(user);
    await assertWorkspaceOk(token, role);
    const res = await request.get("/api/v1/staff/dashboard").set("Authorization", `Bearer ${token}`);
    assert.strictEqual(res.status, 403, `${role} dashboard expected 403 (no reports.view), got ${res.status}`);
  }
});

test("Cross-role 403: a role cannot reach staff endpoints outside its permissions", async () => {
  const cases = [
    { role: "customer-support-agent", path: "/api/v1/staff/payments", missing: "finance.view" },
    { role: "delivery-coordinator", path: "/api/v1/staff/period-close", missing: "finance.view" },
    { role: "sales-representative", path: "/api/v1/staff/dashboard", missing: "reports.view" },
    { role: "warehouse-operator", path: "/api/v1/staff/dashboard", missing: "reports.view" },
  ];
  for (const { role, path, missing } of cases) {
    const user = await createUser({ role, name: role });
    const token = await loginAs(user);
    const res = await request.get(path).set("Authorization", `Bearer ${token}`);
    assert.strictEqual(res.status, 403, `${role} on ${path} expected 403 (no ${missing}), got ${res.status}`);
  }
});

test("Customer: 403 on both /api/v1/staff/dashboard and /api/v1/me/workspace", async () => {
  const user = await createUser({ role: "user", name: "Customer" });
  const token = await loginAs(user);

  const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(dash.status, 403, `customer dashboard expected 403, got ${dash.status}`);

  const ws = await request.get("/api/v1/me/workspace").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(ws.status, 403, `customer workspace expected 403, got ${ws.status}`);
});

test("Unauthenticated: 401 on staff dashboard and workspace", async () => {
  const dash = await request.get("/api/v1/staff/dashboard");
  assert.strictEqual(dash.status, 401);
  const ws = await request.get("/api/v1/me/workspace");
  assert.strictEqual(ws.status, 401);
});

test("teardown: close server and database", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
