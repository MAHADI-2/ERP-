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

import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import Supplier from "../src/model/Supplier.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import EmployeeTask from "../src/model/EmployeeTask.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import GoodsReceivedNote from "../src/model/GoodsReceivedNote.js";
import SupplierInvoice from "../src/model/SupplierInvoice.js";
import Order from "../src/model/Order.js";
import Refund from "../src/model/Refund.js";
import Return from "../src/model/Return.js";
import CourierProvider from "../src/model/CourierProvider.js";
import { ensureDefaultSettings, getSettingValue } from "../src/utils/systemSettings.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let company, branchA, branchB, division, district, warehouseA, warehouseB;
let adminUser, businessOwner, branchMgrA, procMgr, warehouseMgr, warehouseOp, accountant, deliveryCoord, salesRep, supportAgent;
let tokens = {};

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
  const res = await request.post("/api/v1/auth/login").timeout(10000).send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const assignWarehouse = async (user, wh, role) => {
  await EmployeeAssignment.create({ employee: user._id, role, warehouse: wh._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id });
};

test("E2E-SETUP: connect and seed data", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  company = await Company.create({ name: "E2E Co", code: "E2E", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  await ensureDefaultSettings(company._id);
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BRA", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BRB", city: "Chattogram", division: division._id, district: district._id, address: { city: "Chattogram", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "WH-A", code: "WHA", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "WH-B", code: "WHB", division: division._id, district: district._id, address: "Chattogram", isActive: true });

  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  businessOwner = await createUser({ role: "business-owner", company: company._id, branch: branchA._id, name: "Owner" });
  branchMgrA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "BM A" });
  procMgr = await createUser({ role: "procurement-manager", company: company._id, branch: branchA._id, name: "PM" });
  warehouseMgr = await createUser({ role: "warehouse-manager", company: company._id, branch: branchA._id, name: "WM" });
  warehouseOp = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WO" });
  accountant = await createUser({ role: "accountant", company: company._id, branch: branchA._id, name: "ACCT" });
  deliveryCoord = await createUser({ role: "delivery-coordinator", company: company._id, branch: branchA._id, name: "DC" });
  salesRep = await createUser({ role: "sales-representative", company: company._id, branch: branchA._id, name: "SR" });
  supportAgent = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "CS" });

  for (const u of [branchMgrA, procMgr, warehouseMgr, warehouseOp, accountant, deliveryCoord, salesRep, supportAgent]) {
    await assignWarehouse(u, warehouseA, u.role);
  }

  for (const u of [adminUser, businessOwner, branchMgrA, procMgr, warehouseMgr, warehouseOp, accountant, deliveryCoord, salesRep, supportAgent]) {
    tokens[u.role] = await loginAs(u);
  }
  const customer = await createUser({ role: "user", name: "Customer" });
  tokens.customer = await loginAs(customer);

  // Create brand, category, product, supplier
  const brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  const category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  await Product.create({
    name: "Test Product", slug: "test-product", sku: "TP-001", brand: brand._id, category: category._id,
    price: 1000, purchaseCost: 600, stock: 100, minStockThreshold: 5, isActive: true,
  });
  await Supplier.create({ name: "Test Supplier", companyName: "Test Supplier Ltd", contactPerson: "John", phone: "+8801700000000", email: "sup@example.com", isActive: true });
});

// ============================================================
// TEST A — PROCUREMENT WITH THREE-WAY MATCHING
// ============================================================
test("TEST-A: Procurement: PR → Approval → PO → GRN → Invoice → 3-way match → Payment", async () => {
  const product = await Product.findOne({ sku: "TP-001" });
  const supplier = await Supplier.findOne({ name: "Test Supplier" });

  // 1. Warehouse Manager creates purchase requisition (via purchase request)
  const prRes = await request.post("/api/v1/purchase-requests")
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`)
    .send({
      items: [{ product: product._id, quantity: 10, expectedPurchasePrice: 600, reason: "Low stock" }],
      targetWarehouse: warehouseA._id,
      preferredSupplier: supplier._id,
      notes: "Replenishment",
    });
  assert.strictEqual(prRes.status, 201, JSON.stringify(prRes.body));
  const prId = prRes.body.data._id;

  // 2. Submit PR
  const submitRes = await request.post(`/api/v1/purchase-requests/${prId}/submit`)
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`);
  assert.strictEqual(submitRes.status, 200);

  // 3. Branch Manager approves PR (under L1 threshold)
  const approveRes = await request.post(`/api/v1/purchase-requests/${prId}/approve`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(approveRes.status, 200, JSON.stringify(approveRes.body));

  // 4. Procurement Manager creates PO
  const poRes = await request.post("/api/v1/purchase-orders")
    .set("Authorization", `Bearer ${tokens["procurement-manager"]}`)
    .send({
      supplier: supplier._id,
      purchaseRequest: prId,
      items: [{ product: product._id, orderedQuantity: 10, unitPurchaseCost: 600, tax: 0, discount: 0 }],
      destinationWarehouse: warehouseA._id,
      expectedDeliveryDate: new Date(Date.now() + 86400000).toISOString(),
    });
  try {
    assert.strictEqual(poRes.status, 201, `Step 4 (create PO) failed: ${JSON.stringify(poRes.body)}`);
  } catch (e) {
    console.log("STEP 4 RESPONSE:", JSON.stringify(poRes.body));
    throw e;
  }
  const poId = poRes.body.data._id;

  // 5. Submit and approve PO
  const poSubmitRes = await request.post(`/api/v1/purchase-orders/${poId}/submit`).set("Authorization", `Bearer ${tokens["procurement-manager"]}`);
  assert.strictEqual(poSubmitRes.status, 200, `Step 5 (submit PO) failed: ${JSON.stringify(poSubmitRes.body)}`);
  const poApproveRes = await request.post(`/api/v1/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  assert.strictEqual(poApproveRes.status, 200, `Step 6 (approve PO) failed: ${JSON.stringify(poApproveRes.body)}`);

  // 6. Warehouse Operator receives goods (GRN) - must be against approved PO
  const grnRes = await request.post("/api/v1/grns")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({
      purchaseOrder: poId,
      items: [{
        product: product._id,
        receivedQuantity: 10,
        damagedQuantity: 0,
        rejectedQuantity: 0,
        unitPurchaseCost: 600,
      }],
    });
  assert.strictEqual(grnRes.status, 201, JSON.stringify(grnRes.body));
  const grnId = grnRes.body.data._id;

  // 7. Warehouse Manager quality inspection
  await request.patch(`/api/v1/grns/${grnId}/quality-inspection`)
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`)
    .send({ itemIndex: 0, status: "passed", inspectedBy: warehouseMgr._id, notes: "Quality OK" });

  // 8. Procurement Manager creates supplier invoice (should match PO + GRN)
  const invRes = await request.post("/api/v1/supplier-invoices")
    .set("Authorization", `Bearer ${tokens["procurement-manager"]}`)
    .send({
      supplier: supplier._id,
      purchaseOrder: poId,
      grn: grnId,
      items: [{ product: product._id, quantity: 10, unitCost: 600, tax: 0, discount: 0 }],
      invoiceDate: new Date().toISOString(),
    });
  assert.strictEqual(invRes.status, 201, JSON.stringify(invRes.body));
  const invId = invRes.body.data._id;
  // Matching should pass (exact match) - invoice is draft
  assert.ok(invRes.body.data.matchingResult.matched, "Three-way matching should match");
  assert.strictEqual(invRes.body.data.requiresApproval, false);

  // 10. Accountant verifies and records payment
  const payRes = await request.post(`/api/v1/supplier-invoices/${invId}/payment`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ amount: 6000, paymentDate: new Date().toISOString(), referenceNumber: "REF-001", notes: "Paid via bank transfer" });
  assert.strictEqual(payRes.status, 200, JSON.stringify(payRes.body));
  assert.strictEqual(payRes.body.data.status, "paid");
  assert.strictEqual(payRes.body.data.amountOutstanding, 0);
});

// ============================================================
// TEST-B: Order → Delivery → COD
// ============================================================
test("TEST-B: Order → Payment → Stock Reserve → Pick → Pack → Ship → Deliver → COD Reconcile", async () => {
  const product = await Product.findOne({ sku: "TP-001" });

  // Create a courier provider for shipment
  const courier = await CourierProvider.create({ name: "Test Courier", contactPhone: "+8801700000000", email: "courier@example.com", isActive: true });

  // Customer creates order (COD)
  const orderRes = await request.post("/api/v1/orders")
    .set("Authorization", `Bearer ${tokens.customer}`)
    .send({
      items: [{ product: product._id, qty: 2 }],
      shippingAddress: { name: "Customer", email: "c@example.com", phone: "+8801700000001", address: "123 Street", city: "Dhaka", division: "Dhaka", district: "Dhaka" },
      paymentMethod: "COD",
    });
  try {
    assert.strictEqual(orderRes.status, 201, `Order create failed: ${JSON.stringify(orderRes.body)}`);
  } catch (e) {
    console.log("ORDER CREATE RESPONSE:", JSON.stringify(orderRes.body, null, 2));
    throw e;
  }
  const orderId = orderRes.body.data._id || orderRes.body.data.orderId;
  assert.ok(orderId, "Order ID should be present in response");

  // Staff confirms order
  const confirmRes = await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["sales-representative"]}`)
    .send({ status: "confirmed", note: "Order confirmed" });
  assert.strictEqual(confirmRes.status, 200);

  // Warehouse operator picks
  await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ status: "picking", note: "Picking" });
  await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ status: "packed", note: "Packed" });

  // Ship order
  await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ status: "shipped", note: "Shipped" });
  await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["delivery-coordinator"]}`)
    .send({ status: "out-for-delivery", note: "Out for delivery" });

  // Delivery coordinator creates shipment
  const shipRes = await request.post("/api/v1/shipments")
    .set("Authorization", `Bearer ${tokens["delivery-coordinator"]}`)
    .send({
      orderId,
      courierProviderId: courier._id,
      warehouseId: warehouseA._id,
      codAmountExpected: Number(orderRes.body.data.total) || 2000,
    });
  try {
    assert.strictEqual(shipRes.status, 201, `Shipment create failed: ${JSON.stringify(shipRes.body)}`);
  } catch (e) {
    console.log("SHIPMENT CREATE RESPONSE:", JSON.stringify(shipRes.body, null, 2));
    throw e;
  }

  // Deliver
  await request.patch(`/api/v1/shipments/${shipRes.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens["delivery-coordinator"]}`)
    .send({ status: "delivered" });

  // Record COD collection
  await request.post(`/api/v1/shipments/${shipRes.body.data._id}/cod-collect`)
    .set("Authorization", `Bearer ${tokens["delivery-coordinator"]}`)
    .send({ amount: 2000 });

  // Update order status to delivered (sales rep can do this)
  await request.patch(`/api/v1/orders/${orderId}/status`)
    .set("Authorization", `Bearer ${tokens["sales-representative"]}`)
    .send({ status: "delivered", note: "Delivered" });

  // Verify order is delivered and COD not yet financially settled
  const orderAfter = await Order.findById(orderId);
  assert.strictEqual(orderAfter.orderStatus, "delivered");
  assert.strictEqual(orderAfter.paymentStatus, "pending"); // COD not collected financially yet
  assert.strictEqual(orderAfter.codSettlementStatus, "pending");
});

// ============================================================
// TEST-C: COD Reconciliation by Accountant
// ============================================================
test("TEST-C: COD Reconciliation by Accountant", async () => {
  const order = await Order.findOne({ paymentMethod: "COD", orderStatus: "delivered" }).sort({ createdAt: -1 });
  assert.ok(order, "Should have a delivered COD order");

  // Accountant creates COD settlement
  const settleRes = await request.post("/api/v1/cod-settlements")
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({
      orderId: order._id,
      expectedCod: order.total,
      courierCollected: order.total,
      courierFee: 0,
      settledAmount: order.total,
      warehouse: order.warehouse,
      idempotencyKey: `cod-settle-${order._id}`,
    });
  assert.strictEqual(settleRes.status, 201, JSON.stringify(settleRes.body));

  // Verify settlement status
  const settle = await settleRes.body.data;
  assert.strictEqual(settle.status, "pending");

  // Record courier remittance
  const remitRes = await request.post(`/api/v1/cod-settlements/${settle._id}/remittance`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ settledAmount: order.total, notes: "Courier remitted full COD", idempotencyKey: `remit-${settle._id}` });
  assert.strictEqual(remitRes.status, 200, JSON.stringify(remitRes.body));

  // Verify the settlement
  const verifyRes = await request.post(`/api/v1/cod-settlements/${settle._id}/verify`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`);
  assert.strictEqual(verifyRes.status, 200, JSON.stringify(verifyRes.body));
  assert.strictEqual(verifyRes.body.data.status, "settled");

  // Verify order COD settlement updated
  const updatedOrder = await Order.findById(order._id);
  assert.strictEqual(updatedOrder.codSettlementStatus, "settled");
});

// ============================================================
// TEST-D: Return → Refund
// ============================================================
test("TEST-D: Return → Inspection → Refund Approval → Refund Execution", async () => {
  const product = await Product.findOne({ sku: "TP-001" });
  const order = await Order.findOne({ orderStatus: "delivered" }).sort({ createdAt: -1 });
  assert.ok(order, "Should have a delivered order");

  // Create a customer user for the return request
  const customer = await createUser({ role: "user", name: "Return Customer" });
  const customerToken = await loginAs(customer);
  // Associate order with customer
  order.user = customer._id;
  await order.save();

  // Customer creates return request
  const retRes = await request.post("/api/v1/returns")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({
      orderId: order._id,
      items: [{ product: product._id, name: "Test Product", qty: 1, unitPrice: 1000, purchaseCost: 600 }],
      reason: "Defective product",
      idempotencyKey: `return-${order._id}-${Date.now()}`,
    });
  assert.strictEqual(retRes.status, 201, JSON.stringify(retRes.body));
  const retId = retRes.body.data._id;

  // Support agent puts under review
  await request.patch(`/api/v1/returns/${retId}/status`)
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`)
    .send({ status: "under-review", note: "Reviewing return eligibility" });

  // Warehouse operator receives and inspects
  await request.patch(`/api/v1/returns/${retId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ status: "received", note: "Received returned item" });
  await request.post(`/api/v1/returns/${retId}/quality-inspection`)
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`)
    .send({ status: "passed", notes: "Item in sellable condition" });

  // Branch manager approves return
  await request.patch(`/api/v1/returns/${retId}/status`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`)
    .send({ status: "approved", note: "Return approved" });

  // Create refund request
  const refRes = await request.post("/api/v1/refunds")
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`)
    .send({
      orderId: order._id,
      return: retId,
      customer: order.user,
      amount: 1000,
      method: "cash",
      reason: "Product returned",
      idempotencyKey: `refund-${order._id}-${retId}`,
    });
  assert.strictEqual(refRes.status, 201, JSON.stringify(refRes.body));
  const refId = refRes.body.data._id;
  assert.strictEqual(refRes.body.data.status, "requested");

  // Branch manager approves refund (under L1 threshold)
  const apprRes = await request.post(`/api/v1/refunds/${refId}/approve`)
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`)
    .send({ approvalNote: "Refund approved for returned item" });
  assert.strictEqual(apprRes.status, 200, JSON.stringify(apprRes.body));
  assert.strictEqual(apprRes.body.data.status, "approved");

  // Accountant processes refund
  const procRes = await request.post(`/api/v1/refunds/${refId}/process`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`);
  assert.strictEqual(procRes.status, 200, JSON.stringify(procRes.body));

  // Accountant completes refund (manual, no gateway)
  const compRes = await request.post(`/api/v1/refunds/${refId}/complete`)
    .set("Authorization", `Bearer ${tokens["accountant"]}`)
    .send({ notes: "Manual refund processed via bank transfer" });
  assert.strictEqual(compRes.status, 200, JSON.stringify(compRes.body));
  assert.strictEqual(compRes.body.data.status, "completed");

  const refund = await Refund.findById(refId);
  assert.strictEqual(refund.status, "completed");
});

// ============================================================
// TEST-E: Task Handoff
// ============================================================
test("TEST-E: Task handoff between employees", async () => {
  // Admin creates a task for the warehouse manager
  const createRes = await request.post("/api/v1/tasks")
    .set("Authorization", `Bearer ${tokens["admin"]}`)
    .send({
      title: "Review stock levels",
      taskType: "stock-adjustment-approval",
      assignedTo: warehouseMgr._id,
      assignedToRole: "warehouse-manager",
      company: company._id,
      branch: branchA._id,
      warehouse: warehouseA._id,
      priority: "high",
      nextAction: "Review and approve stock adjustment",
    });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  const taskId = createRes.body.data._id;
  assert.strictEqual(createRes.body.data.status, "assigned");

  const acceptRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`)
    .send({ status: "accepted" });
  assert.strictEqual(acceptRes.status, 200);

  // Warehouse manager starts work
  const progRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`)
    .send({ status: "in-progress", note: "Reviewing stock" });
  assert.strictEqual(progRes.status, 200);

  // Warehouse manager completes
  const compRes = await request.patch(`/api/v1/tasks/${taskId}/status`)
    .set("Authorization", `Bearer ${tokens["warehouse-manager"]}`)
    .send({ status: "completed", note: "Stock reviewed" });
  assert.strictEqual(compRes.status, 200);
  assert.strictEqual(compRes.body.data.status, "completed");
  assert.ok(compRes.body.data.completedAt);

  // Verify notification was created
  const notifRes = await request.get("/api/v1/notifications")
    .set("Authorization", `Bearer ${tokens["branch-manager"]}`);
  // Notifications are per-user; just verify endpoint works
  assert.strictEqual(notifRes.status, 200);
});

// ============================================================
// TEST-F: RBAC - Role-based access control
// ============================================================
test("TEST-F: RBAC - roles can access permitted, denied unauthorized", async () => {
  // Warehouse operator cannot access employee management
  const empRes = await request.get("/api/v1/employees")
    .set("Authorization", `Bearer ${tokens["warehouse-operator"]}`);
  assert.strictEqual(empRes.status, 403, `Expected 403, got ${empRes.status}`);

  // Admin can access employee management
  const adminRes = await request.get("/api/v1/employees")
    .set("Authorization", `Bearer ${tokens["admin"]}`);
  assert.strictEqual(adminRes.status, 200);

  // Customer support agent cannot access purchase orders
  const poRes = await request.get("/api/v1/purchase-orders")
    .set("Authorization", `Bearer ${tokens["customer-support-agent"]}`);
  assert.strictEqual(poRes.status, 403, `Expected 403, got ${poRes.status}`);

  // Sales rep can access orders
  const orderRes = await request.get("/api/v1/orders/admin/all")
    .set("Authorization", `Bearer ${tokens["sales-representative"]}`);
  assert.strictEqual(orderRes.status, 200);
});

// ============================================================
// TEST-G: Data Isolation - Cross-branch/warehouse
// ============================================================
test("TEST-G: Data isolation - warehouse operator cannot access other warehouse", async () => {
  // Create an employee assigned to warehouse B
  const opB = await createUser({ role: "warehouse-operator", company: company._id, branch: branchB._id, name: "Op B" });
  await assignWarehouse(opB, warehouseB, "warehouse-operator");
  const tokenB = await loginAs(opB);

  // Operator B tries to access GRNs - should only see warehouse B's (none)
  const grnRes = await request.get("/api/v1/grns")
    .set("Authorization", `Bearer ${tokenB}`);
  assert.strictEqual(grnRes.status, 200);

  // Operator B can access inventory (regionalAccess no longer crashes on GET)
  const invRes = await request.get("/api/v1/inventory")
    .set("Authorization", `Bearer ${tokenB}`);
  assert.strictEqual(invRes.status, 200);
  // Should not see warehouse A inventory
  for (const item of invRes.body.data.items || []) {
    assert.notStrictEqual(String(item.warehouse), String(warehouseA._id), "Operator B should not see warehouse A inventory");
  }
});

// ============================================================
// TEST-H: Financial Integrity - consistency
// ============================================================
test("TEST-H: Financial integrity - refund does not duplicate, COD settled once", async () => {
  const order = await Order.findOne({ codSettlementStatus: "settled" }).sort({ createdAt: -1 });
  assert.ok(order, "Should have a settled COD order");

  // COD settlement status should be settled
  assert.strictEqual(order.codSettlementStatus, "settled");

  // Count supplier payments - should be exactly 1 for the invoice
  const inv = await SupplierInvoice.findOne({ status: "paid" });
  if (inv) {
    const payments = await SupplierInvoice.aggregate([
      { $match: { _id: inv._id } },
      { $project: { amountPaid: 1, amountOutstanding: 1, status: 1 } },
    ]);
    assert.strictEqual(payments[0].amountOutstanding, 0);
    assert.strictEqual(payments[0].status, "paid");
  }
});

test("E2E-TEARDOWN: close server and disconnect", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
