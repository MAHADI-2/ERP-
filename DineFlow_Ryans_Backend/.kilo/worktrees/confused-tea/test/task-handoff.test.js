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
import Product from "../src/model/Product.js";
import Inventory from "../src/model/Inventory.js";
import EmployeeTask from "../src/model/EmployeeTask.js";
import Order from "../src/model/Order.js";
import Shipment from "../src/model/Shipment.js";
import SupportTicket from "../src/model/SupportTicket.js";
import Return from "../src/model/Return.js";
import GoodsReceivedNote from "../src/model/GoodsReceivedNote.js";
import PurchaseRequest from "../src/model/PurchaseRequest.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import StockTransfer from "../src/model/StockTransfer.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Notification from "../src/model/Notification.js";
import AuditLog from "../src/model/AuditLog.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let adminToken, adminUser, warehouse, branch, division, district;

test("setup", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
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

test("regional division dashboard route returns its scoped dashboard payload", async () => {
  const response = await request.get(`/api/v1/regions/division/${division._id}`)
    .set("Authorization", `Bearer ${adminToken}`);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.data.regionType, "division");
  assert.equal(String(response.body.data.regionId), String(division._id));
  assert.ok(response.body.data.analytics);
  assert.ok(response.body.data.inventory);
  assert.ok(response.body.data.team);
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

  const acceptRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ status: "accepted" });
  assert.strictEqual(acceptRes.status, 200, JSON.stringify(acceptRes.body));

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
      assignedTo: warehouseEmployee._id,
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

test("TK-8: reporting team assignment, blocked reason, escalation audit, and manager notification", async () => {
  const manager = await User.create({
    name: "Team Manager",
    email: `manager${Date.now()}@example.com`,
    password: PASSWORD,
    role: "branch-manager",
    company: adminUser.company,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const assignee = await User.create({
    name: "Team Assignee",
    email: `team-assignee${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: branch._id,
    reportsTo: manager._id,
    team: "Warehouse",
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  await EmployeeAssignment.create({
    employee: assignee._id,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: branch._id,
    warehouse: warehouse._id,
    createdBy: manager._id,
  });
  const managerLogin = await request.post("/api/v1/auth/login").send({ email: manager.email, password: PASSWORD });
  const assigneeLogin = await request.post("/api/v1/auth/login").send({ email: assignee.email, password: PASSWORD });
  assert.equal(managerLogin.status, 200);
  assert.equal(assigneeLogin.status, 200);
  const managerAuth = `Bearer ${managerLogin.body.data.token}`;
  const assigneeAuth = `Bearer ${assigneeLogin.body.data.token}`;

  const created = await request.post("/api/v1/tasks").set("Authorization", managerAuth).send({
    title: "Hierarchy scoped task",
    taskType: "order-picking",
    assignedTo: assignee._id,
    warehouse: warehouse._id,
    dueDate: new Date(Date.now() - 60_000),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.data._id;
  const accepted = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "accepted" });
  assert.equal(accepted.status, 200);
  const started = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "in-progress" });
  assert.equal(started.status, 200);
  const blockedWithoutReason = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "blocked" });
  assert.equal(blockedWithoutReason.status, 400);
  const blocked = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth)
    .send({ status: "blocked", note: "Waiting for a replacement scanner" });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.body.data.blockedReason, "Waiting for a replacement scanner");

  const outsideTeam = await User.create({
    name: "Unrelated employee",
    email: `unrelated${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const rejectedAssignment = await request.post("/api/v1/tasks").set("Authorization", managerAuth).send({
    title: "Out of team assignment",
    taskType: "manual",
    assignedTo: outsideTeam._id,
    warehouse: warehouse._id,
  });
  assert.equal(rejectedAssignment.status, 403);

  const escalated = await request.patch(`/api/v1/tasks/${taskId}/escalate`).set("Authorization", assigneeAuth)
    .send({ note: "Need manager decision" });
  assert.equal(escalated.status, 200, JSON.stringify(escalated.body));
  assert.equal(escalated.body.data.status, "escalated");
  assert.ok(await Notification.exists({ user: manager._id, relatedId: taskId, relatedModel: "EmployeeTask" }));
  assert.ok(await AuditLog.exists({ action: "employee-task.escalate", entityId: taskId }));
  const managerTasks = await request.get("/api/v1/tasks").set("Authorization", managerAuth);
  assert.ok(managerTasks.body.data.items.some((task) => String(task._id) === String(taskId)));

  const otherBranch = await Branch.create({
    company: adminUser.company,
    name: "Other task branch",
    code: `OTB-${Date.now()}`,
    city: "Chattogram",
    division: division._id,
    district: district._id,
    address: { city: "Chattogram", division: division._id, district: district._id },
    isActive: true,
  });
  const otherWarehouse = await Warehouse.create({
    company: adminUser.company,
    branch: otherBranch._id,
    name: "Other task warehouse",
    code: `OTW-${Date.now()}`,
    division: division._id,
    district: district._id,
    address: "Chattogram",
    isActive: true,
  });
  const outOfScopeOrder = await Order.create({
    orderNumber: `ORD-OUTSIDE-${Date.now()}`,
    company: adminUser.company,
    warehouse: otherWarehouse._id,
    items: [],
    shippingAddress: { name: "Buyer", phone: "+8801700000000", address: "Chattogram", city: "Chattogram" },
    orderStatus: "pending",
    paymentMethod: "COD",
    paymentStatus: "pending",
    subtotal: 0,
    total: 0,
  });
  const outOfScopePurchaseOrder = (await PurchaseOrder.collection.insertOne({
    destinationWarehouse: otherWarehouse._id,
  })).insertedId;
  const recordIds = [
    ["Order", outOfScopeOrder._id],
    ["Shipment", (await Shipment.collection.insertOne({ shipmentNumber: `OUT-SHIP-${Date.now()}`, order: outOfScopeOrder._id, warehouse: otherWarehouse._id })).insertedId],
    ["Shipment", (await Shipment.collection.insertOne({ shipmentNumber: `CROSS-SHIP-${Date.now()}`, order: outOfScopeOrder._id, warehouse: warehouse._id })).insertedId],
    ["Ticket", (await SupportTicket.collection.insertOne({ order: outOfScopeOrder._id })).insertedId],
    ["Return", (await Return.collection.insertOne({ idempotencyKey: `OUT-RETURN-${Date.now()}`, order: outOfScopeOrder._id, warehouse: otherWarehouse._id })).insertedId],
    ["Return", (await Return.collection.insertOne({ idempotencyKey: `CROSS-RETURN-${Date.now()}`, order: outOfScopeOrder._id, warehouse: warehouse._id })).insertedId],
    ["GRN", (await GoodsReceivedNote.collection.insertOne({ grnNumber: `OUT-GRN-${Date.now()}`, warehouse: otherWarehouse._id, purchaseOrder: outOfScopePurchaseOrder })).insertedId],
    ["GRN", (await GoodsReceivedNote.collection.insertOne({ grnNumber: `CROSS-GRN-${Date.now()}`, warehouse: warehouse._id, purchaseOrder: outOfScopePurchaseOrder })).insertedId],
    ["PurchaseRequest", (await PurchaseRequest.collection.insertOne({ targetWarehouse: otherWarehouse._id })).insertedId],
    ["StockTransfer", (await StockTransfer.collection.insertOne({
      fromWarehouse: otherWarehouse._id,
      toWarehouse: warehouse._id,
    })).insertedId],
  ];
  for (const [relatedEntity, relatedEntityId] of recordIds) {
    const response = await request.post("/api/v1/tasks").set("Authorization", managerAuth).send({
      title: `Out of scope ${relatedEntity}`,
      taskType: "manual",
      assignedTo: assignee._id,
      company: adminUser.company,
      branch: branch._id,
      warehouse: warehouse._id,
      relatedEntity,
      relatedEntityId,
    });
    assert.equal(response.status, 403, `${relatedEntity}: ${JSON.stringify(response.body)}`);
  }

  const outsideBranchOperator = await User.create({
    name: "Outside Branch Operator",
    email: `outside-operator${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: otherBranch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  await EmployeeAssignment.create({
    employee: outsideBranchOperator._id,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: otherBranch._id,
    warehouse: otherWarehouse._id,
    createdBy: adminUser._id,
  });
  const outsideBranchTask = await request.post("/api/v1/tasks").set("Authorization", `Bearer ${adminToken}`).send({
    title: "Out-of-branch task",
    taskType: "manual",
    assignedTo: outsideBranchOperator._id,
    company: adminUser.company,
    branch: otherBranch._id,
    warehouse: otherWarehouse._id,
    relatedEntity: "Order",
    relatedEntityId: outOfScopeOrder._id,
  });
  assert.equal(outsideBranchTask.status, 201, JSON.stringify(outsideBranchTask.body));
  const reassignOutsideScope = await request.patch(`/api/v1/tasks/${outsideBranchTask.body.data._id}/assign`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ assignedTo: assignee._id, note: "Attempt cross-branch reassign" });
  assert.equal(reassignOutsideScope.status, 403, JSON.stringify(reassignOutsideScope.body));
  const bulkReassignOutsideScope = await request.post("/api/v1/tasks/bulk-assign")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ taskIds: [outsideBranchTask.body.data._id], assignedTo: assignee._id });
  assert.equal(bulkReassignOutsideScope.status, 403, JSON.stringify(bulkReassignOutsideScope.body));

  const adminAssignedOutOfScopeRecord = await request.post("/api/v1/tasks").set("Authorization", `Bearer ${adminToken}`).send({
    title: "Admin assigns inaccessible order",
    taskType: "manual",
    assignedTo: assignee._id,
    company: adminUser.company,
    branch: otherBranch._id,
    warehouse: otherWarehouse._id,
    relatedEntity: "Order",
    relatedEntityId: outOfScopeOrder._id,
  });
  assert.equal(adminAssignedOutOfScopeRecord.status, 403, JSON.stringify(adminAssignedOutOfScopeRecord.body));
});

test("TK-9: Warehouse Manager can assign described work to a reporting Warehouse Operator", async () => {
  const branchManager = await User.create({
    name: "Warehouse Branch Manager",
    email: `warehouse-branch-manager${Date.now()}@example.com`,
    password: PASSWORD,
    role: "branch-manager",
    company: adminUser.company,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const warehouseManager = await User.create({
    name: "Warehouse Manager",
    email: `warehouse-manager${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-manager",
    company: adminUser.company,
    branch: branch._id,
    assignedWarehouse: warehouse._id,
    reportsTo: branchManager._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const operator = await User.create({
    name: "Warehouse Operator",
    email: `warehouse-operator${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: branch._id,
    assignedWarehouse: warehouse._id,
    reportsTo: warehouseManager._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const managerLogin = await request.post("/api/v1/auth/login")
    .send({ email: warehouseManager.email, password: PASSWORD });
  const operatorLogin = await request.post("/api/v1/auth/login")
    .send({ email: operator.email, password: PASSWORD });
  assert.equal(managerLogin.status, 200);
  assert.equal(operatorLogin.status, 200);
  const managerAuth = `Bearer ${managerLogin.body.data.token}`;
  const operatorAuth = `Bearer ${operatorLogin.body.data.token}`;
  const workspace = await request.get("/api/v1/me/workspace").set("Authorization", managerAuth);
  assert.equal(workspace.status, 200, JSON.stringify(workspace.body));
  assert.ok(workspace.body.data.permissions.includes("team.view"));
  assert.ok(workspace.body.data.permissions.includes("work.assign"));
  assert.ok(workspace.body.data.menu.some((item) => item.label === "My Team" && item.route === "/staff/team"));

  const roster = await request.get("/api/v1/staff/team?role=warehouse-operator")
    .set("Authorization", managerAuth);
  assert.equal(roster.status, 200, JSON.stringify(roster.body));
  assert.ok(roster.body.data.items.some((member) => String(member._id) === String(operator._id)));

  const created = await request.post("/api/v1/tasks")
    .set("Authorization", managerAuth)
    .send({
      title: "Count warehouse stock",
      description: "Count each shelf and report discrepancies to the manager.",
      taskType: "stock-counting",
      assignedTo: operator._id,
      company: adminUser.company,
      branch: branch._id,
      priority: "high",
    });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.title, "Count warehouse stock");
  assert.equal(created.body.data.description, "Count each shelf and report discrepancies to the manager.");
  assert.equal(created.body.data.taskType, "stock-counting");

  const details = await request.get(`/api/v1/tasks/${created.body.data._id}`).set("Authorization", operatorAuth);
  assert.equal(details.status, 200, JSON.stringify(details.body));
  assert.equal(details.body.data.title, "Count warehouse stock");
  assert.equal(details.body.data.description, "Count each shelf and report discrepancies to the manager.");
  assert.equal(details.body.data.assignedTo.name, operator.name);
  assert.equal(details.body.data.assignedTo.role, operator.role);
  assert.equal(details.body.data.assignedBy.name, warehouseManager.name);
  assert.equal(details.body.data.assignedBy.role, warehouseManager.role);
});

test("TK-10: completed work is visible for manager verification and cannot be self-verified", async () => {
  const manager = await User.create({
    name: "Verification Manager",
    email: `verification-manager${Date.now()}@example.com`,
    password: PASSWORD,
    role: "branch-manager",
    company: adminUser.company,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const assignee = await User.create({
    name: "Verification Assignee",
    email: `verification-assignee${Date.now()}@example.com`,
    password: PASSWORD,
    role: "warehouse-operator",
    company: adminUser.company,
    branch: branch._id,
    reportsTo: manager._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const login = async (user) => {
    const response = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return `Bearer ${response.body.data.token}`;
  };
  const managerAuth = await login(manager);
  const assigneeAuth = await login(assignee);
  const created = await request.post("/api/v1/tasks").set("Authorization", managerAuth).send({
    title: "Verify completed order work",
    taskType: "manual",
    assignedTo: assignee._id,
    company: adminUser.company,
    branch: branch._id,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.data._id;
  assert.equal((await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "accepted" })).status, 200);
  assert.equal((await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "in-progress" })).status, 200);
  const done = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "done" });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.data.status, "done");
  assert.ok(await Notification.exists({ user: manager._id, relatedId: taskId, relatedModel: "EmployeeTask" }));

  const detail = await request.get(`/api/v1/staff/team/${assignee._id}`).set("Authorization", managerAuth);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  assert.ok(detail.body.data.completed.some((task) => String(task._id) === String(taskId) && task.status === "done"));

  const selfVerify = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", assigneeAuth).send({ status: "completed" });
  assert.equal(selfVerify.status, 403, JSON.stringify(selfVerify.body));
  const verified = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", managerAuth).send({ status: "completed" });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.equal(verified.body.data.status, "completed");
  assert.equal(String(verified.body.data.verifiedBy), String(manager._id));
});

test("TK-11: stock-count work flows through parent approvals and is visible in the owner work chain", async () => {
  const owner = await User.create({
    name: "Workflow Owner",
    email: `workflow-owner${Date.now()}@example.com`,
    password: PASSWORD,
    role: "business-owner",
    company: adminUser.company,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const createManager = async (role, label, reportsTo, includeBranch = false) => {
    const employee = await User.create({
      name: label,
      email: `${label.toLowerCase().replace(/\s+/g, "-")}${Date.now()}@example.com`,
      password: PASSWORD,
      role,
      company: adminUser.company,
      branch: branch._id,
      assignedWarehouse: warehouse._id,
      reportsTo: reportsTo._id,
      isVerified: true,
      status: "active",
      isBlocked: false,
    });
    await EmployeeAssignment.create({
      employee: employee._id,
      role,
      ...(includeBranch ? { branch: branch._id } : {}),
      warehouse: warehouse._id,
      createdBy: adminUser._id,
    });
    return employee;
  };
  const branchManager = await createManager("branch-manager", "Chain Branch Manager", owner, true);
  const operationsManager = await createManager("operations-manager", "Chain Operations Manager", branchManager);
  const warehouseManager = await createManager("warehouse-manager", "Chain Warehouse Manager", operationsManager);
  const operator = await createManager("warehouse-operator", "Chain Warehouse Operator", warehouseManager);
  const login = async (user) => {
    const response = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return `Bearer ${response.body.data.token}`;
  };
  const branchManagerAuth = await login(branchManager);
  const operationsManagerAuth = await login(operationsManager);
  const warehouseManagerAuth = await login(warehouseManager);
  const operatorAuth = await login(operator);
  const ownerAuth = await login(owner);
  const create = (auth, body) => request.post("/api/v1/tasks").set("Authorization", auth).send(body);
  const start = async (auth, taskId) => {
    const accepted = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", auth).send({ status: "accepted" });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    const started = await request.patch(`/api/v1/tasks/${taskId}/status`).set("Authorization", auth).send({ status: "in_progress" });
    assert.equal(started.status, 200, JSON.stringify(started.body));
  };
  const rootResponse = await create(branchManagerAuth, {
    title: "Check warehouse stock",
    taskType: "stock-counting",
    assignedTo: operationsManager._id,
    company: adminUser.company,
    branch: branch._id,
    warehouse: warehouse._id,
  });
  assert.equal(rootResponse.status, 201, JSON.stringify(rootResponse.body));
  const rootId = rootResponse.body.data._id;
  const middleResponse = await create(operationsManagerAuth, {
    title: "Consolidate warehouse stock check",
    taskType: "stock-counting",
    assignedTo: warehouseManager._id,
    parentTask: rootId,
  });
  assert.equal(middleResponse.status, 201, JSON.stringify(middleResponse.body));
  const middleId = middleResponse.body.data._id;
  const leafResponse = await create(warehouseManagerAuth, {
    title: "Count physical stock",
    taskType: "stock-counting",
    assignedTo: operator._id,
    parentTask: middleId,
  });
  assert.equal(leafResponse.status, 201, JSON.stringify(leafResponse.body));
  const leafId = leafResponse.body.data._id;
  assert.equal(String((await EmployeeTask.findById(leafId)).parentTask), String(middleId));
  assert.equal(String((await EmployeeTask.findById(middleId)).parentTask), String(rootId));

  await start(operationsManagerAuth, rootId);
  await start(warehouseManagerAuth, middleId);
  const blockedParent = await request.post(`/api/v1/tasks/${middleId}/submit`)
    .set("Authorization", warehouseManagerAuth)
    .send({ result: { totalCountedQuantity: 20, notes: "Consolidated total" } });
  assert.equal(blockedParent.status, 409, JSON.stringify(blockedParent.body));

  const productId = new mongoose.Types.ObjectId();
  await Product.collection.insertOne({ _id: productId, name: "Counted test product", sku: "COUNT-1" });
  await Inventory.collection.insertOne({
    warehouse: warehouse._id,
    product: productId,
    physicalStock: 17,
    availableStock: 17,
  });
  await start(operatorAuth, leafId);
  const firstSubmission = await request.post(`/api/v1/tasks/${leafId}/submit`)
    .set("Authorization", operatorAuth)
    .send({ result: { totalCountedQuantity: 26, notes: "Initial count" } });
  assert.equal(firstSubmission.status, 200, JSON.stringify(firstSubmission.body));
  const returned = await request.post(`/api/v1/tasks/${leafId}/review`)
    .set("Authorization", warehouseManagerAuth)
    .send({ decision: "return", comment: "Please recount aisle B." });
  assert.equal(returned.status, 200, JSON.stringify(returned.body));
  assert.equal(returned.body.data.status, "returned-for-rework");
  assert.equal(returned.body.data.reviewComment, "Please recount aisle B.");

  const restarted = await request.patch(`/api/v1/tasks/${leafId}/status`)
    .set("Authorization", operatorAuth)
    .send({ status: "in_progress" });
  assert.equal(restarted.status, 200, JSON.stringify(restarted.body));
  const resubmitted = await request.post(`/api/v1/tasks/${leafId}/submit`)
    .set("Authorization", operatorAuth)
    .send({ result: { totalCountedQuantity: 21, notes: "Recount complete" } });
  assert.equal(resubmitted.status, 200, JSON.stringify(resubmitted.body));
  const managerView = await request.get(`/api/v1/tasks/${leafId}`).set("Authorization", warehouseManagerAuth);
  assert.equal(managerView.status, 200, JSON.stringify(managerView.body));
  assert.equal(managerView.body.data.result.stockComparison.systemQuantity, 17);
  assert.equal(managerView.body.data.result.stockComparison.countedQuantity, 21);
  assert.equal(managerView.body.data.result.stockComparison.difference, 4);
  const approvedLeaf = await request.post(`/api/v1/tasks/${leafId}/review`)
    .set("Authorization", warehouseManagerAuth)
    .send({ decision: "approve" });
  assert.equal(approvedLeaf.status, 200, JSON.stringify(approvedLeaf.body));
  assert.equal(approvedLeaf.body.data.result.stockComparison.difference, 4);

  const submittedMiddle = await request.post(`/api/v1/tasks/${middleId}/submit`)
    .set("Authorization", warehouseManagerAuth)
    .send({ result: { totalCountedQuantity: 21, notes: "Operator count reviewed against inventory" } });
  assert.equal(submittedMiddle.status, 200, JSON.stringify(submittedMiddle.body));
  assert.equal((await request.post(`/api/v1/tasks/${middleId}/review`).set("Authorization", operationsManagerAuth)
    .send({ decision: "approve" })).status, 200);
  const submittedRoot = await request.post(`/api/v1/tasks/${rootId}/submit`)
    .set("Authorization", operationsManagerAuth)
    .send({ result: { totalCountedQuantity: 21, notes: "Warehouse count consolidated" } });
  assert.equal(submittedRoot.status, 200, JSON.stringify(submittedRoot.body));
  assert.equal((await request.post(`/api/v1/tasks/${rootId}/review`).set("Authorization", branchManagerAuth)
    .send({ decision: "approve" })).status, 200);

  const overview = await request.get(`/api/v1/staff/work-overview?employee=${operator._id}`)
    .set("Authorization", ownerAuth);
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  const operatorOverview = overview.body.data.employees.find((row) => String(row.employee._id) === String(operator._id));
  assert.ok(operatorOverview);
  const operatorTask = operatorOverview.tasks.find((task) => String(task._id) === String(leafId));
  assert.ok(operatorTask);
  assert.equal(operatorTask.workChain.length, 3);
  assert.deepEqual(operatorTask.workChain.map((task) => task.status), ["approved", "approved", "approved"]);
  assert.equal(operatorTask.result.stockComparison.difference, 4);
  assert.ok(await Notification.exists({ user: branchManager._id, relatedId: rootId, title: /Work submitted/ }));
  assert.ok(await AuditLog.exists({ action: "employee-task.submit", entityId: leafId }));
});

test("teardown", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
