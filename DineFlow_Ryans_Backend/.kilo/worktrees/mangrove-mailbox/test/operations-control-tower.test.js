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
import Shipment from "../src/model/Shipment.js";
import AuditLog from "../src/model/AuditLog.js";
import Product from "../src/model/Product.js";
import Category from "../src/model/Category.js";
import Brand from "../src/model/Brand.js";
import Inventory from "../src/model/Inventory.js";
import FinancialTransaction from "../src/model/FinancialTransaction.js";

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
let warehouseManager;
let otherWarehouseManager;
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
  warehouseManager = await createEmployee("warehouse-manager", "Tower Warehouse Manager", branchManager._id, branch, warehouse);
  otherWarehouseManager = await createEmployee("warehouse-manager", "Other Warehouse Manager", branchManager._id, branch);
  await Warehouse.findByIdAndUpdate(warehouse._id, { manager: warehouseManager._id });
  await Warehouse.findByIdAndUpdate(otherWarehouse._id, { manager: otherWarehouseManager._id });
  for (const employee of [operationsManager, operator, coordinator, warehouseManager]) {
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
  await OrderStatusHistory.create({
    order: delayed._id, status: "pending", occurredAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
    actor: operationsManager._id, actorName: "Operations Manager",
  });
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

test("single and bulk order assignment routes to the warehouse manager", async () => {
  const orderOne = await createOrder(`TOWER-ASSIGN-1-${Date.now()}`);
  const orderTwo = await createOrder(`TOWER-ASSIGN-2-${Date.now()}`);
  const single = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: orderOne._id, warehouseId: warehouse._id });
  assert.equal(single.status, 201, JSON.stringify(single.body));
  assert.equal(String((await Order.findById(orderOne._id)).warehouse), String(warehouse._id));
  assert.ok(await EmployeeTask.exists({
    relatedEntity: "Order", relatedEntityId: orderOne._id, taskType: "order-fulfillment",
    assignedTo: warehouseManager._id, status: "assigned",
  }));

  const bulk = await request.post("/api/v1/staff/operations/orders/bulk-assign")
    .set("Authorization", operationsToken)
    .send({ orderIds: [orderTwo._id], warehouseId: warehouse._id });
  assert.equal(bulk.status, 201, JSON.stringify(bulk.body));
  assert.equal(bulk.body.data.total, 1);
  assert.ok(await EmployeeTask.exists({
    relatedEntity: "Order", relatedEntityId: orderTwo._id, taskType: "order-fulfillment",
    assignedTo: warehouseManager._id, status: "assigned",
  }));

  const outsideScope = await createOrder(`TOWER-OUTSIDE-${Date.now()}`);
  const rejected = await request.post("/api/v1/staff/operations/orders/assign")
    .set("Authorization", operationsToken)
    .send({ orderId: outsideScope._id, warehouseId: otherWarehouse._id });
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
  const dashboard = await request.get("/api/v1/staff/dashboard").set("Authorization", operationsToken);
  assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
  assert.ok(!dashboard.body.data.controlTower.shipmentsToDispatch.some(
    (shipment) => String(shipment._id) === String(dispatchShipment._id)
  ));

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

test("delivery coordinator records scoped customer contacts and schedules follow-up", async () => {
  const coordinatorLogin = await request.post("/api/v1/auth/login")
    .send({ email: coordinator.email, password: PASSWORD });
  assert.equal(coordinatorLogin.status, 200, JSON.stringify(coordinatorLogin.body));
  const coordinatorToken = `Bearer ${coordinatorLogin.body.data.token}`;

  const order = await createOrder(`TOWER-CONTACT-${Date.now()}`, warehouse, "failed-delivery");
  const shipment = await Shipment.create({
    shipmentNumber: `TOWER-CONTACT-SHIP-${Date.now()}`,
    order: order._id,
    orderNumber: order.orderNumber,
    warehouse: warehouse._id,
    status: "failed-delivery",
    deliveryAddress: { name: "Buyer", phone: "+8801700000000", address: "Dhaka" },
  });
  const outsideOrder = await createOrder(`TOWER-CONTACT-OUTSIDE-${Date.now()}`, otherWarehouse, "failed-delivery");
  const outsideShipment = await Shipment.create({
    shipmentNumber: `TOWER-CONTACT-OUTSIDE-SHIP-${Date.now()}`,
    order: outsideOrder._id,
    warehouse: otherWarehouse._id,
    status: "failed-delivery",
  });

  const queueResponse = await request.get("/api/v1/shipments/customer-contact")
    .set("Authorization", coordinatorToken);
  assert.equal(queueResponse.status, 200, JSON.stringify(queueResponse.body));
  assert.ok(queueResponse.body.data.items.some((item) => String(item._id) === String(shipment._id)));
  assert.ok(!queueResponse.body.data.items.some((item) => String(item._id) === String(outsideShipment._id)));

  const missingNote = await request.post(`/api/v1/shipments/${shipment._id}/customer-contact`)
    .set("Authorization", coordinatorToken)
    .send({ outcome: "no-answer", nextFollowUpAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
  assert.equal(missingNote.status, 400);

  const pastFollowUp = await request.post(`/api/v1/shipments/${shipment._id}/customer-contact`)
    .set("Authorization", coordinatorToken)
    .send({ outcome: "no-answer", note: "Customer did not answer", nextFollowUpAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
  assert.equal(pastFollowUp.status, 400);

  const nextFollowUpAt = new Date(Date.now() + 60 * 60 * 1000);
  const recorded = await request.post(`/api/v1/shipments/${shipment._id}/customer-contact`)
    .set("Authorization", coordinatorToken)
    .send({ outcome: "no-answer", note: "Customer did not answer", nextFollowUpAt: nextFollowUpAt.toISOString() });
  assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
  assert.equal(recorded.body.data.customerContactStatus, "scheduled");

  const scheduled = await request.get("/api/v1/shipments/customer-contact?view=scheduled")
    .set("Authorization", coordinatorToken);
  assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
  assert.ok(scheduled.body.data.items.some((item) => String(item._id) === String(shipment._id)));

  const crossWarehouse = await request.post(`/api/v1/shipments/${outsideShipment._id}/customer-contact`)
    .set("Authorization", coordinatorToken)
    .send({ outcome: "resolved", note: "Customer reached" });
  assert.equal(crossWarehouse.status, 403);

  const resolved = await request.post(`/api/v1/shipments/${shipment._id}/customer-contact`)
    .set("Authorization", coordinatorToken)
    .send({ outcome: "resolved", note: "Customer confirmed the delivery address" });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  assert.equal(resolved.body.data.customerContactStatus, "resolved");
  assert.equal(resolved.body.data.customerContactLogs.length, 2);

  const history = await request.get("/api/v1/shipments/customer-contact?view=resolved")
    .set("Authorization", coordinatorToken);
  assert.equal(history.status, 200, JSON.stringify(history.body));
  assert.ok(history.body.data.items.some((item) => String(item._id) === String(shipment._id)));

  const returnedOrder = await createOrder(`TOWER-RETURNED-ATTEMPT-${Date.now()}`, warehouse);
  const returnedShipment = await Shipment.create({
    shipmentNumber: `TOWER-RETURNED-ATTEMPT-SHIP-${Date.now()}`,
    order: returnedOrder._id,
    warehouse: warehouse._id,
    status: "out-for-delivery",
  });
  const returnedAttempt = await request.post(`/api/v1/shipments/${returnedShipment._id}/delivery-attempt`)
    .set("Authorization", coordinatorToken)
    .send({ attemptStatus: "returned", note: "Courier returned package" });
  assert.equal(returnedAttempt.status, 200, JSON.stringify(returnedAttempt.body));
  assert.equal(returnedAttempt.body.data.status, "returned");
  assert.equal(returnedAttempt.body.data.customerContactStatus, "resolved");
});

test("business stats assistant is role-gated and returns data-backed company KPIs without an AI key", async () => {
  const paidOrder = await createOrder(`TOWER-ASSISTANT-PAID-${Date.now()}`, warehouse, "delivered");
  await Order.updateOne(
    { _id: paidOrder._id },
    { $set: { paymentStatus: "paid", total: 1200, subtotal: 1200, paidAmount: 1200, currency: "BDT" } }
  );
  const outsidePaidOrder = await createOrder(`TOWER-ASSISTANT-PAID-OUTSIDE-${Date.now()}`, otherWarehouse, "delivered");
  await Order.updateOne(
    { _id: outsidePaidOrder._id },
    { $set: { paymentStatus: "paid", total: 2400, paidAmount: 2400, currency: "BDT" } }
  );
  const unpaidOrder = await createOrder(`TOWER-ASSISTANT-UNPAID-${Date.now()}`, warehouse);
  await Order.updateOne(
    { _id: unpaidOrder._id },
    { $set: { paymentStatus: "pending", total: 750, paidAmount: 0, currency: "BDT" } }
  );
  const failedOrder = await createOrder(`TOWER-ASSISTANT-FAILED-${Date.now()}`, warehouse, "failed-delivery");
  await Shipment.create({
    shipmentNumber: `TOWER-ASSISTANT-FAILED-SHIP-${Date.now()}`,
    order: failedOrder._id,
    orderNumber: failedOrder.orderNumber,
    warehouse: warehouse._id,
    status: "failed-delivery",
  });
  const outsideFailedOrder = await createOrder(`TOWER-ASSISTANT-FAILED-OUTSIDE-${Date.now()}`, otherWarehouse, "failed-delivery");
  await Shipment.create({
    shipmentNumber: `TOWER-ASSISTANT-FAILED-OUTSIDE-SHIP-${Date.now()}`,
    order: outsideFailedOrder._id,
    orderNumber: outsideFailedOrder.orderNumber,
    warehouse: otherWarehouse._id,
    status: "failed-delivery",
  });
  await Shipment.create({
    shipmentNumber: `TOWER-ASSISTANT-COD-${Date.now()}`,
    order: paidOrder._id,
    orderNumber: paidOrder.orderNumber,
    warehouse: warehouse._id,
    status: "delivered",
    codAmountExpected: 1200,
    codAmountCollected: 200,
    courierCost: 100,
    codSettlementStatus: "partial",
  });
  const lowStockProduct = await Product.create({
    name: "Assistant Low Stock Test Product",
    slug: `assistant-low-stock-${Date.now()}`,
    sku: `ASSISTANT-LOW-${Date.now()}`,
    company: company._id,
    price: 250,
    stock: 0,
    reorderLevel: 5,
    isActive: true,
  });
  await Inventory.create({
    product: lowStockProduct._id,
    warehouse: warehouse._id,
    physicalStock: 0,
    reservedStock: 0,
    reorderLevel: 5,
  });
  await Order.updateOne(
    { _id: paidOrder._id },
    {
      $set: {
        items: [{ product: lowStockProduct._id, name: lowStockProduct.name, price: 1200, purchaseCost: 700, qty: 1, currency: "BDT" }],
      },
    }
  );
  await FinancialTransaction.create({
    company: company._id,
    type: "payment_collection",
    amount: 600,
    currency: "BDT",
    paymentStatus: "verified",
    occurredAt: new Date(),
    sourceType: "Order",
    sourceId: paidOrder._id,
    order: paidOrder._id,
    warehouse: warehouse._id,
    idempotencyKey: `assistant-collection-${paidOrder._id}`,
  });
  const outsideLowStockProduct = await Product.create({
    name: "Assistant Outside Low Stock Product",
    slug: `assistant-outside-low-stock-${Date.now()}`,
    sku: `ASSISTANT-OUTSIDE-LOW-${Date.now()}`,
    company: company._id,
    price: 250,
    stock: 0,
    reorderLevel: 5,
    isActive: true,
  });
  await Inventory.create({
    product: outsideLowStockProduct._id,
    warehouse: otherWarehouse._id,
    physicalStock: 0,
    reservedStock: 0,
    reorderLevel: 5,
  });

  const coordinatorLogin = await request.post("/api/v1/auth/login")
    .send({ email: coordinator.email, password: PASSWORD });
  assert.equal(coordinatorLogin.status, 200, JSON.stringify(coordinatorLogin.body));
  const coordinatorToken = `Bearer ${coordinatorLogin.body.data.token}`;
  const denied = await request.post("/api/v1/assistant/chat")
    .set("Authorization", coordinatorToken)
    .send({ prompt: "Today's paid sales" });
  assert.equal(denied.status, 403);

  const geminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const sales = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "Today's paid sales" });
    assert.equal(sales.status, 200, JSON.stringify(sales.body));
    const bdtSales = sales.body.data.facts.dailySalesByCurrency.find((item) => item.currency === "BDT");
    assert.equal(bdtSales?.sales, 1950);
    assert.equal(bdtSales?.paidSales, 1200);
    assert.equal(bdtSales?.paidOrderCount, 1);
    assert.equal(bdtSales?.amountDue, 750);

    const banglishSales = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "Ajker sell koto?" });
    assert.equal(banglishSales.status, 200, JSON.stringify(banglishSales.body));
    assert.equal(banglishSales.body.data.facts.metric, "daily-sales");

    const topProducts = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "What were today's best sellers?" });
    assert.equal(topProducts.status, 200, JSON.stringify(topProducts.body));
    assert.equal(topProducts.body.data.facts.topProducts[0]?.name, "Assistant Low Stock Test Product");
    assert.equal(topProducts.body.data.facts.topProducts[0]?.units, 1);

    const cash = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "How much cash was collected today?" });
    assert.equal(cash.status, 200, JSON.stringify(cash.body));
    assert.equal(cash.body.data.facts.collectionsByCurrency.find((item) => item.currency === "BDT")?.amount, 600);

    const payments = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "Outstanding customer payments" });
    assert.equal(payments.status, 200, JSON.stringify(payments.body));
    assert.ok(payments.body.data.facts.unpaidByCurrency.some((item) => item.amountDue >= 750));

    const stock = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "Which products need restocking?" });
    assert.equal(stock.status, 200, JSON.stringify(stock.body));
    assert.ok(stock.body.data.facts.positions.some((item) => item.productName === "Assistant Low Stock Test Product"));
    assert.ok(!stock.body.data.facts.positions.some((item) => item.productName === "Assistant Outside Low Stock Product"));

    const failedDeliveries = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "How many failed deliveries?" });
    assert.equal(failedDeliveries.status, 200, JSON.stringify(failedDeliveries.body));
    assert.ok(failedDeliveries.body.data.facts.count >= 1);

    const priorities = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "What should I prioritize today?" });
    assert.equal(priorities.status, 200, JSON.stringify(priorities.body));
    assert.equal(priorities.body.data.facts.metric, "priority-actions");
    assert.ok(priorities.body.data.facts.priorities.some((item) => item.kind === "cod-settlement" && item.detail.includes("BDT 900")));
    assert.ok(priorities.body.data.facts.priorities.some((item) => item.kind === "failed-delivery" && item.title.includes(failedOrder.orderNumber)));
    assert.ok(!priorities.body.data.facts.priorities.some((item) => item.title.includes(outsideFailedOrder.orderNumber)));
    assert.ok(priorities.body.data.actions.some((item) => item.to === "/staff/cod-settlements"));

    const profit = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "What is today's net profit?" });
    assert.equal(profit.status, 200, JSON.stringify(profit.body));
    assert.equal(profit.body.data.facts.available, true);
    assert.equal(profit.body.data.facts.grossProfit, 500);
    assert.equal(profit.body.data.facts.netProfit, 500);

    const unsupported = await request.post("/api/v1/assistant/chat")
      .set("Authorization", operationsToken)
      .send({ prompt: "Write a customer email for me" });
    assert.equal(unsupported.status, 200, JSON.stringify(unsupported.body));
    assert.deepEqual(unsupported.body.data.facts.supportedMetrics, [
      "priority-actions", "daily-sales", "cash-collected", "net-profit", "top-products", "unpaid-orders", "low-stock", "failed-delivery-shipments", "order-backlog",
    ]);
  } finally {
    if (geminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = geminiKey;
  }
});

test("customer care assistant searches the public catalog with current prices and scopes order tracking to the signed-in customer", async () => {
  const customer = await User.create({
    name: "Assistant Customer",
    email: `assistant-customer-${Date.now()}@example.com`,
    phone: "+8801700000011",
    password: PASSWORD,
    role: "user",
    company: company._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const otherCustomer = await User.create({
    name: "Other Assistant Customer",
    email: `assistant-other-${Date.now()}@example.com`,
    phone: "+8801700000012",
    password: PASSWORD,
    role: "user",
    company: company._id,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  const customerLogin = await request.post("/api/v1/auth/login")
    .send({ email: customer.email, password: PASSWORD });
  assert.equal(customerLogin.status, 200, JSON.stringify(customerLogin.body));
  const customerToken = `Bearer ${customerLogin.body.data.token}`;

  const inStockLaptop = await Product.create({
    name: "Gaming Study Laptop",
    slug: `gaming-study-laptop-${Date.now()}`,
    sku: `ASSISTANT-LAPTOP-${Date.now()}`,
    company: company._id,
    price: 65000,
    stock: 5,
    tags: ["laptop", "gaming", "study"],
    shortDescription: "Laptop for study and gaming.",
    warrantyMonths: 12,
    isActive: true,
    status: "published",
  });
  const laptopMenuCategory = await Category.create({
    name: `Navigation Laptop ${Date.now()}`,
    slug: `navigation-laptop-${Date.now()}`,
  });
  const gamingMenuCategory = await Category.create({
    name: `Navigation Gaming ${Date.now()}`,
    slug: `navigation-gaming-${Date.now()}`,
    parent: laptopMenuCategory._id,
  });
  const navigationBrand = await Brand.create({
    name: `Navigation Brand ${Date.now()}`,
    slug: `navigation-brand-${Date.now()}`,
    isActive: true,
  });
  await Product.create({
    name: `Navigation Brand Laptop ${Date.now()}`,
    slug: `navigation-brand-laptop-${Date.now()}`,
    sku: `NAV-LAPTOP-${Date.now()}`,
    brand: navigationBrand._id,
    category: gamingMenuCategory._id,
    company: company._id,
    price: 60000,
    stock: 3,
    isActive: true,
    status: "published",
  });
  const categoryMenuResponse = await request.get("/api/v1/categories/menu");
  assert.equal(categoryMenuResponse.status, 200, JSON.stringify(categoryMenuResponse.body));
  const laptopMenuNode = categoryMenuResponse.body.data.find((category) => category._id === String(laptopMenuCategory._id));
  assert.ok(laptopMenuNode?.brands.some((brand) => brand.slug === navigationBrand.slug));
  assert.ok(laptopMenuNode?.children[0]?.brands.some((brand) => brand.slug === navigationBrand.slug));

  await Product.create({
    name: "Draft Gaming Laptop",
    slug: `draft-gaming-laptop-${Date.now()}`,
    sku: `ASSISTANT-DRAFT-${Date.now()}`,
    company: company._id,
    price: 40000,
    stock: 5,
    tags: ["laptop", "gaming"],
    isActive: false,
    status: "draft",
  });
  await Product.create({
    name: "Out of Stock Gaming Laptop",
    slug: `empty-gaming-laptop-${Date.now()}`,
    sku: `ASSISTANT-EMPTY-${Date.now()}`,
    company: company._id,
    price: 30000,
    stock: 0,
    tags: ["laptop", "gaming"],
    isActive: true,
    status: "published",
  });
  const componentCategoryName = `Laptop Components ${Date.now()}`;
  const componentCategory = await Category.create({
    name: componentCategoryName,
    slug: componentCategoryName.toLowerCase().replace(/\s+/g, "-"),
    isActive: true,
  });
  const memoryCategoryName = `Memory Modules ${Date.now()}`;
  const memoryCategory = await Category.create({
    name: memoryCategoryName,
    slug: memoryCategoryName.toLowerCase().replace(/\s+/g, "-"),
    parent: componentCategory._id,
    isActive: true,
  });
  const ramSpecsProduct = await Product.create({
    name: "Workstation Pro Zeta",
    slug: `workstation-pro-zeta-${Date.now()}`,
    sku: `ASSISTANT-RAM-SPECS-${Date.now()}`,
    category: memoryCategory._id,
    company: company._id,
    price: 40000,
    discountPrice: 35000,
    flashSale: {
      price: 29000,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60_000),
    },
    stock: 0,
    specs: { Memory: "16GB DDR5" },
    variants: [{ name: "8GB DDR4", sku: `ASSISTANT-RAM-VARIANT-${Date.now()}`, price: 5000, stock: 3 }],
    isActive: true,
    status: "approved",
  });
  const searchBrandName = `AssistantBrand${Date.now()}`;
  const searchBrand = await Brand.create({
    name: searchBrandName,
    slug: searchBrandName.toLowerCase(),
  });
  const brandOnlyProduct = await Product.create({
    name: "QuietWave Headphones",
    slug: `quietwave-headphones-${Date.now()}`,
    sku: `ASSISTANT-BRAND-${Date.now()}`,
    brand: searchBrand._id,
    company: company._id,
    price: 4500,
    stock: 4,
    isActive: true,
    status: "published",
  });
  const skuOnlyProduct = await Product.create({
    name: "ClearTone Earphones",
    slug: `cleartone-earphones-${Date.now()}`,
    sku: `LOOKUPSKUQZ${Date.now()}`,
    company: company._id,
    price: 1800,
    stock: 6,
    isActive: true,
    status: "published",
  });

  const firstRecommendation = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: "I need a laptop for gaming", history: [] });
  assert.equal(firstRecommendation.status, 200, JSON.stringify(firstRecommendation.body));
  assert.match(firstRecommendation.body.data.answer, /বাজেট/);

  const banglaLaptopRecommendation = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: "আমার একটা ল্যাপটপ লাগবে", history: [] });
  assert.equal(banglaLaptopRecommendation.status, 200, JSON.stringify(banglaLaptopRecommendation.body));
  assert.match(banglaLaptopRecommendation.body.data.answer, /কোন ব্র্যান্ড/);
  assert.match(banglaLaptopRecommendation.body.data.answer, /কী কাজে ব্যবহার করবেন/);
  assert.match(banglaLaptopRecommendation.body.data.answer, /বাজেট/);

  const humanSupportRequest = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: "আমি মানব সাপোর্টের সাথে কথা বলতে চাই", history: [] });
  assert.equal(humanSupportRequest.status, 200, JSON.stringify(humanSupportRequest.body));
  assert.equal(humanSupportRequest.body.data.facts.intent, "human-support");
  assert.equal(humanSupportRequest.body.data.facts.needsHumanSupport, true);

  const orderRequest = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: "আমি একটি অর্ডার করতে চাই", history: [] });
  assert.equal(orderRequest.status, 200, JSON.stringify(orderRequest.body));
  assert.equal(orderRequest.body.data.facts.intent, "order-assistance");
  assert.equal(orderRequest.body.data.facts.needsProductName, true);

  const budgetRecommendation = await request.post("/api/v1/customer-assistant/chat")
    .send({
      message: "under 80000 taka",
      history: [{ role: "user", text: "I need a laptop for gaming" }],
    });
  assert.equal(budgetRecommendation.status, 200, JSON.stringify(budgetRecommendation.body));
  assert.ok(budgetRecommendation.body.data.products.some((product) => product.id === String(inStockLaptop._id)));
  assert.ok(budgetRecommendation.body.data.products.every((product) => product.price <= 80000));
  assert.ok(!budgetRecommendation.body.data.products.some((product) => product.name === "Draft Gaming Laptop"));
  assert.ok(budgetRecommendation.body.data.products.some((product) => product.name === "Out of Stock Gaming Laptop" && !product.inStock));

  const ramPrice = await request.post("/api/v1/customer-assistant/chat")
    .send({
      message: "16 GB RAM er dam koto?",
      history: [{ role: "user", text: "I need a laptop for gaming" }],
    });
  assert.equal(ramPrice.status, 200, JSON.stringify(ramPrice.body));
  const ramProduct = ramPrice.body.data.products.find((product) => product.id === String(ramSpecsProduct._id));
  assert.ok(ramProduct, JSON.stringify(ramPrice.body.data));
  assert.equal(ramProduct.price, 29000);
  assert.equal(ramProduct.inStock, false);
  assert.match(ramPrice.body.data.answer, /৳29,000/);

  const parentCategorySearch = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: componentCategoryName });
  assert.equal(parentCategorySearch.status, 200, JSON.stringify(parentCategorySearch.body));
  assert.ok(parentCategorySearch.body.data.products.some((product) => product.id === String(ramSpecsProduct._id)));

  const brandSearch = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: searchBrandName });
  assert.equal(brandSearch.status, 200, JSON.stringify(brandSearch.body));
  assert.ok(brandSearch.body.data.products.some((product) => product.id === String(brandOnlyProduct._id)));

  const skuSearch = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: skuOnlyProduct.sku });
  assert.equal(skuSearch.status, 200, JSON.stringify(skuSearch.body));
  assert.ok(skuSearch.body.data.products.some((product) => product.id === String(skuOnlyProduct._id)));

  const ownOrder = await createOrder(`TOWER-CUSTOMER-ORDER-${Date.now()}`, warehouse, "out-for-delivery");
  await Order.updateOne({ _id: ownOrder._id }, { $set: { user: customer._id } });
  await Shipment.create({
    shipmentNumber: `TOWER-CUSTOMER-SHIP-${Date.now()}`,
    order: ownOrder._id,
    orderNumber: ownOrder.orderNumber,
    warehouse: warehouse._id,
    status: "out-for-delivery",
    trackingNumber: "MAN-CUSTOMER-123",
  });
  const otherOrder = await createOrder(`TOWER-OTHER-CUSTOMER-ORDER-${Date.now()}`, warehouse, "processing");
  await Order.updateOne({ _id: otherOrder._id }, { $set: { user: otherCustomer._id } });

  const ownTracking = await request.post("/api/v1/customer-assistant/chat")
    .set("Authorization", customerToken)
    .send({ message: `Where is my order ${ownOrder.orderNumber}?` });
  assert.equal(ownTracking.status, 200, JSON.stringify(ownTracking.body));
  assert.equal(ownTracking.body.data.facts.orders[0]?.orderNumber, ownOrder.orderNumber);
  assert.equal(ownTracking.body.data.facts.orders[0]?.trackingNumber, "MAN-CUSTOMER-123");
  assert.equal(ownTracking.body.data.facts.liveLocationAvailable, false);
  assert.match(ownTracking.body.data.answer, /live GPS/);

  const banglishTracking = await request.post("/api/v1/customer-assistant/chat")
    .set("Authorization", customerToken)
    .send({
      message: "amar order kothay?",
      history: [{ role: "user", text: `Where is my order ${ownOrder.orderNumber}?` }],
    });
  assert.equal(banglishTracking.status, 200, JSON.stringify(banglishTracking.body));
  assert.equal(banglishTracking.body.data.facts.orders[0]?.orderNumber, ownOrder.orderNumber);

  const trackingCodeLookup = await request.post("/api/v1/customer-assistant/chat")
    .set("Authorization", customerToken)
    .send({ message: "track MAN-CUSTOMER-123" });
  assert.equal(trackingCodeLookup.status, 200, JSON.stringify(trackingCodeLookup.body));
  assert.equal(trackingCodeLookup.body.data.facts.orders[0]?.orderNumber, ownOrder.orderNumber);

  const otherTracking = await request.post("/api/v1/customer-assistant/chat")
    .set("Authorization", customerToken)
    .send({ message: `Where is my order ${otherOrder.orderNumber}?` });
  assert.equal(otherTracking.status, 200, JSON.stringify(otherTracking.body));
  assert.deepEqual(otherTracking.body.data.facts.orders, []);

  const unauthenticatedTracking = await request.post("/api/v1/customer-assistant/chat")
    .send({ message: "Where is my order?" });
  assert.equal(unauthenticatedTracking.status, 200, JSON.stringify(unauthenticatedTracking.body));
  assert.equal(unauthenticatedTracking.body.data.facts.authenticated, false);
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
