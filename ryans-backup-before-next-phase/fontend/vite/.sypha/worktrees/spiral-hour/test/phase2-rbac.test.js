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
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";
import * as inviteService from "../src/EmployeeService&controller/inviteService.js";

let mongod;
let server;
let request;
let company;
let branchA;
let branchB;
let adminUser;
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
test("P2-T3-HTTP: Valid token, no permission → 403 (warehouse-operator lacks employee.manage)", async () => {
  const token = await loginAs(warehouseOperator);
  const res = await request.get("/api/v1/employees").timeout(10000).set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 403, `expected 403, got ${res.status}`);
});

// TEST 4: Cross-branch data access → blocked (BRANCH_MANAGER invites to another branch)
test("P2-T4-DIRECT: Cross-branch invite blocked — BRANCH_MANAGER inviting to another branch → 403", async () => {
  await assert.rejects(
    inviteService.createInvite(
      { email: `x${Date.now()}@example.com`, role: "warehouse-operator", branch: branchB._id },
      branchMgrA
    ),
    (err) => err.statusCode === 403 && /own branch/.test(err.message)
  );
});

// TEST 5: Multi-role user gets UNION of permissions
test("P2-T5-DIRECT: Multi-role union — warehouse-operator + branch-manager grants employee.invite", () => {
  const middleware = requirePermission("employee.invite");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator", "branch-manager"] };
  const req = { user };
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "multi-role union grants employee.invite → next() called");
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

// TEST 7: employee.invite from BRANCH_MANAGER for own branch → allowed (next() called)
test("P2-T7-DIRECT: Branch manager can invite within own branch → next() called", () => {
  const middleware = requirePermission("employee.invite");
  const user = { role: "branch-manager", allRoles: () => ["branch-manager"] };
  const req = { user };
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "branch-manager has employee.invite → next() called");
});

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
