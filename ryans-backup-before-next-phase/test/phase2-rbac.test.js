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
import EmployeeInvite from "../src/model/EmployeeInvite.js";
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";
import * as inviteService from "../src/EmployeeService&controller/inviteService.js";
import * as employeeService from "../src/EmployeeService&controller/employeeService.js";

let mongod;
let server;
let request;
let company;
let branchA;
let branchB;
let adminUser;
let businessOwner;
let branchMgrA;
let warehouseOperator;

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
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(), address: { city: "Dhaka", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BR-B", city: "Chattogram", division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(), address: { city: "Chattogram", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() }, isActive: true });
  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  businessOwner = await createUser({ role: "business-owner", company: company._id, branch: branchA._id, name: "Owner" });
  branchMgrA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "Mgr A" });
  warehouseOperator = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "Operator" });
});

// TEST 1: Privilege escalation — warehouse-operator tries employee.invite → 403
test("P2-T1-DIRECT: Privilege escalation blocked — warehouse-operator cannot employee.invite", () => {
  const middleware = requirePermission("employee.invite");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  const req = { user };
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "next(err) called → Express error handler returns 403");
});

// TEST 2: No token → 401
test("P2-T2-HTTP: No token → 401 on protected employee route", async () => {
  const res = await request.post("/api/v1/employees/invite").timeout(10000).send({
    email: `x${Date.now()}@example.com`, role: "warehouse-operator", branch: branchA._id,
  });
  assert.strictEqual(res.status, 401, `expected 401, got ${res.status}`);
});

// TEST 3: Valid token, no permission → 403
test("P2-T3-HTTP: Valid token, no permission → 403 (warehouse-operator lacks employee.view)", async () => {
  const token = await loginAs(warehouseOperator);
  const res = await request.get("/api/v1/employees").timeout(10000).set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 403, `expected 403, got ${res.status}`);
});

test("P2-T9-HTTP: Branch manager only sees employees from their own branch", async () => {
  const branchMgrB = await createUser({
    role: "branch-manager", company: company._id, branch: branchB._id, name: "Mgr B",
  });
  const token = await loginAs(branchMgrA);
  const res = await request
    .get("/api/v1/employees?role=branch-manager&status=active")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, `expected scoped employee list, got ${res.status}`);
  assert.ok(res.body.data.items.some((employee) => String(employee._id) === String(branchMgrA._id)));
  assert.ok(res.body.data.items.every((employee) => String(employee.branch) === String(branchA._id)));
  assert.ok(!res.body.data.items.some((employee) => String(employee._id) === String(branchMgrB._id)));
});

// TEST 4: Only SUPER_ADMIN and BUSINESS_OWNER can invite employees.
test("P2-T4-DIRECT: Branch manager cannot invite employees", async () => {
  await assert.rejects(
    inviteService.createInvite(
      { email: `x${Date.now()}@example.com`, role: "warehouse-operator", branch: branchB._id },
      branchMgrA
    ),
    (err) => err.statusCode === 403 && /Only Super Admin or Business Owner/.test(err.message)
  );
});

// TEST 5: Multi-role user gets the union of ordinary permissions, not invite authority.
test("P2-T5-DIRECT: Multi-role union preserves restricted employee-invite permission", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator", "product-manager"] };
  const req = { user };
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "product-manager role grants product.create");
  const inviteMiddleware = requirePermission("employee.invite");
  let inviteDenied = false;
  inviteMiddleware({ user: { role: "warehouse-operator", allRoles: () => ["warehouse-operator", "branch-manager"] } }, { status: () => ({ json: () => {} }) }, (err) => { inviteDenied = Boolean(err); });
  assert.strictEqual(inviteDenied, true, "multi-role branch manager still cannot invite");
});

// TEST 6: Suspended/deactivated user cannot login → 403
test("P2-T6-HTTP: Suspended user cannot login → 403", async () => {
  const suspended = await createUser({
    role: "warehouse-operator", company: company._id, branch: branchA._id,
    name: "Suspended User", status: "suspended", isBlocked: true,
  });
  const res = await request.post("/api/v1/auth/login").timeout(10000).send({ email: suspended.email, password: PASSWORD });
  assert.strictEqual(res.status, 403, `expected 403 for suspended user, got ${res.status}`);
});

// TEST 7: employee.invite from BRANCH_MANAGER is denied.
test("P2-T7-DIRECT: Branch manager cannot use employee.invite", () => {
  const middleware = requirePermission("employee.invite");
  const user = { role: "branch-manager", allRoles: () => ["branch-manager"] };
  const req = { user };
  let denied = false;
  middleware(req, { status: () => ({ json: () => {} }) }, (err) => { denied = Boolean(err); });
  assert.strictEqual(denied, true, "branch-manager does not have employee.invite");
});

test("P2-T8-DIRECT: Business Owner can invite; branch manager cannot create employee records", async () => {
  const email = `invite${Date.now()}@example.com`;
  await assert.rejects(
    employeeService.createEmployee({
      name: "Blocked employee", email, password: PASSWORD, role: "warehouse-operator",
    }, branchMgrA),
    (err) => err.statusCode === 403 && /Only Super Admin or Business Owner/.test(err.message)
  );
  const result = await inviteService.createInvite(
    { email, role: "warehouse-operator", branch: branchA._id },
    businessOwner
  );
  assert.strictEqual(result.invite.approvalStatus, "approved");
  const createdEmployee = await employeeService.createEmployee({
    name: "Owner-created employee",
    email: `employee${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: company._id,
  }, businessOwner);
  assert.equal(createdEmployee.role, "warehouse-operator");

  const retry = await inviteService.createInvite(
    { email, role: "warehouse-operator", branch: branchA._id },
    businessOwner
  );
  assert.strictEqual(String(retry.invite._id), String(result.invite._id));
  assert.notStrictEqual(retry.invite.token, result.invite.token);
  assert.strictEqual(await EmployeeInvite.countDocuments({ email }), 1);
});

test("P2-T9-DIRECT: Only Admin can approve invitations", async () => {
  const email = `approve${Date.now()}@example.com`;
  const nominated = await inviteService.createInvite(
    { email, role: "warehouse-operator", branch: branchA._id },
    businessOwner
  );
  await assert.rejects(
    () => inviteService.approveInvite(nominated.invite._id, branchMgrA),
    /Only Admin/
  );

  const approved = await inviteService.approveInvite(nominated.invite._id, adminUser);
  assert.strictEqual(approved.invite.approvalStatus, "approved");
  assert.match(approved.acceptUrl, /\/auth\/accept-invite\?token=/);
  assert.strictEqual(approved.alreadyApproved, true);
});

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
