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
  mongod = await connectTestMongo(mongoose);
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

test("P2-T1A-DIRECT: company settings cannot be granted to a Branch Manager by permission override", () => {
  const middleware = requirePermission("settings.manage");
  const user = {
    role: "branch-manager",
    allRoles: () => ["branch-manager"],
    permissionOverrides: { allow: ["settings.view", "settings.manage"] },
  };
  let error;
  middleware({ user }, {}, (nextError) => { error = nextError; });
  assert.equal(error?.statusCode, 403);
});

test("P2-T1C-HTTP: only Business Owner and Super Admin can access company settings", async () => {
  const ownerToken = await loginAs(businessOwner);
  const managerToken = await loginAs(branchMgrA);
  const ownerResponse = await request.get("/api/v1/settings").set("Authorization", `Bearer ${ownerToken}`);
  const managerResponse = await request.get("/api/v1/settings").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(ownerResponse.status, 200);
  assert.equal(managerResponse.status, 403);
});

test("P2-T1B-DIRECT: finance viewing is denied to product, procurement, warehouse, and operations managers", () => {
  for (const role of ["product-manager", "procurement-manager", "warehouse-manager", "operations-manager"]) {
    const middleware = requirePermission("finance.view");
    const user = {
      role,
      allRoles: () => [role],
      permissionOverrides: { allow: ["finance.view"] },
    };
    let error;
    middleware({ user }, {}, (nextError) => { error = nextError; });
    assert.equal(error?.statusCode, 403, `${role} must not receive finance.view`);
  }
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

test("P2-T9-HTTP: Branch manager only sees direct reporting-team employees in their branch", async () => {
  const branchMgrB = await createUser({
    role: "branch-manager", company: company._id, branch: branchB._id, name: "Mgr B",
  });
  const memberA = await createUser({
    role: "warehouse-operator", company: company._id, branch: branchA._id, reportsTo: branchMgrA._id, name: "Team member A",
  });
  const memberB = await createUser({
    role: "warehouse-operator", company: company._id, branch: branchB._id, reportsTo: branchMgrB._id, name: "Team member B",
  });
  const token = await loginAs(branchMgrA);
  const res = await request
    .get("/api/v1/employees?role=warehouse-operator&status=active")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, `expected scoped employee list, got ${res.status}`);
  assert.ok(res.body.data.items.some((employee) => String(employee._id) === String(memberA._id)));
  assert.ok(res.body.data.items.every((employee) => String(employee.branch) === String(branchA._id)));
  assert.ok(!res.body.data.items.some((employee) => String(employee._id) === String(memberB._id)));
  assert.ok(!res.body.data.items.some((employee) => String(employee._id) === String(branchMgrA._id)));
});

test("P2-T10-HTTP: Employee Management and My Team require the same-branch reporting hierarchy", async () => {
  const directReport = await createUser({
    role: "warehouse-operator",
    company: company._id,
    branch: branchA._id,
    reportsTo: branchMgrA._id,
    name: "Managed employee",
  });
  const unassignedEmployee = await createUser({
    role: "warehouse-operator",
    company: company._id,
    branch: branchA._id,
    name: "Employee without manager",
  });
  const token = await loginAs(branchMgrA);

  const employeeManagement = await request
    .get("/api/v1/employees?role=warehouse-operator&status=active")
    .set("Authorization", `Bearer ${token}`);
  const myTeam = await request
    .get("/api/v1/staff/team?role=warehouse-operator&status=active")
    .set("Authorization", `Bearer ${token}`);

  assert.equal(employeeManagement.status, 200, JSON.stringify(employeeManagement.body));
  assert.equal(myTeam.status, 200, JSON.stringify(myTeam.body));
  assert.equal(employeeManagement.body.status, "success");
  assert.ok(Array.isArray(employeeManagement.body.data.items));
  assert.ok(Array.isArray(myTeam.body.data.items));

  const employeeManagementIds = employeeManagement.body.data.items.map((employee) => String(employee._id));
  const myTeamIds = myTeam.body.data.items.map((employee) => String(employee._id));
  assert.ok(employeeManagementIds.includes(String(directReport._id)));
  assert.ok(!employeeManagementIds.includes(String(unassignedEmployee._id)));
  assert.deepEqual([...employeeManagementIds].sort(), [...myTeamIds].sort());
});

test("P2-HIERARCHY-HTTP: Branch Manager can be selected for valid branch-level reports", async () => {
  const adminToken = await loginAs(adminUser);
  const managerToken = await loginAs(branchMgrA);
  const roles = [
    "operations-manager",
    "accountant",
    "marketing-manager",
    "procurement-manager",
    "product-manager",
    "sales-representative",
    "warehouse-manager",
    "delivery-coordinator",
    "customer-support-agent",
  ];
  const reports = [];

  for (const role of roles) {
    const employee = await createUser({
      role,
      company: company._id,
      branch: branchA._id,
      reportsTo: businessOwner._id,
      name: `Hierarchy ${role}`,
    });
    const saved = await request
      .put(`/api/v1/employees/${employee._id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ reportsTo: branchMgrA._id, team: null });
    assert.equal(saved.status, 200, `${role}: ${JSON.stringify(saved.body)}`);
    assert.equal(String(saved.body.data.reportsTo), String(branchMgrA._id));
    reports.push(employee);
  }

  const productManager = reports.find((item) => item.role === "product-manager");
  const managerSave = await request
    .put(`/api/v1/employees/${productManager._id}`)
    .set("Authorization", `Bearer ${managerToken}`)
    .send({ reportsTo: branchMgrA._id, team: null });
  assert.equal(managerSave.status, 200, JSON.stringify(managerSave.body));
  assert.equal(String(managerSave.body.data.reportsTo), String(branchMgrA._id));
});

test("P2-HIERARCHY-HTTP: Operations Manager and Warehouse Manager manage their intended teams", async () => {
  const adminToken = await loginAs(adminUser);
  const operationsManager = await createUser({
    role: "operations-manager",
    company: company._id,
    branch: branchA._id,
    reportsTo: branchMgrA._id,
    name: "Hierarchy Operations Manager",
  });
  const warehouseManager = await createUser({
    role: "warehouse-manager",
    company: company._id,
    branch: branchA._id,
    reportsTo: branchMgrA._id,
    name: "Hierarchy Warehouse Manager",
  });
  const deliveryCoordinator = await createUser({
    role: "delivery-coordinator",
    company: company._id,
    branch: branchA._id,
    reportsTo: branchMgrA._id,
    name: "Hierarchy Delivery Coordinator",
  });
  const supportAgent = await createUser({
    role: "customer-support-agent",
    company: company._id,
    branch: branchA._id,
    reportsTo: branchMgrA._id,
    name: "Hierarchy Support Agent",
  });
  const operator = await createUser({
    role: "warehouse-operator",
    company: company._id,
    branch: branchA._id,
    reportsTo: warehouseManager._id,
    name: "Hierarchy Warehouse Operator",
  });

  for (const [employee, manager] of [
    [deliveryCoordinator, operationsManager],
    [supportAgent, operationsManager],
    [operator, warehouseManager],
  ]) {
    const saved = await request
      .put(`/api/v1/employees/${employee._id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ reportsTo: manager._id });
    assert.equal(saved.status, 200, `${employee.role}: ${JSON.stringify(saved.body)}`);
    assert.equal(String(saved.body.data.reportsTo), String(manager._id));
  }

  const operationsManagerToken = await loginAs(operationsManager);
  const operationsTeam = await request.get("/api/v1/staff/team?role=warehouse-manager")
    .set("Authorization", `Bearer ${operationsManagerToken}`);
  assert.equal(operationsTeam.status, 200, JSON.stringify(operationsTeam.body));
  assert.ok(!operationsTeam.body.data.items.some((member) => String(member._id) === String(warehouseManager._id)));

  const warehouseManagerToken = await loginAs(warehouseManager);
  const warehouseTeam = await request.get("/api/v1/staff/team?role=warehouse-operator")
    .set("Authorization", `Bearer ${warehouseManagerToken}`);
  assert.equal(warehouseTeam.status, 200, JSON.stringify(warehouseTeam.body));
  assert.ok(warehouseTeam.body.data.items.some((member) => String(member._id) === String(operator._id)));

  const invalidOperatorManager = await request
    .put(`/api/v1/employees/${operator._id}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ reportsTo: operationsManager._id });
  assert.equal(invalidOperatorManager.status, 400);
  assert.match(invalidOperatorManager.body.message, /cannot manage this employee role/);
});

test("P2-HIERARCHY-HTTP: cross-branch, cross-company, and invalid manager assignments are rejected", async () => {
  const adminToken = await loginAs(adminUser);
  const branchManagerToken = await loginAs(branchMgrA);
  const branchEmployee = await createUser({
    role: "product-manager",
    company: company._id,
    branch: branchB._id,
    reportsTo: businessOwner._id,
    name: "Cross Branch Product Manager",
  });
  const crossBranch = await request
    .put(`/api/v1/employees/${branchEmployee._id}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ reportsTo: branchMgrA._id });
  assert.equal(crossBranch.status, 400);
  assert.match(crossBranch.body.message, /same branch/);
  const branchManagerCrossBranchEdit = await request
    .put(`/api/v1/employees/${branchEmployee._id}`)
    .set("Authorization", `Bearer ${branchManagerToken}`)
    .send({ reportsTo: branchMgrA._id });
  assert.equal(branchManagerCrossBranchEdit.status, 403);
  assert.match(branchManagerCrossBranchEdit.body.message, /assigned company and branch/);

  const otherCompany = await Company.create({
    name: "Other Test Co", code: `OTC-${Date.now()}`, defaultCurrency: "BDT", country: "Bangladesh", isActive: true,
  });
  const otherBranch = await Branch.create({
    company: otherCompany._id,
    name: "Other Branch",
    code: `OTB-${Date.now()}`,
    city: "Sylhet",
    division: new mongoose.Types.ObjectId(),
    district: new mongoose.Types.ObjectId(),
    address: { city: "Sylhet", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() },
    isActive: true,
  });
  const otherCompanyEmployee = await createUser({
    role: "product-manager",
    company: otherCompany._id,
    branch: otherBranch._id,
    name: "Cross Company Product Manager",
  });
  const crossCompany = await request
    .put(`/api/v1/employees/${otherCompanyEmployee._id}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ reportsTo: branchMgrA._id });
  assert.equal(crossCompany.status, 400);
  assert.match(crossCompany.body.message, /same company/);
  const branchManagerCrossCompanyEdit = await request
    .put(`/api/v1/employees/${otherCompanyEmployee._id}`)
    .set("Authorization", `Bearer ${branchManagerToken}`)
    .send({ reportsTo: branchMgrA._id });
  assert.equal(branchManagerCrossCompanyEdit.status, 403);
  assert.match(branchManagerCrossCompanyEdit.body.message, /assigned company and branch/);

  const invalidRoleEmployee = await createUser({
    role: "product-manager",
    company: company._id,
    branch: branchA._id,
    name: "Invalid Product Manager",
  });
  const invalidManager = await request
    .put(`/api/v1/employees/${invalidRoleEmployee._id}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ reportsTo: (await createUser({
      role: "operations-manager",
      company: company._id,
      branch: branchA._id,
      name: "Invalid Product Manager Supervisor",
    }))._id });
  assert.equal(invalidManager.status, 400);
  assert.match(invalidManager.body.message, /cannot manage this employee role/);
});

// TEST 4: Branch managers can invite permitted direct-report roles only.
test("P2-T4-DIRECT: Branch manager invite is bound to own branch and reporting line", async () => {
  const result = await inviteService.createInvite(
    { email: `x${Date.now()}@example.com`, role: "operations-manager", branch: branchB._id },
    branchMgrA
  );
  assert.equal(String(result.invite.branch), String(branchA._id));
  assert.equal(String(result.invite.reportsTo), String(branchMgrA._id));
  await assert.rejects(
    inviteService.createInvite(
      { email: `operator${Date.now()}@example.com`, role: "warehouse-operator" },
      branchMgrA
    ),
    (err) => err.statusCode === 403 && /direct-report roles/.test(err.message)
  );
});

// TEST 5: Multi-role user gets the union of ordinary permissions.
test("P2-T5-DIRECT: Multi-role branch manager retains scoped invite permission", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator", "product-manager"] };
  const req = { user };
  let nextCalled = false;
  middleware(req, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "product-manager role grants product.create");
  const inviteMiddleware = requirePermission("employee.invite");
  let inviteDenied = false;
  inviteMiddleware({ user: { role: "warehouse-operator", allRoles: () => ["warehouse-operator", "branch-manager"] } }, { status: () => ({ json: () => {} }) }, (err) => { inviteDenied = Boolean(err); });
  assert.strictEqual(inviteDenied, false, "multi-role branch manager can invite direct reports");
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

// TEST 7: employee.invite is granted to BRANCH_MANAGER for scoped direct reports.
test("P2-T7-DIRECT: Branch manager can use employee.invite", () => {
  const middleware = requirePermission("employee.invite");
  const user = { role: "branch-manager", allRoles: () => ["branch-manager"] };
  const req = { user };
  let denied = false;
  middleware(req, { status: () => ({ json: () => {} }) }, (err) => { denied = Boolean(err); });
  assert.strictEqual(denied, false, "branch-manager has employee.invite");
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
