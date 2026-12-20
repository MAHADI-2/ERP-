import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createServer } from "node:http";
import supertest from "supertest";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Order from "../src/model/Order.js";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";
import GoodsReceivedNote from "../src/model/GoodsReceivedNote.js";
import Shipment from "../src/model/Shipment.js";
import EmployeeTask from "../src/model/EmployeeTask.js";
import AuditLog from "../src/model/AuditLog.js";
import Notification from "../src/model/Notification.js";
import SystemSetting from "../src/model/SystemSetting.js";
import SupportTicket from "../src/model/SupportTicket.js";
import LeaveRequest from "../src/model/LeaveRequest.js";
import Payroll from "../src/model/Payroll.js";

test.after(async () => {
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

let mongod;
let server;
let request;
let company;
let branchA;
let branchB;
let warehouseA;
let managerA;
let managerB;
let owner;
let employeeA;
let employeeA2;
let employeeB;
let productManager;
let managerToken;
let employeeToken;
let productManagerToken;

const PASSWORD = "StrongPass123!";
let emailCounter = 0;
let taskCounter = 0;
const createUser = (role, branch, overrides = {}) => User.create({
  name: `${role} ${++emailCounter}`,
  email: `team-monitor-${emailCounter}@example.com`,
  password: PASSWORD,
  role,
  company: company._id,
  ...(branch ? { branch: branch._id } : {}),
  ...overrides,
  isVerified: true,
  status: "active",
  isBlocked: false,
});
const login = async (user) => {
  const response = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
  assert.equal(response.status, 200, response.body.message);
  return response.body.data.token;
};
const taskFor = async (overrides = {}) => EmployeeTask.create({
  taskNumber: `TEAM-${String(++taskCounter).padStart(4, "0")}`,
  title: "Test work item",
  taskType: "order-picking",
  assignedTo: employeeA._id,
  assignedToName: employeeA.name,
  assignedBy: managerA._id,
  assignedByName: managerA.name,
  company: company._id,
  branch: branchA._id,
  status: "assigned",
  history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date() }],
  ...overrides,
});

test("setup team work-monitor fixture records", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "Team Monitor Company", defaultCurrency: "BDT", isActive: true });
  const division = new mongoose.Types.ObjectId();
  const district = new mongoose.Types.ObjectId();
  branchA = await Branch.create({
    company: company._id,
    name: "Team Branch A",
    code: "TMA",
    address: { division, district, city: "Dhaka" },
    isActive: true,
  });
  branchB = await Branch.create({
    company: company._id,
    name: "Team Branch B",
    code: "TMB",
    address: { division, district, city: "Chattogram" },
    isActive: true,
  });
  warehouseA = await Warehouse.create({
    name: "Team Warehouse A",
    code: "TMWA",
    company: company._id,
    branch: branchA._id,
    division,
    district,
    address: "Dhaka",
  });
  owner = await createUser("business-owner", null);
  managerA = await createUser("branch-manager", branchA, { reportsTo: owner._id });
  managerB = await createUser("branch-manager", branchB, { reportsTo: owner._id });
  employeeA = await createUser("warehouse-operator", branchA, { reportsTo: managerA._id });
  employeeA2 = await createUser("warehouse-operator", branchA, { reportsTo: managerA._id });
  employeeB = await createUser("warehouse-operator", branchB, { reportsTo: managerB._id });
  productManager = await createUser("product-manager", branchA, { reportsTo: owner._id });
  managerToken = await login(managerA);
  employeeToken = await login(employeeA);
  productManagerToken = await login(productManager);

  await EmployeeTask.create({
    taskNumber: `TEAM-${String(++taskCounter).padStart(4, "0")}`,
    title: "Work item in Branch B",
    taskType: "order-picking",
    assignedTo: employeeB._id,
    assignedBy: employeeB._id,
    company: company._id,
    branch: branchB._id,
    status: "assigned",
    history: [{ status: "assigned", actor: employeeB._id, actorName: employeeB.name, at: new Date(Date.now() - 10 * 3600000) }],
  });
  await AuditLog.create([
    { user: employeeA._id, company: company._id, userName: employeeA.name, action: "order.process", entity: "Order", entityId: new mongoose.Types.ObjectId(), branch: branchA._id, timestamp: new Date() },
    { user: employeeB._id, company: company._id, userName: employeeB.name, action: "order.process", entity: "Order", entityId: new mongoose.Types.ObjectId(), branch: branchB._id, timestamp: new Date() },
  ]);
  await SystemSetting.create([
    { company: company._id, key: "team.sla.pick-not-started-hours", value: 4, type: "number", category: "team-sla" },
    { company: company._id, key: "team.sla.order-processing-hours", value: 24, type: "number", category: "team-sla" },
  ]);
});

test("work counts include real operational records only from the manager's warehouses", async () => {
  const now = new Date();
  await taskFor({ title: "Work count assigned task", status: "assigned" });
  await taskFor({
    title: "Work count submitted task",
    status: "submitted",
    history: [
      { status: "assigned", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: now },
      { status: "submitted", actor: employeeA._id, actorName: employeeA.name, assignedTo: employeeA._id, at: now },
    ],
  });
  await taskFor({
    title: "Work count approved task",
    status: "approved",
    history: [
      { status: "assigned", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: now },
      { status: "approved", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: now },
    ],
  });
  await taskFor({
    title: "Work count returned task",
    status: "returned-for-rework",
    history: [
      { status: "assigned", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: now },
      { status: "returned-for-rework", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: now },
    ],
  });
  await taskFor({
    title: "Work count overdue task",
    status: "assigned",
    dueDate: new Date(Date.now() - 60_000),
  });
  const warehouseB = await Warehouse.create({
    name: "Team Warehouse B",
    code: "TMWB",
    company: company._id,
    branch: branchB._id,
    division: new mongoose.Types.ObjectId(),
    district: new mongoose.Types.ObjectId(),
    address: "Chattogram",
  });
  const makeOrder = (orderNumber, warehouse) => Order.create({
    orderNumber,
    company: company._id,
    warehouse: warehouse._id,
    items: [],
    shippingAddress: { name: "Buyer", phone: "+8801700000000", address: "Address", city: "Dhaka" },
  });
  const inScopeOrder = await makeOrder("WORK-COUNT-IN-SCOPE", warehouseA);
  const outOfScopeOrder = await makeOrder("WORK-COUNT-OUT-OF-SCOPE", warehouseB);
  await OrderStatusHistory.create([
    { order: inScopeOrder._id, actor: employeeA._id, status: "picking", occurredAt: new Date() },
    { order: inScopeOrder._id, actor: employeeA._id, status: "packed", occurredAt: new Date() },
    { order: outOfScopeOrder._id, actor: employeeA._id, status: "picking", occurredAt: new Date() },
  ]);
  const purchaseOrder = new mongoose.Types.ObjectId();
  const supplier = new mongoose.Types.ObjectId();
  await GoodsReceivedNote.create([
    {
      grnNumber: "WORK-COUNT-IN-SCOPE",
      purchaseOrder,
      supplier,
      warehouse: warehouseA._id,
      receivedBy: employeeA._id,
      receivedAt: new Date(),
      status: "completed",
    },
    {
      grnNumber: "WORK-COUNT-OUT-OF-SCOPE",
      purchaseOrder: new mongoose.Types.ObjectId(),
      supplier,
      warehouse: warehouseB._id,
      receivedBy: employeeA._id,
      receivedAt: new Date(),
      status: "completed",
    },
  ]);
  await Shipment.create([
    {
      shipmentNumber: "WORK-COUNT-IN-SCOPE",
      order: inScopeOrder._id,
      warehouse: warehouseA._id,
      updatedBy: employeeA._id,
      status: "delivered",
    },
    {
      shipmentNumber: "WORK-COUNT-OUT-OF-SCOPE",
      order: outOfScopeOrder._id,
      warehouse: warehouseB._id,
      updatedBy: employeeA._id,
      status: "delivered",
    },
  ]);

  const response = await request.get("/api/v1/staff/team")
    .set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const counts = response.body.data.items.find((employee) => String(employee._id) === String(employeeA._id));
  assert.equal(counts.ordersPicked, 1);
  assert.equal(counts.ordersPacked, 1);
  assert.equal(counts.grns, 1);
  assert.equal(counts.shipments, 1);
  assert.equal(counts.assigned, 5);
  assert.equal(counts.submitted, 1);
  assert.equal(counts.approved, 1);
  assert.equal(counts.returned, 1);
  assert.equal(counts.overdue, 1);
});

test("team list and activity are restricted to the manager's own branch", async () => {
  const response = await request.get("/api/v1/staff/team").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const employees = response.body.data.items;
  assert.ok(employees.some((employee) => String(employee._id) === String(employeeA._id)));
  assert.ok(!employees.some((employee) => String(employee._id) === String(employeeB._id)));
  const filtered = await request.get("/api/v1/staff/team?role=warehouse-operator&status=active&limit=1&page=1")
    .set("Authorization", `Bearer ${managerToken}`);
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.data.items.length, 1);
  assert.equal(filtered.body.data.total, 2);
  const workspace = await request.get("/api/v1/me/workspace").set("Authorization", `Bearer ${managerToken}`);
  assert.ok(workspace.body.data.permissions.includes("team.view"));
  assert.ok(workspace.body.data.permissions.includes("team.reassign"));
  assert.ok(workspace.body.data.permissions.includes("team.remind"));
  assert.ok(workspace.body.data.menu.some((item) => item.label === "My Team" && item.route === "/staff/team"));
  const detail = await request.get(`/api/v1/staff/team/${employeeA._id}`).set("Authorization", `Bearer ${managerToken}`);
  assert.equal(detail.status, 200, detail.body.message);
  assert.ok(detail.body.data.activity.items.some((event) => String(event.branch) === String(branchA._id)));
  assert.ok(!detail.body.data.activity.items.some((event) => String(event.branch) === String(branchB._id)));
  const crossBranch = await request.get(`/api/v1/staff/team/${employeeB._id}`).set("Authorization", `Bearer ${managerToken}`);
  assert.equal(crossBranch.status, 404);
  const branchFilter = await request.get(`/api/v1/staff/team?branch=${branchB._id}`).set("Authorization", `Bearer ${managerToken}`);
  assert.equal(branchFilter.status, 403);
});

test("branch manager dashboard roster includes only reporting employees in their branch", async () => {
  const response = await request.get("/api/v1/staff/dashboard").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const roster = response.body.data.roleData.teamRoster;
  const rosterIds = roster.map((employee) => String(employee._id));

  assert.ok(rosterIds.includes(String(employeeA._id)));
  assert.ok(rosterIds.includes(String(employeeA2._id)));
  assert.ok(!rosterIds.includes(String(employeeB._id)));
});

test("stuck detection respects fixtures immediately above and below configured SLA thresholds", async () => {
  const now = Date.now();
  await taskFor({
    title: "Pick just over SLA",
    history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date(now - 4.1 * 3600000) }],
  });
  await taskFor({
    title: "Pick just under threshold",
    history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date(now - 3.99 * 3600000) }],
  });
  await taskFor({
    title: "Pick just under SLA",
    history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date(now - 3.9 * 3600000) }],
  });
  await taskFor({
    title: "Order just over SLA",
    taskType: "order-processing",
    history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date(now - 24.1 * 3600000) }],
  });
  await taskFor({
    title: "Order just under SLA",
    taskType: "order-processing",
    history: [{ status: "assigned", actor: managerA._id, actorName: managerA.name, at: new Date(now - 23.9 * 3600000) }],
  });

  const response = await request.get("/api/v1/staff/team/stuck").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const titles = response.body.data.items.map((item) => item.title);
  assert.ok(titles.includes("Pick just over SLA"));
  assert.ok(titles.includes("Order just over SLA"));
  assert.ok(!titles.includes("Pick just under threshold"));
  assert.ok(!titles.includes("Pick just under SLA"));
  assert.ok(!titles.includes("Order just under SLA"));
  assert.ok(!titles.includes("Work item in Branch B"));
  assert.ok(response.body.data.items.every((item) => item.thresholdHours > 0 && item.waitingOn && item.reason));
});

test("stuck detection includes scoped tickets above the SLA and excludes tickets below it", async () => {
  const now = Date.now();
  await SupportTicket.create([
    {
      ticketNumber: "TEAM-TICKET-OLD",
      customer: employeeA._id,
      subject: "Old team ticket",
      description: "Waiting for support action",
      assignedTo: employeeA._id,
      status: "open",
      createdAt: new Date(now - 24.1 * 3600000),
      updatedAt: new Date(now - 24.1 * 3600000),
    },
    {
      ticketNumber: "TEAM-TICKET-NEW",
      customer: employeeA._id,
      subject: "New team ticket",
      description: "Within the support SLA",
      assignedTo: employeeA._id,
      status: "open",
      createdAt: new Date(now - 23.9 * 3600000),
      updatedAt: new Date(now - 23.9 * 3600000),
    },
    {
      ticketNumber: "TEAM-TICKET-OTHER-BRANCH",
      customer: employeeB._id,
      subject: "Other branch ticket",
      description: "Must not leak into branch A",
      assignedTo: employeeB._id,
      status: "open",
      createdAt: new Date(now - 48 * 3600000),
      updatedAt: new Date(now - 48 * 3600000),
    },
  ]);
  const response = await request.get("/api/v1/staff/team/stuck").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const titles = response.body.data.items.map((item) => item.title);
  assert.ok(titles.includes("TEAM-TICKET-OLD: Old team ticket"));
  assert.ok(!titles.includes("TEAM-TICKET-NEW: New team ticket"));
  assert.ok(!titles.includes("TEAM-TICKET-OTHER-BRANCH: Other branch ticket"));
});

test("reassignment creates an audit record and a reminder creates an in-app notification", async () => {
  const task = await taskFor({ title: "Audited reassignment item" });
  const reassigned = await request.patch(`/api/v1/staff/team/work/${task._id}/reassign`)
    .set("Authorization", `Bearer ${managerToken}`)
    .send({ assignedTo: String(employeeA2._id), note: "Move to second picker" });
  assert.equal(reassigned.status, 200, reassigned.body.message);
  assert.equal(String(reassigned.body.data.assignedTo), String(employeeA2._id));
  const audit = await AuditLog.findOne({ action: "team.work.reassign", entityId: task._id });
  assert.ok(audit);

  const reminder = await request.post(`/api/v1/staff/team/work/${task._id}/remind`)
    .set("Authorization", `Bearer ${managerToken}`);
  assert.equal(reminder.status, 201, reminder.body.message);
  const notification = await Notification.findOne({ user: employeeA2._id, relatedId: task._id, relatedModel: "EmployeeTask" });
  assert.ok(notification);
  assert.match(notification.title, /Reminder/);
});

test("blocked and overdue work is visible to the reporting manager, not other branches", async () => {
  const task = await taskFor({
    title: "Blocked overdue work",
    status: "blocked",
    blockedReason: "Waiting for a damaged-item inspection",
    dueDate: new Date(Date.now() - 60_000),
  });
  const response = await request.get("/api/v1/staff/team/overdue").set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const item = response.body.data.items.find((entry) => String(entry._id) === String(task._id));
  assert.ok(item);
  assert.equal(item.status, "blocked");
  assert.match(item.reason || item.blockedReason || "", /damaged-item inspection/);

  const otherBranchManagerToken = await login(managerB);
  const otherBranch = await request.get("/api/v1/staff/team/overdue")
    .set("Authorization", `Bearer ${otherBranchManagerToken}`);
  assert.equal(otherBranch.status, 200);
  assert.ok(!otherBranch.body.data.items.some((entry) => String(entry._id) === String(task._id)));
});

test("team reassignment rejects employees in another branch or outside the reporting hierarchy", async () => {
  const task = await taskFor({ title: "Hierarchy-scoped reassignment" });
  const crossBranch = await request.patch(`/api/v1/staff/team/work/${task._id}/reassign`)
    .set("Authorization", `Bearer ${managerToken}`)
    .send({ assignedTo: String(employeeB._id) });
  assert.equal(crossBranch.status, 404);
  const unrelated = await createUser("warehouse-operator", branchA);
  const outsideTeam = await request.patch(`/api/v1/staff/team/work/${task._id}/reassign`)
    .set("Authorization", `Bearer ${managerToken}`)
    .send({ assignedTo: String(unrelated._id) });
  assert.equal(outsideTeam.status, 404);
});

test("roles without team.view and employees cannot open the team monitor", async () => {
  const deniedProductManager = await request.get("/api/v1/staff/team").set("Authorization", `Bearer ${productManagerToken}`);
  assert.equal(deniedProductManager.status, 403);
  const deniedEmployee = await request.get("/api/v1/staff/team").set("Authorization", `Bearer ${employeeToken}`);
  assert.equal(deniedEmployee.status, 403);
  const myWork = await request.get("/api/v1/staff/my-work").set("Authorization", `Bearer ${employeeToken}`);
  assert.equal(myWork.status, 200, myWork.body.message);
});

test("team detail shows the employee's submitted typed work result", async () => {
  const task = await taskFor({
    title: "Submitted daily work with result",
    taskType: "daily-report",
    status: "submitted",
    submittedAt: new Date(),
    submittedBy: employeeA._id,
    result: { text: "Picked 12 units and packed 10 units", notes: "Two units await a replacement box", totalCountedQuantity: undefined },
  });
  const response = await request.get(`/api/v1/staff/team/${employeeA._id}`)
    .set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  const submittedTask = response.body.data.completed.find((item) => String(item._id) === String(task._id));
  assert.ok(submittedTask);
  assert.equal(submittedTask.result.text, "Picked 12 units and packed 10 units");
  assert.equal(submittedTask.result.notes, "Two units await a replacement box");
  assert.equal(submittedTask.status, "submitted");
});

test("team detail and last activity include real task submission history", async () => {
  const submittedAt = new Date();
  const task = await taskFor({
    title: "Task history activity",
    taskType: "manual",
    status: "submitted",
    submittedAt,
    submittedBy: employeeA._id,
    history: [
      { status: "assigned", actor: managerA._id, actorName: managerA.name, assignedTo: employeeA._id, at: new Date(submittedAt.getTime() - 60000) },
      { status: "submitted", actor: employeeA._id, actorName: employeeA.name, assignedTo: employeeA._id, at: submittedAt, note: "Result submitted" },
    ],
  });
  const response = await request.get(`/api/v1/staff/team/${employeeA._id}`)
    .set("Authorization", `Bearer ${managerToken}`);
  assert.equal(response.status, 200, response.body.message);
  assert.ok(response.body.data.activity.items.some((event) =>
    event.entity === "EmployeeTask"
    && String(event.entityId) === String(task._id)
    && event.action === "employee-task.submitted"
  ));
  const roster = await request.get("/api/v1/staff/team")
    .set("Authorization", `Bearer ${managerToken}`);
  const employee = roster.body.data.items.find((item) => String(item._id) === String(employeeA._id));
  assert.ok(employee.activity.lastActivityAt);
  assert.ok((employee.activity.byType.tasks || 0) >= 1);
});

test("work overview includes employee leave decisions and payroll history", async () => {
  await LeaveRequest.create({
    employee: employeeA._id,
    company: company._id,
    branch: branchA._id,
    leaveType: "sick",
    fromDate: "2026-12-10",
    toDate: "2026-12-11",
    days: 2,
    reason: "Medical treatment",
    status: "approved",
    reviewedBy: managerA._id,
    reviewedAt: new Date("2026-12-09T10:00:00Z"),
  });
  await Payroll.create({
    employee: employeeA._id,
    company: company._id,
    period: "2026-12",
    currency: "BDT",
    basicSalary: 30000,
    grossSalary: 30000,
    totalDeductions: 2000,
    netSalary: 28000,
    status: "paid",
    paidAmount: 28000,
    paidAt: new Date("2026-12-31T10:00:00Z"),
    paidBy: owner._id,
    generatedBy: owner._id,
  });
  const ownerLogin = await login(owner);
  const response = await request.get("/api/v1/staff/work-overview")
    .set("Authorization", `Bearer ${ownerLogin}`)
    .query({ employee: employeeA._id, from: "2026-12-01T00:00:00.000Z", to: "2026-12-31T23:59:59.999Z" });
  assert.equal(response.status, 200, response.body.message);
  const employeeReport = response.body.data.employees.find((item) => String(item.employee._id) === String(employeeA._id));
  assert.ok(employeeReport);
  assert.ok(employeeReport.leaveRequests.some((item) => item.leaveType === "sick" && item.status === "approved"));
  const payrollRecord = employeeReport.payroll.find((item) => item.period === "2026-12" && item.status === "paid");
  assert.ok(payrollRecord);
  assert.equal(payrollRecord.paidAmount, 28000);
  assert.ok(payrollRecord.paidAt);
  assert.equal(payrollRecord.generatedAt, undefined);
  assert.equal(payrollRecord.createdAt, undefined);
  assert.equal(payrollRecord.updatedAt, undefined);
});

test("teardown team work-monitor fixture records", async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
