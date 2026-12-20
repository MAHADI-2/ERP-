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
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";
import { normalizeRole, isEmployeeRole, isOfficialEmployeeRole, isCustomerRole, isSuperAdminRole, isBusinessOwnerRole, EMPLOYEE_ROLES, OFFICIAL_EMPLOYEE_ROLES } from "../src/utils/employeeRoles.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import { assertWarehouseAccess, employeeWarehouseFilter, getAssignedWarehouseIds } from "../src/utils/employeeRegionAccess.js";

let mongod;
let server;
let request;
let company;
let branchA;
let branchB;
let division;
let district;
let warehouseA;
let warehouseB;
let adminUser;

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

const runMiddleware = (role, permission) => {
  const middleware = requirePermission(permission);
  const user = { role, isBlocked: false, allRoles: () => [role] };
  const req = { user };
  let nextCalledWithError = false;
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, (err) => {
    nextCalled = true;
    if (err) nextCalledWithError = true;
  });
  return { nextCalled, nextCalledWithError };
};

test("setup: connect to MongoDB and start test server", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "RBAC Co", code: "RC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BR-B", city: "Chattogram", division: division._id, district: district._id, address: { city: "Chattogram", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "Warehouse B", code: "WH-B", division: division._id, district: district._id, address: "Chattogram", isActive: true });
  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
});

// ---------- Role normalization (unit) ----------
test("RP-1: official employee roles are all recognized and customer is not an employee", () => {
  assert.strictEqual(OFFICIAL_EMPLOYEE_ROLES.length, 13);
  assert.strictEqual(EMPLOYEE_ROLES.length, 13);
  for (const r of OFFICIAL_EMPLOYEE_ROLES) {
    assert.ok(isEmployeeRole(r), `${r} should be an employee role`);
    assert.ok(isOfficialEmployeeRole(r), `${r} should be an official employee role`);
    assert.ok(!isCustomerRole(r), `${r} should not be a customer role`);
  }
  assert.ok(isEmployeeRole("admin"), "admin (SUPER_ADMIN) is an employee role");
  assert.ok(isCustomerRole("user"), "user is the customer role");
  assert.ok(!isEmployeeRole("user"), "customer is not an employee role");
});

test("RP-2: role normalization accepts kebab-case and tolerant spellings", () => {
  assert.strictEqual(normalizeRole("business-owner"), "business-owner");
  assert.strictEqual(normalizeRole("BUSINESS-OWNER"), "business-owner");
  assert.strictEqual(normalizeRole("WAREHOUSE-MANAGER"), "warehouse-manager");
  for (const role of OFFICIAL_EMPLOYEE_ROLES) {
    assert.strictEqual(
      normalizeRole(role.replace(/-/g, "_").toUpperCase()),
      role,
      `${role} should accept its legacy UPPER_SNAKE_CASE spelling`
    );
  }
  assert.strictEqual(normalizeRole("SUPER_ADMIN"), "admin");
  assert.strictEqual(normalizeRole("manager"), null);
  assert.strictEqual(normalizeRole("sr"), null);
  assert.strictEqual(normalizeRole("marketing"), null);
  assert.strictEqual(normalizeRole("user"), "user");
  assert.strictEqual(normalizeRole("not-a-role"), null);
  assert.strictEqual(normalizeRole(undefined), null);
  assert.strictEqual(normalizeRole(""), null);
});

test("RP-2A: User employee check accepts normalized administrator role spellings", () => {
  for (const role of ["SUPER_ADMIN", "ADMIN", "admin"]) {
    const user = new User({ role });
    assert.ok(user.isEmployee(), `${role} should be recognized as an employee`);
  }
});

test("RP-3: super admin / business owner role helpers", () => {
  assert.ok(isSuperAdminRole("admin"));
  assert.ok(!isSuperAdminRole("business-owner"));
  assert.ok(isBusinessOwnerRole("business-owner"));
  assert.ok(!isBusinessOwnerRole("admin"));
});

// ---------- Permission matrix: all 13 roles + customer ----------
const PERM_CASES = [
  ["admin", "employee.manage", true],
  ["admin", "finance.manage", true],
  ["admin", "finance.view", true],
  ["admin", "product.create", true],
  ["admin", "refund.complete", true],
  ["business-owner", "employee.manage", false],
  ["business-owner", "employee.invite", true],
  ["business-owner", "finance.manage", false],
  ["business-owner", "finance.view", true],
  ["business-owner", "expense.manage", true],
  ["business-owner", "settings.manage", true],
  ["business-owner", "product.approve", true],
  ["business-owner", "product.create", false],
  ["branch-manager", "employee.manage", false],
  ["branch-manager", "employee.invite", true],
  ["branch-manager", "team.manage", true],
  ["branch-manager", "purchase.approve", true],
  ["branch-manager", "finance.manage", false],
  ["branch-manager", "finance.view", true],
  ["operations-manager", "shipment.assign", true],
  ["operations-manager", "finance.view", false],
  ["operations-manager", "finance.manage", false],
  ["operations-manager", "employee.manage", false],
  ["product-manager", "product.create", true],
  ["product-manager", "product.approve", false],
  ["product-manager", "product.publish", true],
  ["product-manager", "finance.view", false],
  ["product-manager", "finance.manage", false],
  ["procurement-manager", "purchase.create", true],
  ["procurement-manager", "purchase.approve", true],
  ["procurement-manager", "supplier.manage", true],
  ["procurement-manager", "finance.manage", false],
  ["procurement-manager", "finance.view", false],
  ["warehouse-manager", "inventory.receive", true],
  ["warehouse-manager", "shipment.assign", true],
  ["warehouse-manager", "finance.view", false],
  ["warehouse-manager", "finance.manage", false],
  ["warehouse-manager", "employee.manage", false],
  ["warehouse-operator", "inventory.receive", true],
  ["warehouse-operator", "shipment.assign", false],
  ["warehouse-operator", "employee.manage", false],
  ["warehouse-operator", "finance.manage", false],
  ["sales-representative", "order.process", true],
  ["sales-representative", "customer.manage", true],
  ["sales-representative", "employee.manage", false],
  ["marketing-manager", "campaign.create", true],
  ["marketing-manager", "campaign.approve", false],
  ["marketing-manager", "finance.view", false],
  ["accountant", "payment.verify", true],
  ["accountant", "refund.complete", true],
  ["accountant", "refund.pay", true],
  ["accountant", "finance.manage", true],
  ["accountant", "finance.view", true],
  ["accountant", "employee.manage", false],
  ["customer-support-agent", "refund.request", true],
  ["customer-support-agent", "refund.approve", false],
  ["customer-support-agent", "refund.complete", false],
  ["delivery-coordinator", "shipment.assign", true],
  ["delivery-coordinator", "shipment.manage", true],
  ["delivery-coordinator", "shipment.view", true],
  ["delivery-coordinator", "cod.settle", true],
  ["delivery-coordinator", "finance.manage", false],
  ["user", "employee.manage", false],
  ["user", "order.process", false],
  ["user", "finance.view", false],
];

for (const [role, permission, allowed] of PERM_CASES) {
  test(`RP-PERM: ${role} ${allowed ? "may" : "may not"} ${permission}`, () => {
    const { nextCalled, nextCalledWithError } = runMiddleware(role, permission);
    assert.strictEqual(nextCalled, true, `next must be invoked for ${role}/${permission}`);
    if (allowed) {
      assert.strictEqual(nextCalledWithError, false, `${role} should be allowed ${permission}`);
    } else {
      assert.strictEqual(nextCalledWithError, true, `${role} should be denied ${permission}`);
    }
  });
}

test("RP-PERM: SUPER_ADMIN legacy spelling retains full permission bypass", () => {
  for (const role of ["admin", "SUPER_ADMIN", "super-admin"]) {
    const middleware = requirePermission("settings.manage");
    const user = { role, isBlocked: false, allRoles: () => [role] };
    let denied = false;
    middleware({ user }, { status: () => ({ json: () => {} }) }, (err) => { if (err) denied = true; });
    assert.strictEqual(denied, false, `${role} should retain full permission bypass`);
  }
});

test("RP-PERM: multi-role union grants direct-report invite permissions", () => {
  const { nextCalled, nextCalledWithError } = runMiddleware("warehouse-operator", "employee.invite");
  assert.strictEqual(nextCalledWithError, true, "warehouse-operator alone cannot invite");
  const middleware = requirePermission("product.create");
  const user = { role: "warehouse-operator", isBlocked: false, allRoles: () => ["warehouse-operator", "product-manager"] };
  let denied = false;
  middleware({ user }, { status: () => ({ json: () => {} }) }, (err) => { if (err) denied = true; });
  assert.strictEqual(denied, false, "multi-role union grants product.create");
  const inviteMiddleware = requirePermission("employee.invite");
  let inviteDenied = false;
  inviteMiddleware({ user: { role: "warehouse-operator", isBlocked: false, allRoles: () => ["warehouse-operator", "branch-manager"] } }, { status: () => ({ json: () => {} }) }, (err) => { inviteDenied = Boolean(err); });
  assert.strictEqual(inviteDenied, false, "branch-manager has scoped employee.invite");
});

test("RP-PERM: legacy OPERATIONS_MANAGER spelling receives matrix permissions", () => {
  const { nextCalled, nextCalledWithError } = runMiddleware("OPERATIONS_MANAGER", "reports.view");
  assert.strictEqual(nextCalled, true);
  assert.strictEqual(nextCalledWithError, false);
});

// ---------- DB-backed: User role methods ----------
test("RP-4: User model recognizes every official role as employee, user as customer", async () => {
  for (const role of OFFICIAL_EMPLOYEE_ROLES) {
    const u = await createUser({ role, company: company._id, name: `User ${role}` });
    assert.ok(u.isEmployee(), `${role}.isEmployee() should be true`);
    assert.ok(!u.isCustomer(), `${role}.isCustomer() should be false`);
  }
  const customer = await createUser({ role: "user", name: "Customer" });
  assert.ok(customer.isCustomer(), "user.isCustomer() should be true");
  assert.ok(!customer.isEmployee(), "user.isEmployee() should be false");
});

test("RP-4A: User role arrays identify employees and combine role permissions", async () => {
  const multiRole = await createUser({
    role: "warehouse-operator",
    roles: ["product-manager"],
    company: company._id,
    name: "Multi-role employee",
  });
  assert.ok(multiRole.isEmployee());
  assert.ok(multiRole.hasRole("product-manager"));
  assert.deepEqual(multiRole.allRoles(), ["warehouse-operator", "product-manager"]);
  const middleware = requirePermission("product.create");
  let denied = false;
  middleware({ user: multiRole }, { status: () => ({ json: () => {} }) }, (err) => { denied = Boolean(err); });
  assert.equal(denied, false);
});

test("RP-5: suspended employee cannot login", async () => {
  const suspended = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "Suspended", status: "suspended", isBlocked: true });
  const res = await request.post("/api/v1/auth/login").timeout(10000).send({ email: suspended.email, password: PASSWORD });
  assert.strictEqual(res.status, 403, `expected 403 for suspended employee, got ${res.status}`);
});

test("RP-6: customer cannot access employee routes", async () => {
  const customer = await createUser({ role: "user", name: "Customer C" });
  const token = await loginAs(customer);
  const res = await request.get("/api/v1/employees").set("Authorization", `Bearer ${token}`);
  assert.ok(res.status === 401 || res.status === 403, `customer should be blocked from /employees, got ${res.status}`);
});

// ---------- Branch / warehouse isolation ----------
test("RP-7: cross-warehouse access is blocked for non-admin employee", async () => {
  const operatorA = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "Operator A" });
  await EmployeeAssignment.create({ employee: operatorA._id, role: "warehouse-operator", warehouse: warehouseA._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id });
  await assert.doesNotReject(assertWarehouseAccess(adminUser, warehouseB._id));
  await assert.rejects(assertWarehouseAccess(operatorA, warehouseB._id), (err) => err.statusCode === 403);
  await assert.doesNotReject(assertWarehouseAccess(operatorA, warehouseA._id));
});

test("RP-8: employeeWarehouseFilter scopes to assigned warehouses only", async () => {
  const operatorA = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "Operator A" });
  await EmployeeAssignment.create({ employee: operatorA._id, role: "warehouse-operator", warehouse: warehouseA._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id });
  const filter = await employeeWarehouseFilter(operatorA);
  const ids = filter.warehouse.$in.map(String);
  assert.ok(ids.includes(String(warehouseA._id)), "filter must include assigned warehouse A");
  assert.ok(!ids.includes(String(warehouseB._id)), "filter must exclude unassigned warehouse B");
  const filterAdmin = await employeeWarehouseFilter(adminUser);
  assert.deepStrictEqual(filterAdmin, {});
  const legacySuperAdmin = { role: "SUPER_ADMIN" };
  assert.deepStrictEqual(await employeeWarehouseFilter(legacySuperAdmin), {});
  assert.strictEqual(await getAssignedWarehouseIds(legacySuperAdmin), null);
  await assert.doesNotReject(assertWarehouseAccess(legacySuperAdmin, warehouseA._id));
});

// ---------- Customer data isolation ----------
test("RP-9: customer can only access own records via /auth/me", async () => {
  const customer = await createUser({ role: "user", name: "Customer Isolated" });
  const token = await loginAs(customer);
  const res = await request.get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.email, customer.email);
});

test("teardown: close server and database", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
