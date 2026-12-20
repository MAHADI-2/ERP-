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
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let adminToken, adminUser, warehouse, branch, division, district;

test("setup", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  const company = await Company.create({ name: "Task Co", code: "TC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branch = await Branch.create({ company: company._id, name: "Branch", code: "BR", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  warehouse = await Warehouse.create({ company: company._id, branch: branch._id, name: "WH", code: "WH", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  adminUser = await User.create({ name: "Admin", email: `admin${Date.now()}@example.com`, phone: "+8801700000000", password: PASSWORD, role: "admin", company: company._id, branch: branch._id, isVerified: true, status: "active", isBlocked: false });
  const res = await request.post("/api/v1/auth/login").send({ email: adminUser.email, password: PASSWORD });
  adminToken = res.body.data.token;
});

test("TK-1: create task", async () => {
  const res = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      title: "Review purchase request",
      description: "Review PR-000001 for approval",
      taskType: "purchase-request-review",
      assignedTo: adminUser._id,
      assignedToRole: "admin",
      company: adminUser.company,
      branch: branch._id,
      warehouse: warehouse._id,
      priority: "high",
      dueDate: new Date(Date.now() + 86400000).toISOString(),
      nextAction: "Approve or reject",
    });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.ok(res.body.data.taskNumber, "taskNumber should be generated");
  assert.strictEqual(res.body.data.status, "assigned");
});

test("TK-2: list tasks", async () => {
  const res = await request.get("/api/v1/tasks").set("Authorization", `Bearer ${adminToken}`);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.ok(Array.isArray(res.body.data.items));
  assert.ok(res.body.data.total >= 1);
});

test("TK-3: get task stats", async () => {
  const res = await request.get("/api/v1/tasks/stats").set("Authorization", `Bearer ${adminToken}`);
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.total >= 1);
});

test("TK-4: transition task to in-progress then completed", async () => {
  // Create a new task
  const createRes = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      title: "Test transition task",
      taskType: "grn-receiving",
      assignedTo: adminUser._id,
      assignedToRole: "admin",
      company: adminUser.company,
      warehouse: warehouse._id,
    });
  const taskId = createRes.body.data._id;

  // Transition to in-progress
  const progRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ status: "in-progress", note: "Starting work" });
  assert.strictEqual(progRes.status, 200, JSON.stringify(progRes.body));
  assert.strictEqual(progRes.body.data.status, "in-progress");

  // Transition to completed
  const compRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ status: "completed", note: "Done" });
  assert.strictEqual(compRes.status, 200, JSON.stringify(compRes.body));
  assert.strictEqual(compRes.body.data.status, "completed");
  assert.ok(compRes.body.data.completedAt);
});

test("TK-5: invalid transition rejected", async () => {
  const createRes = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ title: "Invalid transition", taskType: "manual", assignedTo: adminUser._id, warehouse: warehouse._id });
  const taskId = createRes.body.data._id;
  // Try to go from assigned -> cancelled->completed (skip)
  const res = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ status: "completed" });
  // assigned -> completed is not allowed
  assert.strictEqual(res.status, 400, JSON.stringify(res.body));
});

test("TK-6: idempotency prevents duplicate", async () => {
  const key = "task-idempotent-123";
  const r1 = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ title: "Idempotent task", taskType: "manual", warehouse: warehouse._id, idempotencyKey: key });
  assert.strictEqual(r1.status, 201);
  const r2 = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ title: "Duplicate task", taskType: "manual", warehouse: warehouse._id, idempotencyKey: key });
  assert.strictEqual(r2.status, 201);
  assert.strictEqual(r1.body.data._id, r2.body.data._id, "Should return same task for same idempotency key");
});

test("TK-7: directly assigned employees can see tasks without warehouse assignments", async () => {
  const createPortalUser = (role, label) => User.create({
    name: label,
    email: `${label.toLowerCase()}${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role,
    company: adminUser.company,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const assignee = await createPortalUser("sales-representative", "Assignee");
  const otherEmployee = await createPortalUser("sales-representative", "Other");
  const warehouseEmployee = await createPortalUser("warehouse-operator", "Warehouse");
  const customer = await createPortalUser("user", "Customer");
  await EmployeeAssignment.create({
    employee: warehouseEmployee._id,
    role: "warehouse-operator",
    warehouse: warehouse._id,
    branch: branch._id,
    createdBy: adminUser._id,
  });

  const login = async (user) => {
    const res = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    return res.body.data.token;
  };
  const assigneeToken = await login(assignee);
  const otherToken = await login(otherEmployee);
  const warehouseToken = await login(warehouseEmployee);
  const customerToken = await login(customer);

  const createRes = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      title: "Assigned without warehouse",
      taskType: "manual",
      assignedTo: assignee._id,
    });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const taskId = createRes.body.data._id;

  const listRes = await request.get("/api/v1/tasks").set("Authorization", `Bearer ${assigneeToken}`);
  assert.strictEqual(listRes.status, 200, JSON.stringify(listRes.body));
  assert.ok(listRes.body.data.items.some((task) => task._id === taskId));

  const detailRes = await request.get(`/api/v1/tasks/${taskId}`).set("Authorization", `Bearer ${assigneeToken}`);
  assert.strictEqual(detailRes.status, 200, JSON.stringify(detailRes.body));

  const otherDetailRes = await request.get(`/api/v1/tasks/${taskId}`).set("Authorization", `Bearer ${otherToken}`);
  assert.strictEqual(otherDetailRes.status, 403, JSON.stringify(otherDetailRes.body));

  const warehouseTaskRes = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      title: "Warehouse-scoped task",
      taskType: "grn-receiving",
      warehouse: warehouse._id,
    });
  assert.strictEqual(warehouseTaskRes.status, 201, JSON.stringify(warehouseTaskRes.body));
  const warehouseTaskId = warehouseTaskRes.body.data._id;
  const warehouseDetailRes = await request.get(`/api/v1/tasks/${warehouseTaskId}`)
    .set("Authorization", `Bearer ${warehouseToken}`);
  assert.strictEqual(warehouseDetailRes.status, 200, JSON.stringify(warehouseDetailRes.body));

  const customerRes = await request.get("/api/v1/tasks").set("Authorization", `Bearer ${customerToken}`);
  assert.strictEqual(customerRes.status, 403, JSON.stringify(customerRes.body));
});

test("teardown", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
