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
import Shipment from "../src/model/Shipment.js";
import AuditLog from "../src/model/AuditLog.js";

test.after(async () => {
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

let mongod;
let server;
let request;
const PASSWORD = "StrongPass123!";
let company;
let branch;
let warehouse;
let otherWarehouse;
let operationsManager;
let operator;
let coordinator;
let operationsToken;

const createEmployee = async (role, label, reportsTo = null, employeeBranch = branch) => User.create({
  name: label,
  email: `${label.toLowerCase().replace(/[^a-z]/g, "")}${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  role,
  company: company._id,
  branch: employeeBranch._id,
  reportsTo,
  isVerified: true,
  status: "active",
  isBlocked: false,
});

const createOrder = (orderNumber, selectedWarehouse = null, orderStatus = "pending") => Order.create({
  orderNumber,
  company: company._id,
  warehouse: selectedWarehouse?._id || null,
  items: [],
  shippingAddress: { name: "Buyer", phone: "+8801700000000", address: "Dhaka", city: "Dhaka" },
  orderStatus,
  paymentMethod: "COD",
  paymentStatus: "pending",
  subtotal: 0,
  total: 0,
});

test("operations control tower setup", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "Tower Co", code: `TC-${Date.now()}`, defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  const division = await Division.create({ name: "Dhaka", code: `DHA-${Date.now()}`, isActive: true });
  const district = await District.create({ name: "Dhaka", code: `DHK-${Date.now()}`, division: division._id, isActive: true });
  branch = await Branch.create({
    company: company._id,
    name: "Tower Branch",
    code: `TB-${Date.now()}`,
    city: "Dhaka",
    division: division._id,
    district: district._id,
    address: { city: "Dhaka", district: district._id, division: division._id },
    isActive: true,
  });
  warehouse = await Warehouse.create({
    company: company._id,
    branch: branch._id,
    name: "Tower Warehouse",
    code: `TW-${Date.now()}`,
    division: division._id,
    district: district._id,
    address: "Dhaka",
    isActive: true,
  });
  const otherBranch = await Branch.create({
    company: company._id,
    name: "Other Branch",
    code: `OB-${Date.now()}`,
    city: "Chattogram",
    division: division._id,
    district: district._id,
    address: { city: "Chattogram", district: district._id, division: division._id },
    isActive: true,
  });
  otherWarehouse = await Warehouse.create({
    company: company._id,
    branch: otherBranch._id,
    name: "Other Warehouse",
    code: `OW-${Date.now()}`,
    division: division._id,
    district: district._id,
    address: "Chattogram",
    isActive: true,
  });
  const admin = await User.create({
    name: "Tower Admin",
    email: `toweradmin${Date.now()}@example.com`,
    phone: "+8801700000099",
    password: PASSWORD,
    role: "admin",
    company: company._id,
    branch: branch._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const branchManager = await createEmployee("branch-manager", "Tower Branch Manager", admin._id);
  operationsManager = await createEmployee("operations-manager", "Tower Operations Manager", branchManager._id);
  operator = await createEmployee("warehouse-operator", "Tower Operator", operationsManager._id);
  coordinator = await createEmployee("delivery-coordinator", "Tower Coordinator", operationsManager._id);
  for (const employee of [operationsManager, operator, coordinator]) {
    await EmployeeAssignment.create({
      employee: employee._id,
      role: employee.role,
      company: company._id,
      branch: branch._id,
      warehouse: warehouse._id,
      createdBy: admin._id,
    });
  }
  const login = await request.post("/api/v1/auth/login").send({ email: operationsManager.email, password: PASSWORD });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  operationsToken = `Bearer ${login.body.data.token}`;
});

test("control tower returns scoped live queues and team workload", async () => {
  const unassigned = await createOrder(`TOWER-UNASSIGNED-${Date.now()}`);
  const otherRegionUnassigned = await createOrder(`TOWER-OUTSIDE-UNASSIGNED-${Date.now()}`);
  await Order.collection.updateOne(
    { _id: otherRegionUnassigned._id },
    { $set: { "shippingAddress.city": "Chattogram", "shippingAddress.district": "Chattogram" } }
  );
  const delayed = await createOrder(`TOWER-DELAYED-${Date.now()}`, warehouse);
  await Order.collection.updateOne({ _id: delayed._id }, { $set: { createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) } });
  const failedOrder = await createOrder(`TOWER-FAILED-${Date.now()}`, warehouse, "failed-delivery");
  await Shipment.create({
    shipmentNumber: `TOWER-FAILED-SHIP-${Date.now()}`,
    order: failedOrder._id,
    orderNumber: failedOrder.orderNumber,
    warehouse: warehouse._id,
    status: "failed-delivery",
    failedAt: new Date(),
    failureReason: "No one answered",
  });
  const dispatchOrder = await createOrder(`TOWER-DISPATCH-${Date.now()}`, warehouse, "ready-for-dispatch");
  await Shipment.create({
    shipmentNumber: `TOWER-DISPATCH-SHIP-${Date.now()}`,
    order: dispatchOrder._id,
    orderNumber: dispatchOrder.orderNumber,
    warehouse: warehouse._id,
    status: "booked",
  });
  await EmployeeTask.create({
    taskNumber: `TOWER-TASK-${Date.now()}`,
    title: "Open operator task",
    taskType: "manual",
    assignedTo: operator._id,
    assignedBy: operationsManager._id,
    company: company._id,
    branch: branch._id,
    warehouse: warehouse._id,
    status: "assigned",
  });

  const response = await request.get("/api/v1/staff/dashboard").set("Authorization", operationsToken);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const tower = response.body.data.controlTower;
  assert.ok(tower.unassignedOrders.some((order) => String(order._id) === String(unassigned._id)));
  assert.ok(!tower.unassignedOrders.some((order) => String(order._id) === String(otherRegionUnassigned._id)));
  assert.ok(tower.delayedOrders.some((order) => String(order._id) === String(delayed._id)));
  assert.equal(tower.failedDeliveries.length, 1);
  assert.equal(tower.shipmentsToDispatch.length, 1);
  assert.ok(tower.dispatchPlan.some((shipment) => shipment.shipmentNumber.startsWith("TOWER-DISPATCH-SHIP-")));
  assert.ok(tower.workload.find((employee) => String(employee._id) === String(operator._id)).openTasks >= 1);
  assert.ok(!tower.warehouses.some((item) => String(item._id) === String(otherWarehouse._id)));
});

test("single and bulk order assignment link scoped operator tasks", async () => {
  const orderOne = await createOrder(`TOWER-ASSIGN-1-${Date.now()}`);
  const orderTwo = await createOrder(`TOWER-ASSIGN-2-${Date.now()}`);
  const single = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: orderOne._id, warehouseId: warehouse._id, operatorId: operator._id });
  assert.equal(single.status, 201, JSON.stringify(single.body));
  assert.equal(String((await Order.findById(orderOne._id)).warehouse), String(warehouse._id));
  assert.ok(await EmployeeTask.exists({ relatedEntity: "Order", relatedEntityId: orderOne._id, assignedTo: operator._id }));

  const bulk = await request.post("/api/v1/staff/operations/orders/bulk-assign")
    .set("Authorization", operationsToken)
    .send({ orderIds: [orderTwo._id], warehouseId: warehouse._id, operatorId: operator._id });
  assert.equal(bulk.status, 201, JSON.stringify(bulk.body));
  assert.equal(bulk.body.data.total, 1);
  assert.ok(await EmployeeTask.exists({ relatedEntity: "Order", relatedEntityId: orderTwo._id, assignedTo: operator._id }));

  const outsideScope = await createOrder(`TOWER-OUTSIDE-${Date.now()}`);
  const rejected = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: outsideScope._id, warehouseId: otherWarehouse._id, operatorId: operator._id });
  assert.equal(rejected.status, 403, JSON.stringify(rejected.body));
  assert.equal((await Order.findById(outsideScope._id)).warehouse, null);
});

test("shipment coordinator assignment and failed-delivery decisions require reason and audit", async () => {
  const dispatchOrder = await createOrder(`TOWER-COORDINATOR-${Date.now()}`, warehouse, "ready-for-dispatch");
  const dispatchShipment = await Shipment.create({
    shipmentNumber: `TOWER-COORDINATOR-SHIP-${Date.now()}`,
    order: dispatchOrder._id,
    orderNumber: dispatchOrder.orderNumber,
    warehouse: warehouse._id,
    status: "booked",
  });
  const assign = await request.post(`/api/v1/staff/operations/shipments/${dispatchShipment._id}/assign-coordinator`)
    .set("Authorization", operationsToken)
    .send({ coordinatorId: coordinator._id });
  assert.equal(assign.status, 201, JSON.stringify(assign.body));
  assert.ok(await EmployeeTask.exists({
    relatedEntity: "Shipment",
    relatedEntityId: dispatchShipment._id,
    assignedTo: coordinator._id,
  }));

  const failedOrder = await createOrder(`TOWER-RETRY-${Date.now()}`, warehouse, "failed-delivery");
  const failedShipment = await Shipment.create({
    shipmentNumber: `TOWER-RETRY-SHIP-${Date.now()}`,
    order: failedOrder._id,
    orderNumber: failedOrder.orderNumber,
    warehouse: warehouse._id,
    status: "failed-delivery",
  });
  const missingReason = await request.post(`/api/v1/staff/operations/shipments/${failedShipment._id}/failed-delivery-decision`)
    .set("Authorization", operationsToken)
    .send({ decision: "retry", reason: "   " });
  assert.equal(missingReason.status, 400);
  const retry = await request.post(`/api/v1/staff/operations/shipments/${failedShipment._id}/failed-delivery-decision`)
    .set("Authorization", operationsToken)
    .send({ decision: "retry", reason: "Customer confirmed a new delivery time" });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.data.status, "out-for-delivery");
  assert.equal((await Order.findById(failedOrder._id)).orderStatus, "out-for-delivery");
  assert.ok(await AuditLog.exists({ action: "shipment.failed_delivery.decision", entityId: failedShipment._id }));

  const returnOrder = await createOrder(`TOWER-RETURN-${Date.now()}`, warehouse, "failed-delivery");
  const returnShipment = await Shipment.create({
    shipmentNumber: `TOWER-RETURN-SHIP-${Date.now()}`,
    order: returnOrder._id,
    warehouse: warehouse._id,
    status: "failed-delivery",
  });
  const returned = await request.post(`/api/v1/staff/operations/shipments/${returnShipment._id}/failed-delivery-decision`)
    .set("Authorization", operationsToken)
    .send({ decision: "return-to-origin", reason: "Customer declined delivery" });
  assert.equal(returned.status, 200, JSON.stringify(returned.body));
  assert.equal(returned.body.data.status, "returned");
  assert.equal((await Order.findById(returnOrder._id)).orderStatus, "returned");

  const cancelOrderRecord = await createOrder(`TOWER-CANCEL-${Date.now()}`, warehouse, "failed-delivery");
  const cancelShipment = await Shipment.create({
    shipmentNumber: `TOWER-CANCEL-SHIP-${Date.now()}`,
    order: cancelOrderRecord._id,
    warehouse: warehouse._id,
    status: "failed-delivery",
  });
  const cancelled = await request.post(`/api/v1/staff/operations/shipments/${cancelShipment._id}/failed-delivery-decision`)
    .set("Authorization", operationsToken)
    .send({ decision: "cancel", reason: "Customer asked to cancel delivery" });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.data.status, "cancelled");
});

test("operations manager cannot access another branch through the tower action", async () => {
  const customerOrder = await createOrder(`TOWER-CROSS-BRANCH-${Date.now()}`);
  const response = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: customerOrder._id, warehouseId: otherWarehouse._id, operatorId: operator._id });
  assert.equal(response.status, 403);
  assert.equal((await Order.findById(customerOrder._id)).warehouse, null);

  const otherRegionOrder = await createOrder(`TOWER-REGION-MISMATCH-${Date.now()}`);
  await Order.collection.updateOne(
    { _id: otherRegionOrder._id },
    { $set: { "shippingAddress.city": "Chattogram", "shippingAddress.district": "Chattogram" } }
  );
  const wrongWarehouse = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: otherRegionOrder._id, warehouseId: warehouse._id, operatorId: operator._id });
  assert.equal(wrongWarehouse.status, 403);
  assert.equal((await Order.findById(otherRegionOrder._id)).warehouse, null);
});

test("operations control tower teardown", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
