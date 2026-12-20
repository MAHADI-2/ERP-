import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";

// Enforces the MONGO_URL_TEST guard (set and != MONGO_URL) before anything
// connects. The actual connection below uses a ready in-memory replica set;
// see test/helpers/memoryMongo.js.
import "../test/helpers/testDb.js";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Warehouse from "../src/model/Warehouse.js";
import Order from "../src/model/Order.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Expense from "../src/model/Expense.js";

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
  mongod = await connectTestMongo(mongoose);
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

test("Business Owner login assigns the unique active Ecom company", async () => {
  const defaultCompany = await Company.create({ name: "Ecom", isActive: true });
  const user = await createUser({ role: "business-owner", name: "Company Owner" });
  const login = await request
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: PASSWORD });

  assert.strictEqual(login.status, 200, JSON.stringify(login.body));
  assert.strictEqual(login.body.data.user.role, "business-owner");
  assert.strictEqual(String(login.body.data.user.company), String(defaultCompany._id));
  assert.strictEqual(String((await User.findById(user._id)).company), String(defaultCompany._id));

  const workspace = await assertWorkspaceOk(login.body.data.token, "business-owner");
  assert.ok(workspace.menu.some((item) => item.route === "/staff/dashboard"));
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

test("role workspaces expose their permitted support, delivery, coupon, refund, and dashboard pages", async () => {
  const { getWorkspace, invalidateWorkspace } = await import("../src/EmployeeService&controller/workspaceService.js");
  const expectations = [
    { role: "warehouse-operator", routes: ["/staff/dashboard"] },
    { role: "customer-support-agent", routes: ["/staff/dashboard", "/staff/support-tickets", "/staff/warranty-claims"] },
    { role: "delivery-coordinator", routes: ["/staff/dashboard", "/staff/dispatch"] },
    { role: "sales-representative", routes: ["/staff/dashboard", "/staff/coupons"] },
    { role: "accountant", routes: ["/staff/refunds"] },
  ];

  for (const { role, routes } of expectations) {
    const user = await createUser({ role, name: role });
    const workspace = await getWorkspace(user);
    for (const route of routes) {
      assert.ok(workspace.menu.some((item) => item.route === route), `${role} menu missing ${route}`);
    }
    invalidateWorkspace(user._id);
  }
});

test("owner and Super Admin dashboard counts come from company and live employee records", async () => {
  const { getStaffDashboard } = await import("../src/DashboardService&controller/dashboardService.js");
  const company = await Company.create({ name: `Dashboard Co ${Date.now()}`, isActive: true });
  const divisionId = new mongoose.Types.ObjectId();
  const districtId = new mongoose.Types.ObjectId();
  const branch = await Branch.create({
    company: company._id,
    name: "Dashboard Branch",
    code: `DB-${Date.now()}`,
    address: { division: divisionId, district: districtId, city: "Dhaka" },
    isActive: true,
  });
  await Warehouse.create({
    company: company._id,
    branch: branch._id,
    name: "Dashboard Warehouse",
    code: `DW-${Date.now()}`,
    division: divisionId,
    district: districtId,
    address: "Dhaka",
    isActive: true,
  });
  const owner = await createUser({ role: "business-owner", company: company._id });
  await createUser({ role: "branch-manager", company: company._id });
  const assignmentOnlyStaff = await createUser({ role: "warehouse-operator" });
  await EmployeeAssignment.create({
    employee: assignmentOnlyStaff._id,
    role: "warehouse-operator",
    branch: branch._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: owner._id,
  });

  const ownerDashboard = await getStaffDashboard(owner);
  assert.equal(ownerDashboard.kpis.employees.value, 3);

  const suspendedStaff = await createUser({ role: "sales-representative", status: "suspended" });
  const superAdmin = await createUser({ role: "admin" });
  await Expense.create({
    company: company._id,
    category: "Rent",
    amount: 12500,
    date: new Date(),
    authorizedBy: superAdmin._id,
    status: "approved",
  });
  await Expense.create({
    company: company._id,
    category: "Utilities",
    amount: 2500,
    date: new Date(),
    authorizedBy: superAdmin._id,
    status: "pending-approval",
  });
  const adminDashboard = await getStaffDashboard(superAdmin);
  assert.equal(adminDashboard.kpis.branches.value, await Branch.countDocuments({ isActive: true }));
  assert.equal(adminDashboard.kpis.warehouses.value, await Warehouse.countDocuments({ isActive: true }));
  assert.ok(adminDashboard.kpis.totalExpenses.value >= 12500);
  assert.ok(adminDashboard.kpis.pendingExpenses.value >= 1);
  assert.equal(adminDashboard.kpis.suspended.value, await User.countDocuments({
    role: { $in: ["admin", "business-owner", "branch-manager", "operations-manager", "product-manager", "procurement-manager", "warehouse-manager", "warehouse-operator", "marketing-manager", "sales-representative", "customer-support-agent", "delivery-coordinator", "accountant"] },
    status: "suspended",
  }));
  assert.ok(await User.exists({ _id: suspendedStaff._id }));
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

test("Warehouse, sales, support, and delivery roles can access their dashboard", async () => {
  const roles = ["warehouse-operator", "sales-representative", "customer-support-agent", "delivery-coordinator"];
  for (const role of roles) {
    const user = await createUser({ role, name: role });
    const token = await loginAs(user);
    const workspace = await assertWorkspaceOk(token, role);
    assert.ok(workspace.menu.some((item) => item.route === "/staff/dashboard"));
    const res = await request.get("/api/v1/staff/dashboard").set("Authorization", `Bearer ${token}`);
    assert.strictEqual(res.status, 200, `${role} dashboard expected 200, got ${res.status}`);
  }
});

test("Cross-role 403: a role cannot reach staff endpoints outside its permissions", async () => {
  const cases = [
    { role: "customer-support-agent", path: "/api/v1/staff/payments", missing: "finance.view" },
    { role: "delivery-coordinator", path: "/api/v1/staff/period-close", missing: "finance.view" },
    { role: "sales-representative", path: "/api/v1/settings", missing: "settings.view" },
    { role: "warehouse-operator", path: "/api/v1/coupons", missing: "coupon.view" },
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
