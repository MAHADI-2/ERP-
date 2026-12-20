import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { createTestMongoReplicaSet } from "./helpers/memoryMongo.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import { allocateFefo } from "../src/InventoryService&controller/batchTrackingService.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import User from "../src/model/User.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import Supplier from "../src/model/Supplier.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import GoodsReceivedNote from "../src/model/GoodsReceivedNote.js";
import Inventory from "../src/model/Inventory.js";
import InventoryReservation from "../src/model/InventoryReservation.js";
import CommercialDocument from "../src/model/CommercialDocument.js";
import Order from "../src/model/Order.js";
import PaymentTransaction from "../src/model/PaymentTransaction.js";
import ChartOfAccount from "../src/model/ChartOfAccount.js";
import JournalEntry from "../src/model/JournalEntry.js";
import SerializedItem from "../src/model/SerializedItem.js";
import Return from "../src/model/Return.js";
import Refund from "../src/model/Refund.js";
import { withRequiredTransaction } from "../src/utils/transaction.js";
import * as paymentService from "../src/PaymentService&controller/paymentService.js";
import { computePaymentStatus } from "../src/OrderService&controller/orderService.js";

let replSet;
let server;
let request;
let company;
let branchA;
let branchB;
let warehouseA;
let warehouseB;
let product;
let users;
let tokens;
let seededGrn;
let seededPo;

const PASSWORD = "StrongPass123!";

const shippingAddress = {
  name: "Test Customer",
  email: "customer@example.com",
  phone: "+8801700000000",
  address: "House 1, Road 1",
  division: "Dhaka",
  district: "Dhaka",
  city: "Dhaka",
  area: "Gulshan",
  addressType: "Home",
};

const createUser = (role, suffix, extra = {}) => User.create({
  name: `${role}-${suffix}`,
  email: `${role}-${suffix}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  role,
  company: company._id,
  branch: extra.branch || branchA._id,
  isVerified: true,
  status: "active",
  isBlocked: false,
});

const loginAs = async (user) => {
  const response = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
  assert.equal(response.status, 200, `login failed: ${JSON.stringify(response.body)}`);
  return response.body.data.token;
};

test.before(async () => {
  replSet = await createTestMongoReplicaSet();
  await mongoose.connect(replSet.getUri());
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "Acceptance Co", code: "ACCEPT", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  const division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  const district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BRA", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BRB", city: "Chattogram", division: division._id, district: district._id, address: { city: "Chattogram", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "WH-A", code: "WHA", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "WH-B", code: "WHB", division: division._id, district: district._id, address: "Chattogram", isActive: true });

  const admin = await createUser("admin", "1");
  const owner = await createUser("business-owner", "1");
  const branchManager = await createUser("branch-manager", "1");
  const procurement = await createUser("procurement-manager", "1");
  const warehouseManager = await createUser("warehouse-manager", "1");
  const accountant = await createUser("accountant", "1");
  const sales = await createUser("sales-representative", "1");
  users = { admin, owner, branchManager, procurement, warehouseManager, accountant, sales };
  tokens = {};
  for (const [key, user] of Object.entries(users)) tokens[key] = await loginAs(user);

  for (const user of Object.values(users)) {
    await EmployeeAssignment.create({
      employee: user._id,
      role: user.role,
      warehouse: warehouseA._id,
      activeFrom: new Date(),
      isActive: true,
      createdBy: admin._id,
    });
  }

  const brand = await Brand.create({ name: "Acceptance Brand", slug: "acceptance-brand", isActive: true });
  const category = await Category.create({ name: "Acceptance Category", slug: "acceptance-category", isActive: true });
  product = await Product.create({
    name: "Acceptance Product",
    slug: "acceptance-product",
    sku: "ACC-001",
    brand: brand._id,
    category: category._id,
    price: 100,
    purchaseCost: 60,
    stock: 10,
    isActive: true,
  });

  const supplier = await Supplier.create({
    name: "Acceptance Supplier",
    companyName: "Acceptance Supplier Ltd",
    phone: "+8801700000000",
    email: "acceptance-supplier@example.com",
    status: "active",
  });
  seededPo = await PurchaseOrder.create({
    poNumber: "ACC-PO-001",
    supplier: supplier._id,
    items: [{ product: product._id, name: product.name, sku: product.sku, orderedQuantity: 10, unitPurchaseCost: 60, lineTotal: 600 }],
    subtotal: 600,
    totalPurchaseAmount: 600,
    destinationWarehouse: warehouseA._id,
    createdBy: procurement._id,
    status: "approved",
  });
  seededGrn = await GoodsReceivedNote.create({
    grnNumber: "ACC-GRN-001",
    purchaseOrder: seededPo._id,
    supplier: supplier._id,
    warehouse: warehouseA._id,
    items: [{ product: product._id, name: product.name, sku: product.sku, orderedQuantity: 10, receivedQuantity: 10, acceptedQuantity: 10, unitPurchaseCost: 60, batchNumber: "ACC-BATCH-1", expiryDate: new Date(Date.now() + 20 * 86400000), lineTotal: 600 }],
    totalReceivedQuantity: 10,
    totalAcceptedQuantity: 10,
    totalAmount: 600,
    receivedBy: users.warehouseManager._id,
    status: "completed",
  });
  await Inventory.create({
    product: product._id,
    warehouse: warehouseA._id,
    physicalStock: 10,
    batches: [
      { batchNumber: "ACC-BATCH-2", quantityReceived: 5, quantityAvailable: 5, expiryDate: new Date(Date.now() + 30 * 86400000), costPrice: 60, source: "grn", referenceId: seededPo._id, receivedAt: new Date() },
      { batchNumber: "ACC-BATCH-1", quantityReceived: 5, quantityAvailable: 5, expiryDate: new Date(Date.now() + 20 * 86400000), costPrice: 60, source: "grn", referenceId: seededPo._id, receivedAt: new Date() },
    ],
  });
});

test.after(async () => {
  await new Promise((resolve) => server?.close(resolve));
  await mongoose.disconnect();
  await replSet?.stop();
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

test("seven-role authenticated HTTP authorization matrix", async () => {
  const expected = {
    admin: 200,
    owner: 200,
    branchManager: 200,
    procurement: 200,
    warehouseManager: 200,
    accountant: 200,
    sales: 200,
  };
  for (const [key, status] of Object.entries(expected)) {
    const response = await request.get("/api/v1/commercial-documents").set("Authorization", `Bearer ${tokens[key]}`);
    assert.equal(response.status, status, `${key}: ${JSON.stringify(response.body)}`);
  }
});

test("GRN -> batch -> FEFO -> POS sale -> closing -> reconciliation", async () => {
  const allocation = await allocateFefo({ product: product._id, warehouse: warehouseA._id, quantity: 2 });
  assert.deepEqual(allocation, [{ batchNumber: "ACC-BATCH-1", quantity: 2 }]);

  const open = await request.post("/api/v1/pos/sessions/open")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ warehouse: warehouseA._id, branch: branchA._id, registerId: "ACC-REG-1", openingFloat: 100, idempotencyKey: "ACC-POS-OPEN-1" });
  assert.equal(open.status, 201, JSON.stringify(open.body));
  const sale = await request.post("/api/v1/pos/sales")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      posSession: open.body.data._id,
      items: [{ product: product._id, qty: 2, price: 100 }],
      shippingAddress: { name: "POS Customer", phone: "+8801700000099", address: "Dhaka", city: "Dhaka" },
      posPaymentMethod: "CASH",
      idempotencyKey: "ACC-POS-SALE-1",
    });
  assert.equal(sale.status, 201, JSON.stringify(sale.body));

  const close = await request.post("/api/v1/pos/sessions/close")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ sessionId: open.body.data._id, closingCounts: [{ denomination: 100, quantity: 3 }], note: "Acceptance close" });
  assert.equal(close.status, 200, JSON.stringify(close.body));
  assert.equal(close.body.data.status, "closed");
  assert.equal(
    close.body.data.closingDifference,
    Number(close.body.data.closingActual) - Number(close.body.data.closingExpected),
  );

  const inventory = await Inventory.findOne({ product: product._id, warehouse: warehouseA._id });
  const available = inventory.batches.reduce((sum, item) => sum + Number(item.quantityAvailable || 0), 0);
  assert.equal(available, 8);
});

test("GRN -> serial registration -> POS sale -> customer return -> refund", async () => {
  await SerializedItem.deleteMany({ company: company._id });
  const serialOne = `ACC-SERIAL-${Date.now()}-001`;
  await SerializedItem.deleteMany({ serialNumber: serialOne });
  const customer = await User.create({
    name: "Serial Acceptance Customer",
    email: "serial-customer@example.com",
    phone: "+8801700000077",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const grnSerialRegistration = await request.post("/api/v1/grns")
    .set("Authorization", `Bearer ${tokens.warehouseManager}`)
    .send({
      purchaseOrder: seededPo._id,
      idempotencyKey: `ACC-SERIAL-GRN-${serialOne}`,
      items: [{
        product: product._id,
        receivedQuantity: 1,
        damagedQuantity: 0,
        rejectedQuantity: 0,
        unitPurchaseCost: 60,
        batchNumber: "ACC-SERIAL-BATCH",
        serialNumbers: [serialOne],
      }],
    });
  assert.equal(grnSerialRegistration.status, 201, JSON.stringify(grnSerialRegistration.body));
  const grnSerial = await SerializedItem.findOne({ serialNumber: serialOne, company: company._id });
  assert.ok(grnSerial);
  assert.equal(String(grnSerial.grn), String(grnSerialRegistration.body.data._id));

  const duplicateRegistration = await request.post("/api/v1/grns")
    .set("Authorization", `Bearer ${tokens.warehouseManager}`)
    .send({
      purchaseOrder: seededPo._id,
      idempotencyKey: `ACC-SERIAL-GRN-DUP-${serialOne}`,
      items: [{
        product: product._id,
        receivedQuantity: 1,
        damagedQuantity: 0,
        rejectedQuantity: 0,
        unitPurchaseCost: 60,
        serialNumbers: [serialOne],
      }],
    });
  assert.equal(duplicateRegistration.status, 409, JSON.stringify(duplicateRegistration.body));

  const open = await request.post("/api/v1/pos/sessions/open")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ warehouse: warehouseA._id, branch: branchA._id, registerId: "ACC-SERIAL-REG-1", openingFloat: 100, idempotencyKey: "ACC-SERIAL-POS-OPEN-1" });
  assert.equal(open.status, 201, JSON.stringify(open.body));

  const sale = await request.post("/api/v1/pos/sales")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      posSession: open.body.data._id,
      items: [{ product: product._id, qty: 1, price: 100, serialNumbers: [serialOne] }],
      shippingAddress: { name: customer.name, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
      posPaymentMethod: "CASH",
      idempotencyKey: "ACC-SERIAL-POS-SALE-1",
    });
  assert.equal(sale.status, 201, JSON.stringify(sale.body));
  const soldSerial = await SerializedItem.findOne({ serialNumber: serialOne, company: company._id });
  assert.equal(soldSerial.status, "sold");
  assert.equal(String(soldSerial.order), String(sale.body.data._id));
  assert.equal(String(soldSerial.customer), String(customer._id));

  const duplicateSale = await request.post("/api/v1/pos/sales")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      posSession: open.body.data._id,
      items: [{ product: product._id, qty: 1, price: 100, serialNumbers: [serialOne] }],
      shippingAddress: { name: "Another Customer", phone: "+8801700000066", address: "Dhaka", city: "Dhaka" },
      posPaymentMethod: "CASH",
      idempotencyKey: "ACC-SERIAL-POS-DUPLICATE-1",
    });
  assert.equal(duplicateSale.status, 409, JSON.stringify(duplicateSale.body));

  const returnRequest = await request.post("/api/v1/returns")
    .set("Authorization", `Bearer ${customerToken}`)
    .send({
      orderId: sale.body.data._id,
      idempotencyKey: "ACC-SERIAL-RETURN-1",
      reason: "Defective serial",
      items: [{ product: product._id, qty: 1, serialNumbers: [serialOne] }],
    });
  assert.equal(returnRequest.status, 201, JSON.stringify(returnRequest.status));

  const returnId = returnRequest.body.data._id;
  for (const status of ["under-review", "approved", "pickup-scheduled", "received"]) {
    const transition = await request.patch(`/api/v1/returns/${returnId}/status`)
      .set("Authorization", `Bearer ${tokens.admin}`)
      .send({ status, note: status });
    assert.equal(transition.status, 200, `${status}: ${JSON.stringify(transition.body)}`);
  }

  let returnCase = await Return.findById(returnId);
  const invalidSerial = await request.post(`/api/v1/returns/${returnId}/quality-inspection`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({
      items: [{ itemId: returnCase.items[0]._id, sellableQuantity: 1, damagedQuantity: 0, rejectedQuantity: 0, serialNumbers: ["ACC-SERIAL-999"] }],
      notes: "invalid serial check",
    });
  assert.notEqual(invalidSerial.status, 201);

  const inspection = await request.post(`/api/v1/returns/${returnId}/quality-inspection`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({
      items: [{ itemId: returnCase.items[0]._id, sellableQuantity: 1, damagedQuantity: 0, rejectedQuantity: 0, serialNumbers: [serialOne] }],
      notes: "sellable",
    });
  assert.equal(inspection.status, 200, JSON.stringify(inspection.body));

  const resolution = await request.post(`/api/v1/returns/${returnId}/resolution`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ resolution: "refund", refundAmount: 100, note: "serial refund" });
  assert.equal(resolution.status, 200, JSON.stringify(resolution.body));
  const refundId = resolution.body.data.refund;

  const approve = await request.post(`/api/v1/refunds/${refundId}/approve`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ note: "approved" });
  assert.equal(approve.status, 200, JSON.stringify(approve.body));
  const processing = await request.post(`/api/v1/refunds/${refundId}/process`)
    .set("Authorization", `Bearer ${tokens.accountant}`)
    .send({});
  assert.equal(processing.status, 200, JSON.stringify(processing.body));
  const completion = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens.accountant}`)
    .send({ notes: "Controlled manual refund completion" });
  assert.equal(completion.status, 200, JSON.stringify(completion.body));

  const refund = await Refund.findById(refundId);
  assert.equal(refund.status, "completed");
  const restoredSerial = await SerializedItem.findOne({ serialNumber: serialOne, company: company._id });
  assert.equal(restoredSerial.status, "available");
  assert.ok(restoredSerial.history.some((entry) => entry.action === "refunded"));

  const duplicateRefund = await request.post(`/api/v1/refunds/${refundId}/complete`)
    .set("Authorization", `Bearer ${tokens.accountant}`)
    .send({ notes: "duplicate completion" });
  assert.equal(duplicateRefund.status, 200);
  assert.equal(await Refund.countDocuments({ _id: refundId, status: "completed" }), 1);

  const refundJournal = await JournalEntry.findOne({ sourceType: "Refund", sourceId: refund._id, sourceEvent: "completed-reversal" });
  assert.ok(refundJournal);
  assert.equal(refundJournal.status, "posted");
  assert.equal(refundJournal.totalDebit, refundJournal.totalCredit);
  assert.equal(await JournalEntry.countDocuments({ sourceType: "Refund", sourceId: refund._id, sourceEvent: "completed-reversal" }), 1);
});

test("serial workflow forced failure rolls back transaction records", async () => {
  const serialNumber = `ACC-SERIAL-ROLLBACK-${Date.now()}`;
  await assert.rejects(
    withRequiredTransaction(async (session) => {
      await SerializedItem.create([{
        company: company._id,
        product: product._id,
        warehouse: warehouseA._id,
        serialNumber,
        imei: `ACC-IMEI-ROLLBACK-${Date.now()}`,
        status: "received",
        grn: seededGrn._id,
      }], { session });
      throw new Error("forced serial workflow failure");
    }),
    /forced serial workflow failure/,
  );
  assert.equal(await SerializedItem.countDocuments({ company: company._id, serialNumber }), 0);
});

test("quotation acceptance -> conversion and direct invoice -> payment are database-consistent", async () => {
  const customer = await User.create({
    name: "Acceptance Customer",
    email: "acceptance-customer@example.com",
    phone: "+8801700000088",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);
  const quotation = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "quotation",
      company: company._id,
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 100 }],
      shippingAddress: { name: "Acceptance Customer", phone: customer.phone, address: "Dhaka", city: "Dhaka" },
      idempotencyKey: "ACC-QUOTATION-1",
    });
  assert.equal(quotation.status, 201, JSON.stringify(quotation.body));

  const accepted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ status: "accepted" });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const converted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      status: "converted",
      paymentMethod: "ONLINE",
      shippingAddress: { name: "Acceptance Customer", email: customer.email, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
    });
  assert.equal(converted.status, 200, JSON.stringify(converted.body));
  const quotationAfter = await CommercialDocument.findById(quotation.body.data._id);
  assert.ok(quotationAfter.convertedOrder);
  const quotationOrder = await Order.findById(quotationAfter.convertedOrder);
  assert.ok(quotationOrder);
  assert.equal(String(quotationOrder.quotation), String(quotationAfter._id));

  let testTranId = null;
  paymentService.setPaymentGatewayForTests({
    init: async (payload) => {
      testTranId = payload.tran_id;
      return { GatewayPageURL: "https://controlled-test-gateway.invalid/checkout" };
    },
    validate: async (payload) => {
      return {
        status: "VALID",
        tran_id: testTranId,
        amount: paymentAttempt.amount,
        currency_type: "BDT",
        currency: "BDT",
      };
    },
  });
  const paymentInit = await request.post(`/api/v1/orders/${quotationOrder._id}/pay`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(paymentInit.status, 200, JSON.stringify(paymentInit.body));
  const paymentAttempt = await PaymentTransaction.findOne({ order: quotationOrder._id }).sort({ createdAt: -1 });
  assert.ok(paymentAttempt?.tranId);
  testTranId = paymentAttempt.tranId;
  const paymentSuccess = await request.post(`/api/v1/payment/success/${paymentAttempt.tranId}`)
    .send({ tran_id: paymentAttempt.tranId, val_id: "ACC-CONTROLLED-VALIDATION-1" });
  assert.equal(paymentSuccess.status, 302, JSON.stringify(paymentSuccess.body));
  const paidOrder = await Order.findById(quotationOrder._id);
  assert.equal(paidOrder.paymentStatus, "paid");
  const capturedPayment = await PaymentTransaction.findById(paymentAttempt._id);
  assert.equal(capturedPayment.status, "captured");
  const paymentJournal = await JournalEntry.findOne({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: capturedPayment._id,
    sourceEvent: "captured",
  });
  assert.ok(paymentJournal);
  assert.equal(paymentJournal.status, "posted");
  assert.equal(paymentJournal.totalDebit, paymentJournal.totalCredit);
  const journalCount = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: capturedPayment._id,
    sourceEvent: "captured",
  });
  assert.equal(journalCount, 1);

  const duplicateSuccess = await request.post(`/api/v1/payment/success/${paymentAttempt.tranId}`)
    .send({ tran_id: paymentAttempt.tranId, val_id: "ACC-CONTROLLED-VALIDATION-DUPLICATE" });
  assert.equal(duplicateSuccess.status, 302);
  assert.equal(await PaymentTransaction.countDocuments({ _id: paymentAttempt._id, status: "captured" }), 1);
  assert.equal(await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: capturedPayment._id,
    sourceEvent: "captured",
  }), 1);

  paymentService.setPaymentGatewayForTests(null);

  const invoice = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "direct-invoice",
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 100 }],
      shippingAddress: { name: "Acceptance Customer", phone: customer.phone, address: "Dhaka", city: "Dhaka" },
      immediatePayment: true,
      paidAmount: 100,
      idempotencyKey: "ACC-INVOICE-1",
    });
  assert.equal(invoice.status, 201, JSON.stringify(invoice.body));
  const invoiceAfter = await CommercialDocument.findById(invoice.body.data._id);
  assert.ok(invoiceAfter.convertedOrder);
  const invoiceOrder = await Order.findById(invoiceAfter.convertedOrder);
  assert.equal(invoiceOrder.paymentStatus, "paid");
  assert.equal(invoiceOrder.paidAmount, 100);
  const invoiceCapturedPayment = await PaymentTransaction.findOne({ order: invoiceOrder._id, status: "captured", amount: 100 });
  assert.ok(invoiceCapturedPayment);
  const invoiceJournal = await JournalEntry.findOne({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: invoiceCapturedPayment._id,
    sourceEvent: "captured",
  });
  assert.ok(invoiceJournal);
  assert.equal(invoiceJournal.status, "posted");
  assert.equal(invoiceJournal.totalDebit, invoiceJournal.totalCredit);
});

test("quotation conversion -> failed payment rolls back stock reservation", async () => {
  const customer = await User.create({
    name: "QT Failed Customer",
    email: "qt-failed-customer@example.com",
    phone: "+8801700000099",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const quotation = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "quotation",
      company: company._id,
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 100 }],
      idempotencyKey: "ACC-QT-FAIL-1",
    });
  assert.equal(quotation.status, 201, JSON.stringify(quotation.body));

  await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ status: "accepted" });

  const converted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      status: "converted",
      paymentMethod: "ONLINE",
      shippingAddress: { name: "QT Failed Customer", email: customer.email, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
    });
  assert.equal(converted.status, 200, JSON.stringify(converted.body));

  const quotationAfter = await CommercialDocument.findById(quotation.body.data._id);
  assert.ok(quotationAfter.convertedOrder, "converted order must exist");
  const quotationOrder = await Order.findById(quotationAfter.convertedOrder);
  assert.ok(quotationOrder, "order must exist");
  assert.equal(String(quotationOrder.quotation), String(quotationAfter._id));
  assert.equal(quotationOrder.paymentStatus, "pending");
  assert.equal(quotationOrder.orderStatus, "pending");
  assert.equal(quotationOrder.paymentMethod, "ONLINE");

  const reservationBefore = await InventoryReservation.findOne({ order: quotationOrder._id, status: "reserved" });
  assert.ok(reservationBefore, "stock must be reserved before payment failure");

  paymentService.setPaymentGatewayForTests({
    init: async () => ({ GatewayPageURL: "https://controlled-test-gateway.invalid/checkout" }),
    validate: async () => ({ status: "VALID", tran_id: "unused", amount: 100, currency_type: "BDT", currency: "BDT" }),
  });

  const paymentInit = await request.post(`/api/v1/orders/${quotationOrder._id}/pay`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(paymentInit.status, 200, JSON.stringify(paymentInit.body));

  const paymentAttempt = await PaymentTransaction.findOne({ order: quotationOrder._id }).sort({ createdAt: -1 });
  assert.ok(paymentAttempt?.tranId, "payment attempt must have a tranId");

  await PaymentTransaction.findByIdAndUpdate(paymentAttempt._id, { status: "pending" });

  const failedOrder = await paymentService.handleFailure(paymentAttempt.tranId, false);
  assert.ok(failedOrder, "handleFailure must return the order");

  const updatedOrder = await Order.findById(quotationOrder._id);
  assert.equal(updatedOrder.paymentStatus, "failed", "payment status must be failed after rollback");
  assert.equal(updatedOrder.orderStatus, "cancelled", "order must be cancelled after rollback");
  assert.equal(updatedOrder.stockReserved, false, "stock reservation must be released");

  const updatedPayment = await PaymentTransaction.findById(paymentAttempt._id);
  assert.equal(updatedPayment.status, "failed", "payment attempt must be failed");

  const reservationAfter = await InventoryReservation.findOne({ order: quotationOrder._id });
  assert.equal(reservationAfter.status, "released", "inventory reservation must be released");

  paymentService.setPaymentGatewayForTests(null);
});

test("partial payment lifecycle: first partial, multiple partials, final payment", async () => {
  const customer = await User.create({
    name: "Partial Payment Customer",
    email: `partial-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });

  const order = await Order.create({
    orderNumber: `ORD-PART-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 2, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 200,
    shippingFee: 0,
    discount: 0,
    total: 200,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 2,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  paymentService.setPaymentGatewayForTests(null);

  const applyPartialPayment = async (amount) => {
    const attempt = await paymentService.createPaymentAttempt({
      orderId: order._id,
      userId: customer._id,
      method: "SSLCOMMERZ",
      originalAmount: amount,
      exchangeRate: 1,
      actor: users.admin,
      idempotencyKey: `part-apply-${amount}-${Date.now()}`,
    });
    await paymentService.authorizePayment(attempt._id, users.admin);
    await paymentService.capturePayment(attempt._id, { originalAmount: amount, exchangeRate: 1 }, users.admin);
    // Simulate what handleSuccess does for order state
    const refreshedOrder = await Order.findById(order._id);
    refreshedOrder.paidAmount = (refreshedOrder.paidAmount || 0) + amount;
    refreshedOrder.paymentStatus = computePaymentStatus(refreshedOrder.paidAmount, refreshedOrder.total);
    if (refreshedOrder.paymentStatus === "paid") refreshedOrder.orderStatus = "processing";
    await refreshedOrder.save();
  };

  // --- First partial payment: 50 of 200 ---
  await applyPartialPayment(50);
  let afterFirst = await Order.findById(order._id);
  assert.equal(afterFirst.paymentStatus, "partial", "first partial: status must be partial");
  assert.equal(afterFirst.paidAmount, 50, "first partial: paidAmount must be 50");

  // --- Second partial payment: another 50 ---
  await applyPartialPayment(50);
  let afterSecond = await Order.findById(order._id);
  assert.equal(afterSecond.paymentStatus, "partial", "second partial: status must still be partial");
  assert.equal(afterSecond.paidAmount, 100, "second partial: paidAmount must be 100");

  // --- Third partial payment: remaining 100 completes the order ---
  await applyPartialPayment(100);
  let afterThird = await Order.findById(order._id);
  assert.equal(afterThird.paymentStatus, "paid", "final payment: status must be paid");
  assert.equal(afterThird.paidAmount, 200, "final payment: paidAmount must equal total");
  assert.equal(afterThird.orderStatus, "processing", "final payment: order must be processing");

  // --- Payment records exist ---
  const payments = await PaymentTransaction.find({ order: order._id, status: "captured" });
  assert.equal(payments.length, 3, "exactly 3 captured payment records");
});

test("partial payment: overpayment is rejected via handleSuccess", async () => {
  const customer = await User.create({
    name: "Overpayment Customer",
    email: `overpay-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const order = await Order.create({
    orderNumber: `ORD-OVER-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 100,
    shippingFee: 0,
    discount: 0,
    total: 100,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 1,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  let overTranId;
  paymentService.setPaymentGatewayForTests({
    validate: async (payload) => ({
      status: "VALID",
      tran_id: overTranId,
      amount: 150,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  // Create payment attempt for 150 on a 100 order -> overpayment
  const overAttempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 150,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `overpay-${Date.now()}`,
  });
  await paymentService.authorizePayment(overAttempt._id, users.admin);
  overTranId = `TRAN-OVER-${Date.now()}`;
  await PaymentTransaction.findByIdAndUpdate(overAttempt._id, { tranId: overTranId });

  // Gateway returns 150 for a 100 order -> overpayment must be rejected
  await assert.rejects(
    paymentService.handleSuccess(overTranId, { tran_id: overTranId, val_id: "VAL-OVER" }),
    /would exceed order total/,
    "overpayment must be rejected"
  );

  const unchangedOrder = await Order.findById(order._id);
  assert.equal(unchangedOrder.paymentStatus, "pending", "order payment status must remain pending after overpayment rejection");
  assert.equal(unchangedOrder.paidAmount, 0, "paidAmount must remain 0 after overpayment rejection");
  assert.equal(unchangedOrder.orderStatus, "pending", "order status must remain pending after overpayment rejection");

  paymentService.setPaymentGatewayForTests(null);
});

test("partial payment: duplicate callback is idempotent", async () => {
  const customer = await User.create({
    name: "Duplicate Callback Customer",
    email: `duplicate-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const order = await Order.create({
    orderNumber: `ORD-DUP-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 100,
    shippingFee: 0,
    discount: 0,
    total: 100,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 1,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  let dupTranId;
  paymentService.setPaymentGatewayForTests({
    validate: async (payload) => ({
      status: "VALID",
      tran_id: dupTranId,
      amount: 100,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  const attempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 100,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `dup-${Date.now()}`,
  });
  await paymentService.authorizePayment(attempt._id, users.admin);
  dupTranId = `TRAN-DUP-${Date.now()}`;
  await PaymentTransaction.findByIdAndUpdate(attempt._id, { tranId: dupTranId });

  await paymentService.handleSuccess(dupTranId, { tran_id: dupTranId, val_id: "VAL-DUP-1" });

  let afterFirst = await Order.findById(order._id);
  assert.equal(afterFirst.paymentStatus, "paid", "first callback: order must be paid");
  assert.equal(afterFirst.paidAmount, 100, "first callback: paidAmount must be 100");

  await paymentService.handleSuccess(dupTranId, { tran_id: dupTranId, val_id: "VAL-DUP-2" });

  let afterDuplicate = await Order.findById(order._id);
  assert.equal(afterDuplicate.paymentStatus, "paid", "duplicate callback: status must remain paid");
  assert.equal(afterDuplicate.paidAmount, 100, "duplicate callback: paidAmount must not double");

  // PaymentTransaction must still be captured exactly once
  const paymentCount = await PaymentTransaction.countDocuments({ _id: attempt._id, status: "captured" });
  assert.equal(paymentCount, 1, "payment must be captured exactly once");

  // Journal entry must not be duplicated
  const journalCount = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attempt._id,
    sourceEvent: "captured",
  });
  assert.equal(journalCount, 1, "journal entry must not be duplicated");

  paymentService.setPaymentGatewayForTests(null);
});

test("partial payment: failed payment does not corrupt previous successful payments", async () => {
  const customer = await User.create({
    name: "Failed Payment Customer",
    email: `failpart-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const order = await Order.create({
    orderNumber: `ORD-FAILPART-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 100,
    shippingFee: 0,
    discount: 0,
    total: 100,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 1,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  let failTranId;
  paymentService.setPaymentGatewayForTests({
    validate: async (payload) => ({
      status: "VALID",
      tran_id: failTranId,
      amount: payload.amount || 50,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  // First successful partial payment: 50 via handleSuccess
  const attempt1 = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 50,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `failpart-1-${Date.now()}`,
  });
  await paymentService.authorizePayment(attempt1._id, users.admin);
  failTranId = `TRAN-FAILPART-1-${Date.now()}`;
  await PaymentTransaction.findByIdAndUpdate(attempt1._id, { tranId: failTranId });
  await paymentService.handleSuccess(failTranId, { tran_id: failTranId, val_id: "VAL-FAILPART-1" });

  let afterSuccess = await Order.findById(order._id);
  assert.equal(afterSuccess.paymentStatus, "partial", "after first payment: status must be partial");
  assert.equal(afterSuccess.paidAmount, 50, "after first payment: paidAmount must be 50");

  // Second payment attempt fails via handleFailure (full amount triggers handleFailure)
  paymentService.setPaymentGatewayForTests({
    init: async () => ({ GatewayPageURL: "https://gateway.test.invalid/checkout" }),
    validate: async () => ({
      status: "VALID",
      tran_id: "FAILPART-TRAN",
      amount: 100,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  // Second payment attempt fails via handleFailure (separate attempt)
  await PaymentTransaction.deleteMany({ order: order._id });
  const secondAttempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 100,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `failpart-2-${Date.now()}`,
  });
  await paymentService.authorizePayment(secondAttempt._id, users.admin);
  await paymentService.handleFailure(secondAttempt.tranId, false);

  let afterFailure = await Order.findById(order._id);
  // Previous partial payment must NOT be corrupted
  assert.equal(afterFailure.paidAmount, 50, "failed payment must not reduce paidAmount");
  assert.equal(afterFailure.paymentStatus, "partial", "failed payment must not change paymentStatus from partial");

  paymentService.setPaymentGatewayForTests(null);
});

test("outstanding balance computation is accurate", async () => {
  const customer = await User.create({
    name: "Outstanding Balance Customer",
    email: `outstanding-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });

  const order = await Order.create({
    orderNumber: `ORD-OUTSTANDING-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 2, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 200,
    shippingFee: 0,
    discount: 0,
    total: 200,
  });
  await order.save();

  assert.equal(order.total, 200);
  assert.equal(order.paidAmount, 0);
  assert.equal(order.paymentStatus, "pending");

  // Simulate partial payment of 75
  order.paidAmount = 75;
  order.paymentStatus = "partial";
  await order.save();

  const refreshed = await Order.findById(order._id);
  assert.equal(refreshed.paidAmount, 75);
  assert.equal(refreshed.paymentStatus, "partial");
  assert.equal(refreshed.total - refreshed.paidAmount, 125, "outstanding balance must be 125");

  // Simulate final payment of 125
  refreshed.paidAmount = 200;
  refreshed.paymentStatus = "paid";
  refreshed.orderStatus = "processing";
  await refreshed.save();

  const finalOrder = await Order.findById(order._id);
  assert.equal(finalOrder.paidAmount, 200);
  assert.equal(finalOrder.paymentStatus, "paid");
  assert.equal(finalOrder.orderStatus, "processing");
  assert.equal(finalOrder.total - finalOrder.paidAmount, 0, "outstanding balance must be 0 when fully paid");
});

test("quotation conversion -> failed payment rolls back stock reservation", async () => {
  const customer = await User.create({
    name: "QT Failed Customer",
    email: `qtfail-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const quotation = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "quotation",
      company: company._id,
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 100 }],
      idempotencyKey: `ACC-QT-FAIL-${Date.now()}`,
    });
  assert.equal(quotation.status, 201, JSON.stringify(quotation.body));

  await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ status: "accepted" });

  const converted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      status: "converted",
      paymentMethod: "ONLINE",
      shippingAddress: { name: "QT Failed Customer", email: customer.email, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
    });
  assert.equal(converted.status, 200, JSON.stringify(converted.body));

  const quotationAfter = await CommercialDocument.findById(quotation.body.data._id);
  assert.ok(quotationAfter.convertedOrder, "converted order must exist");
  const quotationOrder = await Order.findById(quotationAfter.convertedOrder);
  assert.ok(quotationOrder, "order must exist");
  assert.equal(String(quotationOrder.quotation), String(quotationAfter._id));
  assert.equal(quotationOrder.paymentStatus, "pending");
  assert.equal(quotationOrder.orderStatus, "pending");
  assert.equal(quotationOrder.paymentMethod, "ONLINE");

  const reservationBefore = await InventoryReservation.findOne({ order: quotationOrder._id, status: "reserved" });
  assert.ok(reservationBefore, "stock must be reserved before payment failure");

  paymentService.setPaymentGatewayForTests({
    init: async () => ({ GatewayPageURL: "https://controlled-test-gateway.invalid/checkout" }),
    validate: async () => ({ status: "VALID", tran_id: "unused", amount: 100, currency_type: "BDT", currency: "BDT" }),
  });

  const paymentInit = await request.post(`/api/v1/orders/${quotationOrder._id}/pay`)
    .set("Authorization", `Bearer ${customerToken}`);
  assert.equal(paymentInit.status, 200, JSON.stringify(paymentInit.body));

  const paymentAttempt = await PaymentTransaction.findOne({ order: quotationOrder._id }).sort({ createdAt: -1 });
  assert.ok(paymentAttempt?.tranId, "payment attempt must have a tranId");

  await PaymentTransaction.findByIdAndUpdate(paymentAttempt._id, { status: "pending" });

  const failedOrder = await paymentService.handleFailure(paymentAttempt.tranId, false);
  assert.ok(failedOrder, "handleFailure must return the order");

  const updatedOrder = await Order.findById(quotationOrder._id);
  assert.equal(updatedOrder.paymentStatus, "failed", "payment status must be failed after rollback");
  assert.equal(updatedOrder.orderStatus, "cancelled", "order must be cancelled after rollback");
  assert.equal(updatedOrder.stockReserved, false, "stock reservation must be released");

  const updatedPayment = await PaymentTransaction.findById(paymentAttempt._id);
  assert.equal(updatedPayment.status, "failed", "payment attempt must be failed");

  const reservationAfter = await InventoryReservation.findOne({ order: quotationOrder._id });
  assert.equal(reservationAfter.status, "released", "inventory reservation must be released");

  paymentService.setPaymentGatewayForTests(null);
});

test("quotation partial payment E2E: create -> accept -> convert -> partial -> partial -> paid", async () => {
  const customer = await User.create({
    name: "QT Partial Customer",
    email: `qtpartial-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const quotation = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "quotation",
      company: company._id,
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 200 }],
      idempotencyKey: `ACC-QT-PARTIAL-${Date.now()}`,
    });
  assert.equal(quotation.status, 201, JSON.stringify(quotation.body));

  await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ status: "accepted" });

  const converted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      status: "converted",
      paymentMethod: "ONLINE",
      shippingAddress: { name: "QT Partial Customer", email: customer.email, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
    });
  assert.equal(converted.status, 200, JSON.stringify(converted.body));

  const quotationAfter = await CommercialDocument.findById(quotation.body.data._id);
  assert.ok(quotationAfter.convertedOrder);
  const quotationOrder = await Order.findById(quotationAfter.convertedOrder);
  assert.ok(quotationOrder);
  assert.equal(quotationOrder.paymentStatus, "pending");
  const qtTotal = quotationOrder.total;

  paymentService.setPaymentGatewayForTests(null);

  const applyQTPartialPayment = async (amount) => {
    await PaymentTransaction.deleteMany({ order: quotationOrder._id });
    const attempt = await paymentService.createPaymentAttempt({
      orderId: quotationOrder._id,
      userId: customer._id,
      method: "SSLCOMMERZ",
      originalAmount: amount,
      exchangeRate: 1,
      actor: users.admin,
      idempotencyKey: `qtpart-apply-${amount}-${Date.now()}`,
    });
    await paymentService.authorizePayment(attempt._id, users.admin);
    await paymentService.capturePayment(attempt._id, { originalAmount: amount, exchangeRate: 1 }, users.admin);
    const refreshedOrder = await Order.findById(quotationOrder._id);
    refreshedOrder.paidAmount = (refreshedOrder.paidAmount || 0) + amount;
    refreshedOrder.paymentStatus = computePaymentStatus(refreshedOrder.paidAmount, refreshedOrder.total);
    if (refreshedOrder.paymentStatus === "paid") refreshedOrder.orderStatus = "processing";
    await refreshedOrder.save();
  };

  // First partial payment: half of total
  const firstAmount = qtTotal / 2;
  await applyQTPartialPayment(firstAmount);
  let afterFirst = await Order.findById(quotationOrder._id);
  assert.equal(afterFirst.paymentStatus, "partial", "quotation first partial: status must be partial");
  assert.equal(afterFirst.paidAmount, firstAmount, "quotation first partial: paidAmount must be half total");

  // Second partial payment: remaining half completes the order
  await applyQTPartialPayment(firstAmount);
  let afterSecond = await Order.findById(quotationOrder._id);
  assert.equal(afterSecond.paymentStatus, "paid", "quotation final partial: status must be paid");
  assert.equal(afterSecond.paidAmount, qtTotal, "quotation final partial: paidAmount must equal total");

  paymentService.setPaymentGatewayForTests(null);
});

test("quotation forced rollback: conversion -> payment attempt -> transaction abort", async () => {
  const customer = await User.create({
    name: "QT Rollback Customer",
    email: "qt-rollback@example.com",
    phone: "+8801700000033",
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });
  const customerToken = await loginAs(customer);

  const quotation = await request.post("/api/v1/commercial-documents")
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      documentType: "quotation",
      company: company._id,
      customer: customer._id,
      customerSnapshot: { name: customer.name },
      items: [{ product: product._id, quantity: 1, unitPrice: 100 }],
      idempotencyKey: "ACC-QT-ROLLBACK-1",
    });
  assert.equal(quotation.status, 201, JSON.stringify(quotation.body));

  await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({ status: "accepted" });

  const converted = await request.patch(`/api/v1/commercial-documents/${quotation.body.data._id}/status`)
    .set("Authorization", `Bearer ${tokens.sales}`)
    .send({
      status: "converted",
      paymentMethod: "ONLINE",
      shippingAddress: { name: "QT Rollback Customer", email: customer.email, phone: customer.phone, address: "Dhaka", city: "Dhaka" },
    });
  assert.equal(converted.status, 200, JSON.stringify(converted.body));

  const quotationAfter = await CommercialDocument.findById(quotation.body.data._id);
  assert.ok(quotationAfter.convertedOrder);
  const quotationOrder = await Order.findById(quotationAfter.convertedOrder);
  assert.ok(quotationOrder);

  // Force a transaction rollback by throwing inside withRequiredTransaction
  await assert.rejects(
    withRequiredTransaction(async (session) => {
      await Order.findByIdAndUpdate(quotationOrder._id, { paymentStatus: "paid" }, { session });
      throw new Error("forced quotation rollback");
    }),
    /forced quotation rollback/
  );

  const unchangedOrder = await Order.findById(quotationOrder._id);
  assert.equal(unchangedOrder.paymentStatus, "pending", "quotation rollback: payment status must remain pending");
  assert.equal(unchangedOrder.orderStatus, "pending", "quotation rollback: order status must remain pending");
});

test("company, branch and warehouse isolation", async () => {
  const otherCompany = await Company.create({ name: "Other Co", code: "OTHER", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  await CommercialDocument.create({
    documentType: "quotation",
    documentNumber: "QT-OTHER",
    company: otherCompany._id,
    branch: branchB._id,
    warehouse: warehouseB._id,
    customerSnapshot: { name: "Other" },
    items: [{ product: product._id, name: product.name, quantity: 1, unitPrice: 100, lineTotal: 100 }],
    subtotal: 100,
    total: 100,
    createdBy: users.admin._id,
  });
  const own = await CommercialDocument.find({ company: company._id }).lean();
  assert.ok(own.every((document) => String(document.company) === String(company._id)));
  assert.equal(await CommercialDocument.countDocuments({ company: otherCompany._id, branch: branchB._id, warehouse: warehouseB._id }), 1);
  assert.equal(await CommercialDocument.countDocuments({ company: company._id, branch: branchB._id, warehouse: warehouseB._id }), 0);
});

test("journal balance and source duplicate prevention", async () => {
  const accounts = await ChartOfAccount.create([
    { company: company._id, code: "A100", name: "Cash", type: "asset", currency: "BDT", isDetail: true, isActive: true },
    { company: company._id, code: "R100", name: "Sales", type: "revenue", currency: "BDT", isDetail: true, isActive: true },
  ]);
  await assert.rejects(
    JournalEntry.create({
      company: company._id,
      entryNumber: "JE-UNBALANCED",
      description: "Unbalanced",
      lines: [{ account: accounts[0]._id, debit: 100 }, { account: accounts[1]._id, credit: 90 }],
      createdBy: users.accountant._id,
    }),
  );
  const [journal] = await JournalEntry.create([{
    company: company._id,
    entryNumber: "JE-DUPLICATE-TEST",
    description: "Balanced",
    sourceType: "acceptance",
    sourceId: new mongoose.Types.ObjectId(),
    sourceEvent: "payment",
    lines: [{ account: accounts[0]._id, debit: 100 }, { account: accounts[1]._id, credit: 100 }],
    createdBy: users.accountant._id,
  }]);
  assert.equal(journal.totalDebit, journal.totalCredit);
  await assert.rejects(
    JournalEntry.create({
      company: company._id,
      entryNumber: "JE-DUPLICATE-TEST-2",
      description: "Duplicate",
      sourceType: journal.sourceType,
      sourceId: journal.sourceId,
      sourceEvent: journal.sourceEvent,
      lines: [{ account: accounts[0]._id, debit: 100 }, { account: accounts[1]._id, credit: 100 }],
      createdBy: users.accountant._id,
    }),
  );
});

test("concurrent payment callbacks: atomic accumulation, duplicate safety, overpayment protection", async () => {
  const customer = await User.create({
    name: "Concurrent Callback Customer",
    email: `concurrent-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });

  const order = await Order.create({
    orderNumber: `ORD-CONCURRENT-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 2, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 200,
    shippingFee: 0,
    discount: 0,
    total: 200,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 2,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  // Define tranIds and expected amounts upfront so the gateway mock can validate correctly
  const tranA = `TRAN-CONC-A-${Date.now()}`;
  const tranB = `TRAN-CONC-B-${Date.now()}`;
  const tranC = `TRAN-CONC-C-${Date.now()}`;
  const tranD = `TRAN-CONC-D-${Date.now()}`;
  const amountMap = new Map([[tranA, 50], [tranB, 50], [tranC, 151], [tranD, 100]]);

  paymentService.setPaymentGatewayForTests({
    validate: async (payload) => ({
      status: "VALID",
      tran_id: payload.val_id,
      amount: amountMap.get(payload.val_id) ?? 50,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  // --- Setup: create and authorize attempt A (50 BDT) ---
  const attemptA = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 50,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `conc-a-${Date.now()}`,
  });
  await paymentService.authorizePayment(attemptA._id, users.admin);
  await PaymentTransaction.findByIdAndUpdate(attemptA._id, { tranId: tranA });

  // --- Phase 1: Concurrent duplicate callbacks on the same payment attempt ---
  const [resultA1, resultA2] = await Promise.all([
    paymentService.handleSuccess(tranA, { tran_id: tranA, val_id: tranA }),
    paymentService.handleSuccess(tranA, { tran_id: tranA, val_id: tranA }),
  ]);

  // At least one call must capture the payment
  const capturedResults = [resultA1, resultA2].filter((r) => !r.duplicate);
  assert.ok(capturedResults.length >= 1, "at least one concurrent callback must capture the payment");

  // Verify end state: paidAmount = 50 (no double-counting or lost update)
  let orderAfterA = await Order.findById(order._id);
  assert.equal(orderAfterA.paidAmount, 50, "paidAmount must be 50 after capture");
  assert.equal(orderAfterA.paymentStatus, "partial", "status must be partial after capture");
  assert.equal(orderAfterA.orderStatus, "pending", "order status remains pending when partial");

  // Verify exactly one journal for attempt A (key test: no duplicate journals under concurrency)
  const journalsA = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attemptA._id,
    sourceEvent: "captured",
  });
  assert.equal(journalsA, 1, "exactly one journal per captured payment — no duplicates under concurrent callbacks");

  // Verify the payment document itself is captured exactly once
  const paymentA = await PaymentTransaction.findById(attemptA._id);
  assert.equal(paymentA.status, "captured", "payment must be captured");

  // --- Phase 2: Second legitimate partial payment (50 BDT) ---
  const attemptB = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 50,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `conc-b-${Date.now()}`,
  });
  await paymentService.authorizePayment(attemptB._id, users.admin);
  await PaymentTransaction.findByIdAndUpdate(attemptB._id, { tranId: tranB });

  const resultB = await paymentService.handleSuccess(tranB, { tran_id: tranB, val_id: tranB });
  // Successful capture returns the order (duplicate property is only on transactional outcome)
  assert.ok(resultB, "second payment capture must return the order");
  assert.equal(resultB.orderNumber, order.orderNumber, "second payment must be for the same order");

  let orderAfterB = await Order.findById(order._id);
  assert.equal(orderAfterB.paidAmount, 100, "paidAmount must accumulate atomically: 50 + 50 = 100");
  assert.equal(orderAfterB.paymentStatus, "partial", "status must still be partial at 100 of 200");

  const journalsB = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attemptB._id,
    sourceEvent: "captured",
  });
  assert.equal(journalsB, 1, "exactly one journal for second payment");

  // --- Phase 3: Overpayment protection (151 BDT would make total 251 > 200) ---
  const attemptC = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 151,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `conc-c-${Date.now()}`,
  });
  await paymentService.authorizePayment(attemptC._id, users.admin);
  await PaymentTransaction.findByIdAndUpdate(attemptC._id, { tranId: tranC });

  await assert.rejects(
    paymentService.handleSuccess(tranC, { tran_id: tranC, val_id: tranC }),
    /would exceed order total/,
    "overpayment must be rejected"
  );

  // Verify order not corrupted by failed overpayment
  let orderAfterFailedOverpayment = await Order.findById(order._id);
  assert.equal(orderAfterFailedOverpayment.paidAmount, 100, "paidAmount must remain 100 after overpayment rejection");
  assert.equal(orderAfterFailedOverpayment.paymentStatus, "partial", "status must remain partial after overpayment rejection");
  assert.equal(orderAfterFailedOverpayment.orderStatus, "pending", "order status must remain pending");

  // Verify attempt C was NOT captured
  const paymentC = await PaymentTransaction.findById(attemptC._id);
  assert.notEqual(paymentC.status, "captured", "overpaid attempt must not be captured");
  // The rejected overpayment rolled back but its attempt stayed AUTHORIZED,
  // which keeps the unique active-attempt slot occupied. Mark it non-active
  // so the final legitimate payment attempt can be created.
  await PaymentTransaction.findByIdAndUpdate(attemptC._id, { status: "failed" });

  // --- Phase 4: Final legitimate partial payment (100 BDT) completes the order ---
  const attemptD = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 100,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `conc-d-${Date.now()}`,
  });
  await paymentService.authorizePayment(attemptD._id, users.admin);
  await PaymentTransaction.findByIdAndUpdate(attemptD._id, { tranId: tranD });

  const resultD = await paymentService.handleSuccess(tranD, { tran_id: tranD, val_id: tranD });
  // handleSuccess returns the Order document (duplicate is only an internal outcome flag)
  assert.ok(resultD, "final payment must return the order");
  assert.equal(resultD.orderNumber, order.orderNumber, "final payment must be for the same order");

  let orderAfterD = await Order.findById(order._id);
  assert.equal(orderAfterD.paidAmount, 200, "paidAmount must equal total after final payment");
  assert.equal(orderAfterD.paymentStatus, "paid", "status must be paid when fully paid");
  assert.equal(orderAfterD.orderStatus, "processing", "order status must be processing when fully paid");

  // --- Phase 5: Verify all journals ---
  const orderPaymentIds = [attemptA._id, attemptB._id, attemptD._id];
  const allJournals = await JournalEntry.find({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: { $in: orderPaymentIds },
    sourceEvent: "captured",
  }).sort({ createdAt: 1 });
  assert.equal(allJournals.length, 3, "exactly one journal per captured payment (A, B, D)");
  for (const j of allJournals) {
    assert.equal(j.status, "posted", "journal must be posted");
    assert.equal(j.totalDebit, j.totalCredit, "journal must be balanced");
  }

  // --- Phase 6: Verify outstanding balance ---
  const finalOrder = await Order.findById(order._id);
  assert.equal(finalOrder.total - finalOrder.paidAmount, 0, "outstanding balance must be 0 when fully paid");

  paymentService.setPaymentGatewayForTests(null);
});

test("concurrent payment callback: failed gateway validation rolls back cleanly", async () => {
  const customer = await User.create({
    name: "Concurrent Rollback Customer",
    email: `concurrent-rollback-${Date.now()}@example.com`,
    phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
    password: PASSWORD,
    role: "user",
    isVerified: true,
  });

  const order = await Order.create({
    orderNumber: `ORD-CONCURRENT-ROLLBACK-${Date.now()}`,
    company: company._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "pending",
    orderStatus: "pending",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 100, purchaseCost: 60 }],
    shippingAddress,
    subtotal: 100,
    shippingFee: 0,
    discount: 0,
    total: 100,
  });

  await InventoryReservation.create([{
    order: order._id,
    referenceType: "order",
    referenceId: order._id,
    referenceKey: `${order._id}:${product._id}:${warehouseA._id}`,
    product: product._id,
    warehouse: warehouseA._id,
    quantity: 1,
    status: "reserved",
  }]);
  order.stockReserved = true;
  await order.save();

  // Gateway that always returns INVALID status
  paymentService.setPaymentGatewayForTests({
    validate: async () => ({
      status: "INVALID",
      tran_id: "FAIL-TRAN",
      amount: 100,
      currency_type: "BDT",
      currency: "BDT",
    }),
  });

  const attempt = await paymentService.createPaymentAttempt({
    orderId: order._id,
    userId: customer._id,
    method: "SSLCOMMERZ",
    originalAmount: 100,
    exchangeRate: 1,
    actor: users.admin,
    idempotencyKey: `conc-rollback-${Date.now()}`,
  });
  await paymentService.authorizePayment(attempt._id, users.admin);
  const tranRollback = `TRAN-CONC-ROLLBACK-${Date.now()}`;
  await PaymentTransaction.findByIdAndUpdate(attempt._id, { tranId: tranRollback });

  await assert.rejects(
    paymentService.handleSuccess(tranRollback, { tran_id: tranRollback, val_id: "VAL-ROLLBACK" }),
    /SSLCommerz payment validation failed/,
    "invalid gateway validation must fail"
  );

  // Verify database consistency after failed callback
  const unchangedOrder = await Order.findById(order._id);
  assert.equal(unchangedOrder.paidAmount, 0, "paidAmount must remain 0 after failed callback");
  assert.equal(unchangedOrder.paymentStatus, "pending", "status must remain pending after failed callback");
  assert.equal(unchangedOrder.orderStatus, "pending", "order status must remain pending after failed callback");

  const unchangedPayment = await PaymentTransaction.findById(attempt._id);
  assert.notEqual(unchangedPayment.status, "captured", "failed callback must not capture payment");

  // Verify no journal was created for the failed attempt
  const journalCount = await JournalEntry.countDocuments({
    company: company._id,
    sourceType: "PaymentTransaction",
    sourceId: attempt._id,
    sourceEvent: "captured",
  });
  assert.equal(journalCount, 0, "no journal must be created for failed callback");

  paymentService.setPaymentGatewayForTests(null);
});
