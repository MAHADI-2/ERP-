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
  try { await mongoose.disconnect(); } catch {}
  try { server.close(); } catch {}
  try { await mongod.stop(); } catch {}
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Warehouse from "../src/model/Warehouse.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import { validateAssignmentRegion, getAssignedWarehouseIds, assertEmployeeHasAssignments } from "../src/utils/employeeRegionAccess.js";
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let company, branchA, branchB, division, division2, district, district2, warehouseA, warehouseB;
let adminUser, employeeA, employeeB;
let tokens = {};

const baseUser = (overrides) => ({
  name: "Test User",
  email: `ea${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  isVerified: true,
  status: "active",
  isBlocked: false,
  ...overrides,
});
const createUser = async (overrides) => User.create(baseUser(overrides));
const loginAs = async (user) => {
  const res = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

test("EA-SETUP: connect and seed branch/warehouse data", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  company = await Company.create({ name: "EA Co", code: "EAC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  division2 = await Division.create({ name: "Chattogram", code: "CTG", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  district2 = await District.create({ name: "Chattogram", code: "CTG", division: division2._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BRA", address: { division: division._id, district: district._id, city: "Dhaka" }, isActive: true, defaultWarehouse: null });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BRB", address: { division: division2._id, district: district2._id, city: "Chattogram" }, isActive: true, defaultWarehouse: null });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "WH-A", code: "WHA", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "WH-B", code: "WHB", division: division._id, district: district._id, address: "Chattogram", isActive: true });
  await Branch.findByIdAndUpdate(branchA._id, { defaultWarehouse: warehouseA._id });
  await Branch.findByIdAndUpdate(branchB._id, { defaultWarehouse: warehouseB._id });

  adminUser = await createUser({ role: "admin", company: company._id, name: "EA Admin" });
  employeeA = await createUser({ role: "sales-representative", company: company._id, branch: branchA._id, name: "EA A" });
  employeeB = await createUser({ role: "sales-representative", company: company._id, branch: branchB._id, name: "EA B" });

  tokens.admin = await loginAs(adminUser);
  tokens.employeeA = await loginAs(employeeA);
});

test("EA-CREATE-ASSIGNMENT: admin can create an assignment with a branch reference", async () => {
  const res = await request
    .post(`/api/v1/employees/${employeeA._id}/assignments`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ branch: branchA._id, warehouse: warehouseA._id, division: division._id, district: district._id });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  const assignment = await EmployeeAssignment.findById(res.body.data._id);
  assert.ok(assignment);
  assert.strictEqual(String(assignment.branch), String(branchA._id));
  assert.strictEqual(String(assignment.warehouse), String(warehouseA._id));
});

test("EA-EMPLOYEE-BRANCH: editing an employee saves the branch and synchronizes branch access", async () => {
  const employee = await createUser({
    role: "branch-manager",
    company: company._id,
    branch: branchA._id,
    name: "Transferable Branch Manager",
  });

  const res = await request
    .put(`/api/v1/employees/${employee._id}`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({
      company: company._id,
      branch: branchB._id,
      role: "branch-manager",
      roles: ["operations-manager", "accountant"],
      status: "suspended",
      permissionOverrides: { allow: [], deny: ["purchase.approve"] },
    });

  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const updatedEmployee = await User.findById(employee._id);
  assert.strictEqual(String(updatedEmployee.branch), String(branchB._id));
  assert.deepEqual(updatedEmployee.roles.sort(), ["accountant", "operations-manager"]);
  assert.strictEqual(updatedEmployee.status, "suspended");
  assert.strictEqual(updatedEmployee.isBlocked, true);
  assert.deepEqual(updatedEmployee.permissionOverrides.deny, ["purchase.approve"]);
  let denial;
  requirePermission("purchase.approve")({ user: updatedEmployee }, {}, (error) => { denial = error; });
  assert.ok(denial);
  assert.strictEqual(denial.statusCode, 403);

  const activeAssignment = await EmployeeAssignment.findOne({
    employee: employee._id,
    source: "legacy-sync",
    isActive: true,
  });
  assert.ok(activeAssignment);
  assert.strictEqual(String(activeAssignment.branch), String(branchB._id));
});

test("EA-CREATE-ASSIGNMENT: branch outside the division is rejected", async () => {
  const res = await request
    .post(`/api/v1/employees/${employeeB._id}/assignments`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ branch: branchB._id, division: division._id });
  assert.strictEqual(res.status, 400, JSON.stringify(res.body));
});

test("EA-VALIDATION: validateAssignmentRegion accepts branch and rejects unknown branch", async () => {
  await assert.doesNotReject(validateAssignmentRegion({ branch: branchA._id, division: division._id, district: district._id }));
  await assert.rejects(
    validateAssignmentRegion({ branch: branchA._id, division: division2._id }),
    (err) => err.statusCode === 400 && /Branch does not belong to the selected division/.test(err.message)
  );
});

test("EA-WAREHOUSE-IDS: getAssignedWarehouseIds returns warehouses in the assigned branch", async () => {
  await EmployeeAssignment.create({ employee: employeeA._id, role: "sales-representative", branch: branchA._id, createdBy: adminUser._id, activeFrom: new Date(), isActive: true });
  const ids = await getAssignedWarehouseIds(employeeA);
  assert.ok(ids.some((id) => String(id) === String(warehouseA._id)), "branch A warehouse should be discoverable");
  assert.ok(!ids.some((id) => String(id) === String(warehouseB._id)), "branch B warehouse should not be discoverable");
});

test("EA-WAREHOUSE-LIST: branch managers can list warehouses assigned to their branch", async () => {
  const branchManager = await createUser({
    role: "branch-manager",
    company: company._id,
    branch: branchA._id,
    name: "Branch A Manager",
  });
  const token = await loginAs(branchManager);
  const res = await request
    .get("/api/v1/regions/warehouses")
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.some((warehouse) => String(warehouse._id) === String(warehouseA._id)));
  assert.ok(!res.body.data.some((warehouse) => String(warehouse._id) === String(warehouseB._id)));
});

test("EA-LEGACY-SCOPE: branch-only employees without assignment history retain scoped warehouse access", async () => {
  const legacyEmployee = await createUser({
    role: "operations-manager",
    company: company._id,
    branch: branchA._id,
    name: "Legacy Operations Manager",
  });
  const legacyIds = await getAssignedWarehouseIds(legacyEmployee);
  assert.ok(legacyIds.some((id) => String(id) === String(warehouseA._id)));
  assert.ok(!legacyIds.some((id) => String(id) === String(warehouseB._id)));

  await EmployeeAssignment.create({
    employee: legacyEmployee._id,
    role: "operations-manager",
    branch: branchA._id,
    createdBy: adminUser._id,
    activeFrom: new Date(Date.now() - 10_000),
    activeTo: new Date(Date.now() - 5_000),
    isActive: false,
  });
  assert.deepEqual(await getAssignedWarehouseIds(legacyEmployee), []);
});

test("EA-LEGACY-WAREHOUSE-MANAGER: branch assignment passes the regional assignment guard", async () => {
  const warehouseManager = await createUser({
    role: "warehouse-manager",
    company: company._id,
    branch: branchA._id,
    name: "Legacy Warehouse Manager",
  });

  await assert.doesNotReject(assertEmployeeHasAssignments(warehouseManager));
  const ids = await getAssignedWarehouseIds(warehouseManager);
  assert.ok(ids.some((id) => String(id) === String(warehouseA._id)));
  assert.ok(!ids.some((id) => String(id) === String(warehouseB._id)));

  const token = await loginAs(warehouseManager);
  const res = await request
    .get("/api/v1/inventory")
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.items, []);
});

test("EA-BACKWARD-COMPAT: assignment without branch remains valid", async () => {
  const res = await request
    .post(`/api/v1/employees/${employeeB._id}/assignments`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ warehouse: warehouseB._id, division: division._id, district: district._id });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  const assignment = await EmployeeAssignment.findById(res.body.data._id);
  assert.strictEqual(assignment.branch, undefined);
  assert.strictEqual(String(assignment.warehouse), String(warehouseB._id));
});
