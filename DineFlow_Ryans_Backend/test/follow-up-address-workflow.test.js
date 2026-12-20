import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Order from "../src/model/Order.js";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";
import CustomerTask from "../src/model/CustomerTask.js";
import Product from "../src/model/Product.js";
import Inventory from "../src/model/Inventory.js";
import * as orderService from "../src/OrderService&controller/orderService.js";
import * as customerService from "../src/CustomerService&controller/customerService.js";
import SystemSetting from "../src/model/SystemSetting.js";

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

let mongod;
let server;
let request;
const PASSWORD = "StrongPass123!";
let company;
let division;
let district;
let branch1;
let warehouse1;
let warehouse2;
let admin;
let branchManager;
let operationsManager;
let salesRep;
let warehouseOperator;
let customer;
let tokens = {};

const createEmployee = async (role, label, assignedWarehouse = null) => {
  const employee = await User.create({
    name: label,
    email: `${label.toLowerCase().replace(/[^a-z]/g, "")}${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role,
    company: company._id,
    branch: branch1._id,
    assignedWarehouse: assignedWarehouse ? assignedWarehouse._id : null,
    isVerified: true,
    status: "active",
    isBlocked: false,
  });
  await EmployeeAssignment.create({
    employee: employee._id,
    role: employee.role,
    company: company._id,
    branch: branch1._id,
    warehouse: assignedWarehouse ? assignedWarehouse._id : null,
    createdBy: admin._id,
  });
  return employee;
};

const loginAs = async (employee) => {
  const res = await request.post("/api/v1/auth/login").send({ email: employee.email, password: PASSWORD });
  assert.equal(res.status, 200, `Login failed for ${employee.name}: ${JSON.stringify(res.body)}`);
  tokens[employee.role] = `Bearer ${res.body.data.token}`;
};

const makeOrder = (overrides = {}) =>
  Order.create({
    orderNumber: `ORD-${Date.now()}${Math.floor(Math.random() * 1000)}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouse1._id,
    items: [],
    shippingAddress: {
      name: customer.name,
      phone: customer.phone,
      address: "Old Street, House 1",
      city: "Dhaka",
      district: "Dhaka",
      division: "Dhaka",
    },
    orderStatus: "pending",
    paymentMethod: "COD",
    paymentStatus: "pending",
    subtotal: 0,
    total: 0,
    ...overrides,
  });

test("setup fixtures", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Follow-up Co",
    code: `FU-${Date.now()}`,
    defaultCurrency: "BDT",
    country: "Bangladesh",
    countryCode: "BD",
    isActive: true,
  });
  division = await Division.create({ name: "Dhaka", code: `DHA-${Date.now()}`, isActive: true });
  district = await District.create({ name: "Dhaka", code: `DHK-${Date.now()}`, division: division._id, isActive: true });
  branch1 = await Branch.create({
    company: company._id, name: "Branch One", code: `B1-${Date.now()}`, city: "Dhaka",
    division: division._id, district: district._id,
    address: { city: district._id, district: district._id, division: division._id },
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
  await SystemSetting.create({ company: company._id, key: "order.defaultCurrency", value: "BDT", isActive: true });

  admin = await User.create({
    name: "System Admin", email: `admin${Date.now()}@example.com`, phone: "+8801700000099",
    password: PASSWORD, role: "admin", company: company._id, branch: branch1._id,
    isVerified: true, status: "active", isBlocked: false,
  });
  branchManager = await createEmployee("branch-manager", "Branch Manager", warehouse1);
  operationsManager = await createEmployee("operations-manager", "Operations Manager", warehouse1);
  salesRep = await createEmployee("sales-representative", "Sales Rep", warehouse1);
  warehouseOperator = await createEmployee("warehouse-operator", "Warehouse Operator", warehouse1);
  customer = await User.create({
    name: "Customer One", email: `customer${Date.now()}@example.com`, phone: "+8801711111111",
    password: PASSWORD, role: "user", company: company._id,
    isVerified: true, status: "active", isBlocked: false,
    addresses: [
      {
        label: "Home",
        name: "Customer One",
        phone: "+8801711111111",
        address: "Permanent Road, House 9",
        city: "Dhaka",
        district: "Dhaka",
        division: "Dhaka",
        isDefault: true,
      },
    ],
  });
  await loginAs(admin);
  await loginAs(branchManager);
  await loginAs(operationsManager);
  await loginAs(salesRep);
  await loginAs(warehouseOperator);

  const customerRes = await request.post("/api/v1/auth/login").send({ email: customer.email, password: PASSWORD });
  assert.equal(customerRes.status, 200, `Customer login failed: ${JSON.stringify(customerRes.body)}`);
  tokens["user"] = `Bearer ${customerRes.body.data.token}`;
});

test("sales rep can correct a delivery address before vehicle loading", async () => {
  const order = await makeOrder({ orderStatus: "processing" });
  const res = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "New Street, House 2", city: "Dhaka", district: "Dhaka", division: "Dhaka", phone: customer.phone } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, "success");
  const updated = await Order.findById(order._id);
  assert.equal(updated.shippingAddress.address, "New Street, House 2");
  assert.equal(updated.shippingAddress.city, "Dhaka");
  // Customer profile address must be untouched.
  const profile = await User.findById(customer._id);
  assert.equal(profile.name, "Customer One");
  assert.equal(profile.addresses[0].address, "Permanent Road, House 9");
});

test("customer profile address is not modified by delivery-address correction", async () => {
  const order = await makeOrder({ orderStatus: "packed" });
  const before = await User.findById(customer._id);
  const res = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { phone: "+8801722222222", area: "New Area" } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const after = await User.findById(customer._id);
  assert.equal(after.name, before.name);
  assert.deepEqual(after.addresses.map((a) => a.address), before.addresses.map((a) => a.address));
  const updated = await Order.findById(order._id);
  assert.equal(updated.shippingAddress.phone, "+8801722222222");
  assert.equal(updated.shippingAddress.area, "New Area");
});

test("sales rep cannot correct delivery address after product loaded into the vehicle (shipped)", async () => {
  const order = await makeOrder({ orderStatus: "shipped" });
  const res = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "Changed Street" } });
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.status, "fail");
  assert.ok(
    res.body.message.includes("loaded into the delivery vehicle"),
    `expected vehicle-lock message, got: ${res.body.message}`
  );
  const unchanged = await Order.findById(order._id);
  assert.equal(unchanged.shippingAddress.address, "Old Street, House 1");
});

test("backend rejects address change after vehicle loading even via direct API call", async () => {
  const order = await makeOrder({ orderStatus: "out-for-delivery" });
  const res = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "Hacked Street" } });
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.ok(res.body.message.includes("loaded into the delivery vehicle"));
  const unchanged = await Order.findById(order._id);
  assert.equal(unchanged.shippingAddress.address, "Old Street, House 1");
});

test("address correction history records old address, new address, editor and timestamp", async () => {
  const order = await makeOrder({ orderStatus: "confirmed" });
  const res = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "History Street" }, note: "Customer said wrong lane" });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const saved = await Order.findById(order._id);
  assert.equal(saved.deliveryAddressChanges.length, 1);
  const change = saved.deliveryAddressChanges[0];
  assert.equal(change.oldAddress.address, "Old Street, House 1");
  assert.equal(change.newAddress.address, "History Street");
  assert.equal(String(change.changedBy), String(salesRep._id));
  assert.equal(change.changedByName, "Sales Rep");
  assert.ok(change.changedAt);
  assert.equal(change.note, "Customer said wrong lane");
});

test("create order via API does not change an existing order's status", async () => {
  const existing = await makeOrder({ orderStatus: "processing" });
  const beforeStatus = existing.orderStatus;
  const product = await Product.create({
    name: "Test Product", slug: `sku-${Date.now()}`, price: 1000, stock: 100, isActive: true,
  });
  await Inventory.create({
    product: product._id, warehouse: warehouse1._id,
    physicalStock: 100, reservedStock: 0, inTransitStock: 0, damagedStock: 0,
  });
  const res = await request
    .post("/api/v1/orders")
    .set("Authorization", tokens["sales-representative"])
    .send({
      shippingAddress: {
        name: customer.name, phone: customer.phone, address: "Checkout Street",
        city: "Dhaka", district: "Dhaka", division: "Dhaka",
      },
      paymentMethod: "COD",
      items: [{ product: product._id, qty: 1 }],
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const newOrder = await Order.findById(res.body.data._id);
  assert.ok(newOrder, "new order must be created");
  assert.equal(newOrder.followUpStatus, "pending", "new order must start follow-up eligible");
  const reloaded = await Order.findById(existing._id);
  assert.equal(reloaded.orderStatus, beforeStatus, "existing order status must not change");
  assert.equal(reloaded.followUpStatus, "pending");
});

test("completing a follow-up task persists follow-up completion on the order", async () => {
  const order = await makeOrder({ orderStatus: "delivered" });
  const task = await CustomerTask.create({
    customer: customer._id, customerName: customer.name,
    title: `Follow-up — ${order.orderNumber}`, type: "follow-up",
    status: "pending", relatedOrder: order._id, relatedOrderNumber: order.orderNumber,
    assignedTo: salesRep._id, assignedToName: "Sales Rep",
  });
  const res = await request
    .patch(`/api/v1/customer-tasks/${task._id}/complete`)
    .set("Authorization", tokens["sales-representative"])
    .send({ outcome: "Address confirmed" });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const updated = await Order.findById(order._id);
  assert.equal(updated.followUpStatus, "completed");
  assert.ok(updated.followUpCompletedAt);
  assert.equal(String(updated.followUpCompletedBy), String(salesRep._id));
});

test("completed follow-up stays completed after logout/login and refresh", async () => {
  const order = await makeOrder({ orderStatus: "delivered" });
  await request
    .patch(`/api/v1/orders/${order._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);
  let persisted = await Order.findById(order._id);
  assert.equal(persisted.followUpStatus, "completed");

  // Simulate a new login session (logout/login + refresh) by re-authenticating.
  const res = await request.post("/api/v1/auth/login").send({ email: salesRep.email, password: PASSWORD });
  assert.equal(res.status, 200);
  const newToken = `Bearer ${res.body.data.token}`;
  const getRes = await request.get(`/api/v1/orders/${order._id}`).set("Authorization", newToken);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.data.followUpStatus, "completed");

  // Page reload: re-read from the database directly (survives refresh).
  const again = await Order.findById(order._id);
  assert.equal(again.followUpStatus, "completed");
  assert.equal(String(again.followUpCompletedBy), String(salesRep._id));
});

test("the same order follow-up can only be completed once", async () => {
  const order = await makeOrder({ orderStatus: "delivered" });
  const first = await request
    .patch(`/api/v1/orders/${order._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"])
    .send({ description: "First follow-up" });
  assert.equal(first.status, 200, JSON.stringify(first.body));

  const duplicate = await request
    .patch(`/api/v1/orders/${order._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"])
    .send({ description: "Duplicate follow-up" });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));

  const tasks = await CustomerTask.find({ relatedOrder: order._id, type: "follow-up" });
  assert.equal(tasks.length, 1, "repeated requests must not create another follow-up task");
  assert.equal(tasks[0].description, "First follow-up");
});

test("completed follow-up does not appear in Pending", async () => {
  const pendingOrder = await makeOrder({ orderStatus: "processing" });
  const completedOrder = await makeOrder({ orderStatus: "delivered" });
  await request
    .patch(`/api/v1/orders/${completedOrder._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);

  const res = await request
    .get("/api/v1/orders/follow-up/pending?limit=100")
    .set("Authorization", tokens["branch-manager"]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ids = res.body.items.map((o) => String(o._id));
  assert.ok(ids.includes(String(pendingOrder._id)), "eligible pending order must appear in Pending");
  assert.ok(!ids.includes(String(completedOrder._id)), "completed follow-up must not appear in Pending");
});

test("creating a new order makes only the new order eligible for follow-up", async () => {
  const completedOrder = await makeOrder({ orderStatus: "delivered" });
  await request
    .patch(`/api/v1/orders/${completedOrder._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);

  const product = await Product.create({
    name: "Second Product", slug: `sku2-${Date.now()}`, price: 2000, stock: 50, isActive: true,
  });
  await Inventory.create({
    product: product._id, warehouse: warehouse1._id,
    physicalStock: 50, reservedStock: 0, inTransitStock: 0, damagedStock: 0,
  });
  const createRes = await request
    .post("/api/v1/orders")
    .set("Authorization", tokens["sales-representative"])
    .send({
      shippingAddress: {
        name: customer.name, phone: customer.phone, address: "New Order Street",
        city: "Dhaka", district: "Dhaka", division: "Dhaka",
      },
      paymentMethod: "COD",
      items: [{ product: product._id, qty: 1 }],
    });
  assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
  const newOrderId = createRes.body.data._id;

  const res = await request
    .get("/api/v1/orders/follow-up/pending?limit=100")
    .set("Authorization", tokens["operations-manager"]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ids = res.body.items.map((o) => String(o._id));
  assert.ok(ids.includes(String(newOrderId)), "new order must appear in Pending");
  assert.ok(!ids.includes(String(completedOrder._id)), "previously completed order must not appear in Pending");
});

test("previous order follow-up history remains unchanged after a new order", async () => {
  const order = await makeOrder({ orderStatus: "processing" });
  await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "First Correction" } });
  await request
    .patch(`/api/v1/orders/${order._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);

  const first = await Order.findById(order._id);
  const firstCompletedAt = first.followUpCompletedAt;
  const firstChanges = first.deliveryAddressChanges.length;

  // Create and complete a second, unrelated order.
  const product = await Product.create({
    name: "Third Product", slug: `sku3-${Date.now()}`, price: 3000, stock: 20, isActive: true,
  });
  await Inventory.create({
    product: product._id, warehouse: warehouse1._id,
    physicalStock: 20, reservedStock: 0, inTransitStock: 0, damagedStock: 0,
  });
  await request
    .post("/api/v1/orders")
    .set("Authorization", tokens["sales-representative"])
    .send({
      shippingAddress: {
        name: customer.name, phone: customer.phone, address: "Third Street",
        city: "Dhaka", district: "Dhaka", division: "Dhaka",
      },
      paymentMethod: "COD",
      items: [{ product: product._id, qty: 1 }],
    });

  const again = await Order.findById(order._id);
  assert.equal(again.followUpStatus, "completed");
  assert.equal(String(again.followUpCompletedBy), String(salesRep._id));
  assert.equal(again.followUpCompletedAt.getTime(), firstCompletedAt.getTime());
  assert.equal(again.deliveryAddressChanges.length, firstChanges);
  assert.equal(again.deliveryAddressChanges[0].newAddress.address, "First Correction");
});

test("customer follow-up becomes available again only for the next order", async () => {
  const firstOrder = await makeOrder({ orderStatus: "processing" });
  const firstFollowUp = await request
    .patch(`/api/v1/orders/${firstOrder._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);
  assert.equal(firstFollowUp.status, 200, JSON.stringify(firstFollowUp.body));

  const completedCustomer = (await customerService.listCustomers({}, salesRep)).items
    .find((item) => String(item._id) === String(customer._id));
  assert.equal(String(completedCustomer.latestOrderId), String(firstOrder._id));
  assert.equal(completedCustomer.latestOrderFollowUpStatus, "completed");

  const nextOrder = await makeOrder({ orderStatus: "processing" });
  const nextCustomer = (await customerService.listCustomers({}, salesRep)).items
    .find((item) => String(item._id) === String(customer._id));
  assert.equal(String(nextCustomer.latestOrderId), String(nextOrder._id));
  assert.equal(nextCustomer.latestOrderFollowUpStatus, "pending");

  const stillCompleted = await Order.findById(firstOrder._id);
  assert.equal(stillCompleted.followUpStatus, "completed");
});

test("role permissions: follow-up actions are restricted to permitted roles", async () => {
  const order = await makeOrder({ orderStatus: "processing" });
  const otherWarehouseOrder = await makeOrder({ warehouse: warehouse2._id, orderNumber: `ORD-X${Date.now()}` });

  // Customer (role "user") is rejected on every follow-up endpoint.
  const customerAddress = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["user"])
    .send({ address: { address: "Nope" } });
  assert.equal(customerAddress.status, 403, JSON.stringify(customerAddress.body));

  const customerComplete = await request
    .patch(`/api/v1/orders/${order._id}/follow-up/complete`)
    .set("Authorization", tokens["user"]);
  assert.equal(customerComplete.status, 403, JSON.stringify(customerComplete.body));

  const customerPending = await request
    .get("/api/v1/orders/follow-up/pending")
    .set("Authorization", tokens["user"]);
  assert.equal(customerPending.status, 403, JSON.stringify(customerPending.body));

  // Warehouse operator holds order.process but is not a follow-up role.
  const operator = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["warehouse-operator"])
    .send({ address: { address: "Nope" } });
  assert.equal(operator.status, 403, JSON.stringify(operator.body));

  // Permitted roles can read the pending list.
  for (const role of ["branch-manager", "operations-manager", "sales-representative"]) {
    const list = await request
      .get("/api/v1/orders/follow-up/pending")
      .set("Authorization", tokens[role]);
    assert.equal(list.status, 200, `${role} follow-up list failed: ${JSON.stringify(list.body)}`);
  }

  // Sales rep cannot correct an order outside their assigned warehouse.
  const cross = await request
    .patch(`/api/v1/orders/${otherWarehouseOrder._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "Cross Street" } });
  assert.equal(cross.status, 403, JSON.stringify(cross.body));

  // Sales rep can correct their own warehouse order.
  const own = await request
    .patch(`/api/v1/orders/${order._id}/delivery-address`)
    .set("Authorization", tokens["sales-representative"])
    .send({ address: { address: "Own Street" } });
  assert.equal(own.status, 200, JSON.stringify(own.body));
});

test("branch manager and operations manager dashboards use order-based follow-up status", async () => {
  const openOrder = await makeOrder({ orderStatus: "processing" });
  const completedOrder = await makeOrder({ orderStatus: "delivered" });
  await request
    .patch(`/api/v1/orders/${completedOrder._id}/follow-up/complete`)
    .set("Authorization", tokens["sales-representative"]);

  for (const role of ["branch-manager", "operations-manager"]) {
    const dash = await request.get("/api/v1/staff/dashboard").set("Authorization", tokens[role]);
    assert.equal(dash.status, 200, `${role} dashboard: ${JSON.stringify(dash.body)}`);
    const data = dash.body.data;
    const roleData = data.roleData || {};
    const pendingKey = role === "branch-manager" ? "pendingFollowUps" : "omPendingFollowUps";
    const completedKey = role === "branch-manager" ? "completedFollowUps" : "omCompletedFollowUps";
    const ordersKey = role === "branch-manager" ? "pendingFollowUpOrders" : "omPendingFollowUpOrders";
    const pendingList = roleData[ordersKey] || [];
    const pendingIds = pendingList.map((o) => String(o._id));
    assert.ok(pendingIds.includes(String(openOrder._id)), `${role} Pending list must include the open order`);
    assert.ok(!pendingIds.includes(String(completedOrder._id)), `${role} Pending list must exclude the completed order`);
    assert.ok(roleData[pendingKey] >= 1, `${role} must report a non-zero Pending Follow-ups count`);
    assert.ok(roleData[completedKey] >= 1, `${role} must report a non-zero Completed Follow-ups count`);
  }
});

test("orders locked from address correction are still listed as pending until followed up", async () => {
  const shippedOrder = await makeOrder({ orderStatus: "shipped" });
  const res = await request
    .get("/api/v1/orders/follow-up/pending?limit=100")
    .set("Authorization", tokens["branch-manager"]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.items.some((o) => String(o._id) === String(shippedOrder._id)), "shipped order still needs follow-up");
});
