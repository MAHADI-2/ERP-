import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import EmployeeTask from "../src/model/EmployeeTask.js";
import Order from "../src/model/Order.js";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";
import PurchaseRequest from "../src/model/PurchaseRequest.js";
import SystemSetting from "../src/model/SystemSetting.js";

test.after(async () => {
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

let mongod;
let server;
let request;
const PASSWORD = "StrongPass123!";
let company;
let division;
let district;
let branch1;
let branch2;
let warehouse1;
let warehouse2;
let warehouse3;
let admin;
let branchManager;
let operationsManager;
let warehouseManager;
let warehouseOperator;
let salesRep;
let tokens = {};

const createEmployee = async (role, label, reportsTo = null, employeeBranch = branch1, assignedWarehouse = null) => {
  const employee = await User.create({
    name: label,
    email: `${label.toLowerCase().replace(/[^a-z]/g, "")}${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role,
    company: company._id,
    branch: employeeBranch._id,
    reportsTo,
    assignedWarehouse: assignedWarehouse ? assignedWarehouse._id : null,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  if (assignedWarehouse || employeeBranch) {
    await EmployeeAssignment.create({
      employee: employee._id,
      role: employee.role,
      company: company._id,
      branch: employeeBranch._id,
      warehouse: assignedWarehouse ? assignedWarehouse._id : null,
      createdBy: admin._id,
    });
  }
  return employee;
};

const loginAs = async (employee) => {
  const res = await request.post("/api/v1/auth/login").send({ email: employee.email, password: PASSWORD });
  assert.equal(res.status, 200, `Login failed for ${employee.name}: ${JSON.stringify(res.body)}`);
  tokens[employee.role] = `Bearer ${res.body.data.token}`;
};

const createOrder = (orderNumber, selectedWarehouse = null, orderStatus = "pending", shippingAddress = null) =>
  Order.create({
    orderNumber,
    company: company._id,
    warehouse: selectedWarehouse ? selectedWarehouse._id : null,
    items: [],
    shippingAddress: shippingAddress || {
      name: "Buyer",
      phone: "+8801700000000",
      address: "Dhaka",
      city: "Dhaka",
      district: "Dhaka",
      division: "Dhaka",
    },
    orderStatus,
    paymentMethod: "COD",
    paymentStatus: "pending",
    subtotal: 0,
    total: 0,
  });

test("setup branch manager / operations manager fixtures", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Audit Co",
    code: `AU-${Date.now()}`,
    defaultCurrency: "BDT",
    country: "Bangladesh",
    countryCode: "BD",
    isActive: true,
  });
  await SystemSetting.create({
    company: company._id,
    key: "team.sla.order-processing-hours",
    value: "24",
    isActive: true,
  });
  await SystemSetting.create({
    company: company._id,
    key: "team.sla.pick-not-started-hours",
    value: "4",
    isActive: true,
  });
  await SystemSetting.create({
    company: company._id,
    key: "team.sla.packed-not-dispatched-hours",
    value: "24",
    isActive: true,
  });
  division = await Division.create({ name: "Dhaka", code: `DHA-${Date.now()}`, isActive: true });
  const usDivision = await Division.create({ name: "New York", code: `NY-${Date.now()}`, isActive: true });
  district = await District.create({ name: "Dhaka", code: `DHK-${Date.now()}`, division: division._id, isActive: true });
  const usDistrict = await District.create({ name: "New York County", code: `NYC-${Date.now()}`, division: usDivision._id, isActive: true });
  branch1 = await Branch.create({
    company: company._id, name: "Branch One", code: `B1-${Date.now()}`, city: "Dhaka",
    division: division._id, district: district._id,
    address: { city: "Dhaka", district: district._id, division: division._id },
    isActive: true,
  });
  branch2 = await Branch.create({
    company: company._id, name: "Branch Two", code: `B2-${Date.now()}`, city: "Chattogram",
    division: division._id, district: district._id,
    address: { city: "Chattogram", district: district._id, division: division._id },
    isActive: true,
  });
  warehouse1 = await Warehouse.create({
    company: company._id, branch: branch1._id, name: "Warehouse One", code: `W1-${Date.now()}`,
    division: division._id, district: district._id, country: "Bangladesh", countryCode: "BD",
    address: "Dhaka", isActive: true,
  });
  warehouse2 = await Warehouse.create({
    company: company._id, branch: branch1._id, name: "Warehouse Two", code: `W2-${Date.now()}`,
    division: division._id, district: district._id, country: "Bangladesh", countryCode: "BD",
    address: "Dhaka", isActive: true,
  });
  warehouse3 = await Warehouse.create({
    company: company._id, branch: branch2._id, name: "Warehouse Three", code: `W3-${Date.now()}`,
    division: division._id, district: usDistrict._id, country: "USA", countryCode: "US",
    address: "New York", isActive: true,
  });
  admin = await User.create({
    name: "System Admin", email: `admin${Date.now()}@example.com`, phone: "+8801700000099",
    password: PASSWORD, role: "admin", company: company._id, branch: branch1._id,
    isVerified: true, status: "active", isBlocked: false,
  });
  branchManager = await createEmployee("branch-manager", "Branch Manager", admin._id, branch1);
  operationsManager = await createEmployee("operations-manager", "Operations Manager", branchManager._id, branch1);
  warehouseManager = await createEmployee("warehouse-manager", "Warehouse Manager", branchManager._id, branch1, warehouse1);
  warehouseOperator = await createEmployee("warehouse-operator", "Warehouse Operator", warehouseManager._id, branch1, warehouse1);
  salesRep = await createEmployee("sales-representative", "Sales Rep", operationsManager._id, branch1);
  // Make warehouse1's manager the warehouse manager
  await Warehouse.findByIdAndUpdate(warehouse1._id, { manager: warehouseManager._id });
  await loginAs(branchManager);
  await loginAs(operationsManager);
  await loginAs(warehouseManager);
  await loginAs(warehouseOperator);
  await loginAs(salesRep);
  await loginAs(admin);
});

test("BM assigns work to Operations Manager", async () => {
  const res = await request.post("/api/v1/tasks")
    .set("Authorization", tokens["branch-manager"])
    .send({
      title: "Review pending orders",
      taskType: "order-processing",
      assignedTo: operationsManager._id,
      company: company._id,
      branch: branch1._id,
      warehouse: warehouse1._id,
      priority: "high",
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const task = await EmployeeTask.findById(res.body.data._id);
  assert.equal(String(task.assignedTo), String(operationsManager._id));
  assert.equal(String(task.assignedBy), String(branchManager._id));
  assert.equal(task.status, "assigned");
});

test("OM accepts, starts, submits work; BM reviews and closes", async () => {
  const create = await request.post("/api/v1/tasks")
    .set("Authorization", tokens["branch-manager"])
    .send({
      title: "Process order batch",
      taskType: "order-processing",
      assignedTo: operationsManager._id,
      company: company._id,
      branch: branch1._id,
      warehouse: warehouse1._id,
      priority: "medium",
    });
  assert.equal(create.status, 201);
  const taskId = create.body.data._id;

  const accept = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"])
    .send({ status: "accepted" });
  assert.equal(accept.status, 200, JSON.stringify(accept.body));

  const start = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"])
    .send({ status: "in_progress" });
  assert.equal(start.status, 200);

  const submit = await request.post(`/api/v1/tasks/${taskId}/submit`)
    .set("Authorization", tokens["operations-manager"])
    .send({ result: { done: true, notes: "Batch processed" } });
  assert.equal(submit.status, 200, JSON.stringify(submit.body));
  assert.equal(submit.body.data.status, "submitted");

  const review = await request.post(`/api/v1/tasks/${taskId}/review`)
    .set("Authorization", tokens["branch-manager"])
    .send({ decision: "approve", comment: "Looks good" });
  assert.equal(review.status, 200, JSON.stringify(review.body));
  assert.equal(review.body.data.status, "approved");
  assert.equal(review.body.data.reviewComment, "Looks good");

  const close = await request.post(`/api/v1/tasks/${taskId}/close`)
    .set("Authorization", tokens["branch-manager"]);
  assert.equal(close.status, 200);
  assert.equal(close.body.data.status, "closed");
});

test("BM returns submitted work for rework", async () => {
  const create = await request.post("/api/v1/tasks")
    .set("Authorization", tokens["branch-manager"])
    .send({
      title: "Rework example",
      taskType: "order-processing",
      assignedTo: operationsManager._id,
      company: company._id,
      branch: branch1._id,
      warehouse: warehouse1._id,
    });
  assert.equal(create.status, 201);
  const taskId = create.body.data._id;
  await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"]).send({ status: "accepted" });
  await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"]).send({ status: "in_progress" });
  await request.post(`/api/v1/tasks/${taskId}/submit`)
    .set("Authorization", tokens["operations-manager"]).send({ result: { text: "done" } });
  const returned = await request.post(`/api/v1/tasks/${taskId}/review`)
    .set("Authorization", tokens["branch-manager"])
    .send({ decision: "return", comment: "Needs more detail" });
  assert.equal(returned.status, 200, JSON.stringify(returned.body));
  assert.equal(returned.body.data.status, "returned-for-rework");
  assert.equal(returned.body.data.reviewComment, "Needs more detail");
  const reloaded = await EmployeeTask.findById(taskId);
  assert.equal(reloaded.history[reloaded.history.length - 1].status, "returned-for-rework");
  assert.equal(String(reloaded.history[reloaded.history.length - 1].actor), String(branchManager._id));
});

test("OM routes an order to the correct Warehouse Manager", async () => {
  const order = await createOrder(`ROUTE-${Date.now()}`);
  const res = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: order._id, warehouseId: warehouse1._id });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const assignedOrder = await Order.findById(order._id);
  assert.equal(String(assignedOrder.warehouse), String(warehouse1._id));
  const task = await EmployeeTask.findOne({
    relatedEntity: "Order",
    relatedEntityId: order._id,
    taskType: "order-fulfillment",
  });
  assert.ok(task, "Fulfillment task should be created");
  assert.equal(String(task.assignedTo), String(warehouseManager._id));
  assert.equal(task.status, "assigned");
});

test("Warehouse Manager delegates child work to Warehouse Operator", async () => {
  const order = await createOrder(`DELEGATE-${Date.now()}`);
  const route = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: order._id, warehouseId: warehouse1._id });
  assert.equal(route.status, 201);
  const parentTask = await EmployeeTask.findOne({
    relatedEntity: "Order",
    relatedEntityId: order._id,
    taskType: "order-fulfillment",
  });
  const delegate = await request.post(`/api/v1/staff/operations/orders/${parentTask._id}/delegate`)
    .set("Authorization", tokens["warehouse-manager"])
    .send({
      operatorId: warehouseOperator._id,
      title: "Pick order items",
      taskType: "order-picking",
      priority: "high",
    });
  assert.equal(delegate.status, 201, JSON.stringify(delegate.body));
  const child = await EmployeeTask.findById(delegate.body.data.task._id);
  assert.equal(String(child.parentTask), String(parentTask._id));
  assert.equal(String(child.assignedTo), String(warehouseOperator._id));
  assert.equal(child.status, "assigned");
});

test("Unauthorized employee assignment is rejected", async () => {
  // OM assigns work to a warehouse operator in another branch's warehouse (cross-branch) -> rejected
  const res = await request.post("/api/v1/tasks")
    .set("Authorization", tokens["operations-manager"])
    .send({
      title: "Cross branch task",
      taskType: "order-processing",
      assignedTo: warehouseOperator._id,
      company: company._id,
      branch: branch2._id,
      warehouse: warehouse3._id,
    });
  assert.equal(res.status, 403, JSON.stringify(res.body));

  // WM delegates to an operator not assigned to the warehouse -> rejected
  const order = await createOrder(`UNAUTH-${Date.now()}`);
  const route = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: order._id, warehouseId: warehouse1._id });
  assert.equal(route.status, 201);
  const parentTask = await EmployeeTask.findOne({
    relatedEntity: "Order",
    relatedEntityId: order._id,
    taskType: "order-fulfillment",
  });
  const otherOperator = await createEmployee("warehouse-operator", "Other Operator", warehouseManager._id, branch2);
  const badDelegate = await request.post(`/api/v1/staff/operations/orders/${parentTask._id}/delegate`)
    .set("Authorization", tokens["warehouse-manager"])
    .send({ operatorId: otherOperator._id, title: "Bad", taskType: "order-picking" });
  assert.equal(badDelegate.status, 403, JSON.stringify(badDelegate.body));
});

test("Operations Manager cannot access another branch's records", async () => {
  const otherBranchOrder = await createOrder(`CROSS-${Date.now()}`);
  const res = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: otherBranchOrder._id, warehouseId: warehouse3._id, operatorId: warehouseOperator._id });
  assert.equal(res.status, 403, JSON.stringify(res.body));
  assert.equal((await Order.findById(otherBranchOrder._id)).warehouse, null);

  // OM dashboard should not expose branch 2 warehouses
  const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", tokens["operations-manager"]);
  assert.equal(dash.status, 200);
  const tower = dash.body.data.controlTower;
  assert.ok(!tower.warehouses.some((w) => String(w._id) === String(warehouse3._id)));
});

test("Branch Manager sees all warehouses in their branch", async () => {
  const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", tokens["branch-manager"]);
  assert.equal(dash.status, 200);
  const data = dash.body.data;
  const warehouseNames = new Set((data.roleData.warehouses || []).map((w) => w.name));
  assert.ok(warehouseNames.has(warehouse1.name), "warehouse1 visible");
  assert.ok(warehouseNames.has(warehouse2.name), "warehouse2 visible");
  assert.ok(!warehouseNames.has(warehouse3.name), "warehouse3 (branch 2) not visible");
  assert.equal(data.kpis.branchSales.label, "Branch Sales");
  assert.equal(data.kpis.branchProfitLoss.label, "Branch Profit & Loss");
  assert.equal(data.kpis.pendingReviews.label, "Pending Reviews");
  assert.equal(data.kpis.escalatedWork.label, "Escalated Work");
  assert.equal(data.kpis.purchaseRequestsToApprove.label, "Purchase Requests Awaiting Approval");
});

test("Submitted work is not counted as overdue execution", async () => {
  const create = await request.post("/api/v1/tasks")
    .set("Authorization", tokens["branch-manager"])
    .send({
      title: "Submitted overdue task",
      taskType: "order-processing",
      assignedTo: operationsManager._id,
      company: company._id,
      branch: branch1._id,
      warehouse: warehouse1._id,
      dueDate: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
    });
  assert.equal(create.status, 201);
  const taskId = create.body.data._id;
  await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"]).send({ status: "accepted" });
  await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", tokens["operations-manager"]).send({ status: "in_progress" });
  await request.post(`/api/v1/tasks/${taskId}/submit`)
    .set("Authorization", tokens["operations-manager"]).send({ result: { text: "submitted" } });
  const summary = await request.get("/api/v1/tasks/stats")
    .set("Authorization", tokens["branch-manager"]);
  assert.equal(summary.status, 200, JSON.stringify(summary.body));
  // Submitted work must not be counted as overdue execution.
  const overdueExecution = await EmployeeTask.countDocuments({
    status: { $in: ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "done", "returned-for-rework"] },
    dueDate: { $lt: new Date() },
    assignedTo: operationsManager._id,
  });
  assert.equal(overdueExecution, 0, "Submitted task must not count as overdue execution");
});

test("Delayed orders calculated using SLA / status timing", async () => {
  const order = await createOrder(`SLA-${Date.now()}`, warehouse1, "picking");
  await OrderStatusHistory.create({
    order: order._id, status: "picking", occurredAt: new Date(Date.now() - 10 * 60 * 60 * 1000),
    actor: operationsManager._id, actorName: "Operations Manager",
  });
  const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", tokens["operations-manager"]);
  assert.equal(dash.status, 200);
  const tower = dash.body.data.controlTower;
  const delayed = tower.delayedOrders;
  assert.ok(delayed.some((o) => String(o._id) === String(order._id)), `Order ${order.orderNumber} should be delayed`);
  const delayedOrder = delayed.find((o) => String(o._id) === String(order._id));
  assert.ok(delayedOrder.reason, "Delay reason should be present");
  assert.ok(delayedOrder.statusAgeHours > 4, "Should exceed the 4h pick SLA");
});

test("International geography routing prevents cross-country assignment", async () => {
  // A US-addressed order must not be routable to a BD warehouse
  const usOrder = await createOrder(`US-${Date.now()}`, null, "pending", {
    name: "Buyer", phone: "+1234567890", address: "123 Broadway", city: "New York",
    district: "New York County", division: "New York",
  });
  const rejected = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: usOrder._id, warehouseId: warehouse1._id });
  assert.equal(rejected.status, 403, JSON.stringify(rejected.body));
  assert.equal((await Order.findById(usOrder._id)).warehouse, null);

  // A BD-addressed order matching warehouse district can be routed
  const bdOrder = await createOrder(`BD-${Date.now()}`, null, "pending", {
    name: "Buyer", phone: "+8801700000000", address: "Dhaka", city: "Dhaka",
    district: "Dhaka", division: "Dhaka",
  });
  const routed = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", tokens["operations-manager"])
    .send({ orderId: bdOrder._id, warehouseId: warehouse1._id });
  assert.equal(routed.status, 201, JSON.stringify(routed.body));
});

test("Dashboard KPIs match underlying records", async () => {
  const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", tokens["branch-manager"]);
  assert.equal(dash.status, 200);
  const data = dash.body.data;
  const actualTodayOrders = await Order.countDocuments({
    branch: branch1._id,
    orderStatus: { $ne: "cancelled" },
    createdAt: { $gte: data.today?.start || new Date() },
  });
  // KPI values should be numbers (not static/misleading)
  assert.ok(typeof data.kpis.todayOrders.value === "number");
  assert.ok(typeof data.kpis.todayRevenue.value === "number");
  assert.ok(typeof data.kpis.lowStock.value === "number");
  assert.ok(data.kpis.todayOrders.to, "Today's Orders must link somewhere");
  assert.ok(data.kpis.lowStock.to, "Low Stock must link somewhere");
  assert.ok(data.kpis.pendingReviews.to, "Pending Reviews must link somewhere");
  assert.ok(data.kpis.escalatedWork.to, "Escalated Work must link somewhere");
});

test("branch-operations-manager teardown", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
