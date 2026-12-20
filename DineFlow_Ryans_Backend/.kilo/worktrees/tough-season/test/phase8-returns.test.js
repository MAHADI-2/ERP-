import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { createServer } from "node:http";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";

test.after(async () => {
  if (isRedisAvailable && redis) {
    await redis.quit();
  }
  if (queue) {
    await queue.close();
  }
});
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import ProductVariant from "../src/model/ProductVariant.js";
import Inventory from "../src/model/Inventory.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Order from "../src/model/Order.js";
import Return from "../src/model/Return.js";
import Refund from "../src/model/Refund.js";
import FinancialTransaction from "../src/model/FinancialTransaction.js";
import JournalEntry from "../src/model/JournalEntry.js";
import AuditLog from "../src/model/AuditLog.js";
import SupportTicket from "../src/model/SupportTicket.js";
import SystemSetting from "../src/model/SystemSetting.js";
import * as returnService from "../src/ReturnService&controller/returnService.js";
import * as refundService from "../src/RefundService&controller/refundService.js";
import * as supportService from "../src/SupportTicketService&controller/supportTicketService.js";
import { ensureDefaultSettings, getSettingValue } from "../src/utils/systemSettings.js";

let mongod;
let server;
let company;
let branchA;
let division;
let district;
let warehouse;
let brand;
let category;
let product;
let customer;
let supportAgent;
let branchManager;
let accountant;
let businessOwner;
let warehouseManager;
let admin;

const PASSWORD = "StrongPass123!";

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

const shippingAddress = {
  name: "Customer One",
  email: "customer@example.com",
  phone: "+8801700000000",
  address: "House 1, Road 1",
  division: "Dhaka",
  district: "Dhaka",
  city: "Dhaka",
  area: "Gulshan",
  addressType: "Home",
};

const upsertSetting = async (key, value) =>
  SystemSetting.findOneAndUpdate(
    { company: company._id, key },
    { value, type: "number", category: "sla", description: key, isActive: true },
    { upsert: true },
  );

test.before(async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));

  company = await Company.create({ name: "Test Co", code: "TC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(), address: { city: "Dhaka", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() }, isActive: true });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  warehouse = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A", division: division._id, district: district._id, address: "Dhaka address", isActive: true });
  product = await Product.create({ name: "Test Product", slug: `test-product-${Date.now()}`, sku: `SKU-${Date.now()}`, brand: brand._id, category: category._id, company: company._id, price: 1000, purchaseCost: 600, stock: 100, isActive: true, warrantyMonths: 12 });
  customer = await createUser({ role: "user", company: company._id, branch: branchA._id, name: "Customer One" });
  supportAgent = await createUser({ role: "customer-support-agent", company: company._id, branch: branchA._id, name: "Support Agent" });
  branchManager = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "Branch Manager" });
  accountant = await createUser({ role: "accountant", company: company._id, branch: branchA._id, name: "Accountant" });
  businessOwner = await createUser({ role: "business-owner", company: company._id, branch: branchA._id, name: "Business Owner" });
  warehouseManager = await createUser({ role: "warehouse-manager", company: company._id, branch: branchA._id, name: "Warehouse Manager" });
  admin = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Super Admin" });

  await ensureDefaultSettings(company._id);
});

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const makeOrder = async (overrides = {}) => Order.create({
  orderNumber: `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  company: company._id,
  branch: branchA._id,
  user: customer._id,
  warehouse: warehouse._id,
  paymentMethod: "COD",
  paymentStatus: "paid",
  orderStatus: "delivered",
  currency: "BDT",
  exchangeRate: 1,
  deliveredAt: new Date(),
  items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 2, price: 1000, purchaseCost: 600 }],
  shippingAddress,
  subtotal: 2000,
  shippingFee: 60,
  discount: 0,
  total: 2060,
  ...overrides,
});

const refundItems = (unitPrice, qty) => [{ product: product._id, qty, unitPrice, refundAmount: unitPrice * qty }];

test("P8-T1: refund without approval is blocked (cannot complete a requested refund)", async () => {
  const order = await makeOrder({ total: 5000, subtotal: 5000, shippingFee: 0, discount: 0 });
  const refund = await refundService.createRefundRequest({
    orderId: order._id,
    amount: 5000,
    reason: "Customer cancelled",
    customer,
    items: refundItems(5000, 1),
    method: "original_payment",
    actor: supportAgent,
  });
  assert.strictEqual(refund.status, "requested");

  // Completing without approval must be blocked.
  await assert.rejects(
    refundService.completeRefund(refund._id, accountant, {}, supportAgent),
    /must be processing before completion/,
  );
  const still = await Refund.findById(refund._id);
  assert.strictEqual(still.status, "requested", "refund must remain requested until approved");
});

test("P8-T2: config threshold respected (change L1_MAX -> branch-manager approval behavior changes)", async () => {
  // Tier 1: BRANCH_MANAGER approves up to L1_MAX.
  await upsertSetting("approval.refund.L1_MAX", 5000);
  await upsertSetting("approval.refund.L2_MAX", 100000);
  const order1 = await makeOrder({ total: 5000, subtotal: 5000, shippingFee: 0, discount: 0 });
  const refund1 = await refundService.createRefundRequest({
    orderId: order1._id,
    amount: 3000,
    reason: "Tier 1",
    customer,
    items: refundItems(3000, 1),
    method: "original_payment",
    actor: supportAgent,
  });
  const approved1 = await refundService.approveRefund(refund1._id, branchManager, {}, supportAgent);
  assert.strictEqual(approved1.status, "approved", "BM approves amount <= L1_MAX");

  // Tier 2: lower L1_MAX -> BM can no longer approve; ACCOUNTANT approves L1_MAX–L2_MAX.
  await upsertSetting("approval.refund.L1_MAX", 1000);
  const refund2 = await refundService.createRefundRequest({
    orderId: order1._id,
    amount: 4000,
    reason: "Tier 2",
    customer,
    items: refundItems(4000, 1),
    method: "original_payment",
    actor: supportAgent,
  });
  await assert.rejects(
    refundService.approveRefund(refund2._id, branchManager, {}, supportAgent),
    /not authorized to approve/,
  );
  const acctApproved = await refundService.approveRefund(refund2._id, accountant, {}, supportAgent);
  assert.strictEqual(acctApproved.status, "approved", "ACCT approves L1_MAX–L2_MAX after config change");

  // Tier 3: lower L2_MAX -> ACCOUNTANT can no longer approve; BUSINESS_OWNER approves above L2_MAX.
  await upsertSetting("approval.refund.L2_MAX", 1000);
  const refund3 = await refundService.createRefundRequest({
    orderId: order1._id,
    amount: 5000,
    reason: "Tier 3",
    customer,
    items: refundItems(5000, 1),
    method: "original_payment",
    actor: supportAgent,
  });
  await assert.rejects(
    refundService.approveRefund(refund3._id, accountant, {}, supportAgent),
    /not authorized to approve/,
  );
  const ownerApproved = await refundService.approveRefund(refund3._id, businessOwner, {}, supportAgent);
  assert.strictEqual(ownerApproved.status, "approved", "OWNER approves above L2_MAX");
});

test("P8-T3: return without inspection cannot trigger a refund", async () => {
  const order = await makeOrder();
  const ret = await requestReturnHelper(order);

  // Return is 'requested' -> processResolution must reject (not quality-inspected).
  await assert.rejects(
    returnService.processResolution(ret._id, { resolution: "refund", refundAmount: 1000, note: "refund" }, admin),
    /must be in 'quality-inspection' status/,
  );

  // Even after approval (still not inspected), refund cannot be triggered.
  await returnService.updateReturnStatus(ret._id, { status: "under-review", note: "under review" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "approved", note: "approved" }, admin);
  await assert.rejects(
    returnService.processResolution(ret._id, { resolution: "refund", refundAmount: 1000, note: "refund" }, admin),
    /must be in 'quality-inspection' status/,
  );

  // After quality inspection, refund CAN be triggered.
  await returnService.updateReturnStatus(ret._id, { status: "pickup-scheduled", note: "scheduled" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "received", note: "received" }, admin);
  await returnService.processQualityInspection(ret._id, {
    inspectedBy: admin,
    items: [{ itemId: ret.items[0]._id, sellableQuantity: 1, damagedQuantity: 0, rejectedQuantity: 0, notes: "OK" }],
    notes: "inspected",
  }, admin);
  const resolved = await returnService.processResolution(ret._id, {
    resolution: "refund",
    refundAmount: 1000,
    note: "refund after inspection",
    items: ret.items.map((i) => ({
      product: i.product,
      productVariant: i.productVariant,
      name: i.name,
      qty: i.quantity,
      unitPrice: i.unitPrice,
      refundAmount: i.unitPrice * i.quantity,
    })),
  }, admin);
  assert.strictEqual(resolved.status, "resolved");
  assert.strictEqual(resolved.resolution, "refund");
  assert.ok(resolved.refund, "return links to the refund request");
  assert.equal(resolved.refundStatus, "requested");

  await refundService.approveRefund(resolved.refund, admin, {}, admin);
  await refundService.startRefundProcessing(resolved.refund, admin, {}, admin);
  const completedRefund = await refundService.completeRefund(
    resolved.refund,
    admin,
    { notes: "Cash refund completed" },
    admin,
  );
  assert.equal(completedRefund.status, "completed");
  const linkedReturn = await Return.findById(ret._id);
  assert.equal(linkedReturn.refundStatus, "completed");
  const transaction = await FinancialTransaction.findById(linkedReturn.refundTransactionId);
  assert.ok(transaction, "completed refund links to its financial transaction");
  assert.equal(String(transaction.sourceId), String(completedRefund._id));
  assert.equal(transaction.type, "refund");
  const reversalJournal = await JournalEntry.findOne({
    sourceType: "Refund",
    sourceId: completedRefund._id,
    sourceEvent: "completed-reversal",
  });
  assert.ok(reversalJournal, "completed refund creates an accounting reversal");
  assert.equal(reversalJournal.status, "posted");
  assert.equal(reversalJournal.totalDebit, reversalJournal.totalCredit);
});

const requestReturnHelper = async (order, itemsOverride) => {
  const items = itemsOverride || [{ product: product._id, qty: 1 }];
  return returnService.requestReturn(customer, {
    orderId: order._id,
    idempotencyKey: `ret-${Date.now()}`,
    reason: "Defective item",
    description: "Product arrived damaged",
    images: [],
    items,
  });
};

test("P8-T13: return inspection restocks the selected product variant", async () => {
  const variant = await ProductVariant.create({
    product: product._id,
    name: "Blue",
    sku: `RET-VAR-${Date.now()}`,
    price: 1000,
    purchaseCost: 500,
    stock: 5,
    isActive: true,
  });
  const order = await makeOrder({
    items: [{
      product: product._id,
      productVariant: variant._id,
      name: "Test Product - Blue",
      sku: variant.sku,
      qty: 1,
      price: 1000,
      purchaseCost: 500,
    }],
    subtotal: 1000,
    total: 1060,
  });
  const ret = await requestReturnHelper(order, [{
    product: product._id,
    productVariant: variant._id,
    qty: 1,
  }]);

  await returnService.updateReturnStatus(ret._id, { status: "under-review" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "approved" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "pickup-scheduled" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "received" }, admin);
  await returnService.processQualityInspection(ret._id, {
    inspectedBy: admin,
    items: [{ itemId: ret.items[0]._id, sellableQuantity: 1, damagedQuantity: 0, rejectedQuantity: 0 }],
    notes: "Sellable variant",
  }, admin);

  const restockedVariant = await ProductVariant.findById(variant._id);
  const inventory = await Inventory.findOne({
    product: product._id,
    productVariant: variant._id,
    warehouse: warehouse._id,
  });
  assert.equal(restockedVariant.stock, 6);
  assert.equal(inventory.physicalStock, 1);
  const persistedReturn = await Return.findById(ret._id);
  assert.equal(String(persistedReturn.items[0].productVariant), String(variant._id));
});

test("P8-T4: exchange creates a linked order correctly", async () => {
  const order = await makeOrder();
  const ret = await requestReturnHelper(order, [{ product: product._id, qty: 1 }]);

  // Approve, receive, inspect with sellable quantity (admin bypasses warehouse access).
  await returnService.updateReturnStatus(ret._id, { status: "under-review", note: "under review" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "approved", note: "approved" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "pickup-scheduled", note: "scheduled" }, admin);
  await returnService.updateReturnStatus(ret._id, { status: "received", note: "received" }, admin);
  await returnService.processQualityInspection(ret._id, {
    inspectedBy: admin,
    items: [{ itemId: ret.items[0]._id, sellableQuantity: 1, damagedQuantity: 0, rejectedQuantity: 0, notes: "OK" }],
    notes: "inspected",
  }, admin);

  const resolved = await returnService.processResolution(ret._id, { resolution: "exchange", note: "exchange for same item" }, admin);
  assert.strictEqual(resolved.status, "resolved");
  assert.strictEqual(resolved.resolution, "exchange");
  assert.ok(resolved.replacementOrder, "replacement order linked to return");

  const replacement = await Order.findById(resolved.replacementOrder);
  assert.ok(replacement, "replacement order exists");
  assert.strictEqual(replacement.isReplacement, true);
  assert.strictEqual(String(replacement.replacementOf), String(ret._id));
  assert.strictEqual(replacement.user.toString(), order.user.toString());
  assert.strictEqual(replacement.items.length, 1);
  assert.strictEqual(replacement.items[0].qty, 1);

  // Return links back to replacement.
  const updatedReturn = await Return.findById(ret._id);
  assert.strictEqual(String(updatedReturn.replacementOrder), String(replacement._id));
});

test("P8-T5: multi-currency refund uses the ORIGINAL exchange rate snapshot", async () => {
  const rate = 0.0085; // order currency USD snapshot
  const order = await makeOrder({
    paymentMethod: "SSLCOMMERZ",
    currency: "USD",
    exchangeRate: rate,
    total: 1000000,
    subtotal: 1000000,
    shippingFee: 0,
    discount: 0,
    items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 1000, price: 1000, purchaseCost: 600 }],
  });

  const refund = await refundService.createRefundRequest({
    orderId: order._id,
    amount: 500000,
    reason: "Multi-currency refund",
    customer,
    items: refundItems(1000, 500),
    method: "cash",
    actor: supportAgent,
  });
  assert.strictEqual(refund.currency, "USD");
  assert.strictEqual(refund.exchangeRate, rate, "refund captures ORIGINAL exchange rate from order snapshot");

  // Mutate the order's exchange rate to a different "today's" rate.
  await Order.updateOne({ _id: order._id }, { $set: { exchangeRate: 0.02 } });
  const mutatedOrder = await Order.findById(order._id);
  assert.strictEqual(mutatedOrder.exchangeRate, 0.02, "order rate changed");

  // The refund record must still hold the ORIGINAL rate (immutable snapshot).
  const persistedRefund = await Refund.findById(refund._id);
  assert.strictEqual(persistedRefund.exchangeRate, rate, "refund exchange rate is immutable - not overwritten by order rate change");

  // Approve (business owner, since amount > L2_MAX after we lower it) then complete.
  await upsertSetting("approval.refund.L2_MAX", 1000);
  await refundService.approveRefund(refund._id, businessOwner, {}, supportAgent);
  await refundService.startRefundProcessing(refund._id, accountant, {}, supportAgent);
  const completed = await refundService.completeRefund(refund._id, accountant, { notes: "Manual refund evidence" }, supportAgent);
  assert.strictEqual(completed.status, "completed");

  const tx = await FinancialTransaction.findOne({ sourceId: refund._id, type: "refund" });
  assert.ok(tx, "refund ledger entry created");
  assert.strictEqual(tx.exchangeRate, rate, "ledger uses ORIGINAL exchange rate snapshot, not today's rate");
});

test("P8-T6: audit log captures 'approved' AND 'completed' as separate entries", async () => {
  await upsertSetting("approval.refund.L1_MAX", 100000);
  const order = await makeOrder({ total: 3000, subtotal: 3000, shippingFee: 0, discount: 0 });
  const refund = await refundService.createRefundRequest({
    orderId: order._id,
    amount: 3000,
    reason: "Audit test",
    customer,
    items: refundItems(3000, 1),
    method: "cash",
    actor: supportAgent,
  });

  await refundService.approveRefund(refund._id, branchManager, { note: "L1 approved" }, supportAgent);
  await refundService.startRefundProcessing(refund._id, accountant, {}, supportAgent);
  await refundService.completeRefund(refund._id, accountant, { notes: "Manual refund evidence" }, supportAgent);

  const approveAudit = await AuditLog.findOne({ action: "refund.approve", entityId: refund._id });
  const completeAudit = await AuditLog.findOne({ action: "refund.complete", entityId: refund._id });
  assert.ok(approveAudit, "refund.approve audit entry exists");
  assert.ok(completeAudit, "refund.complete audit entry exists");
  assert.notStrictEqual(String(approveAudit._id), String(completeAudit._id), "approved and completed are SEPARATE audit entries");
  assert.strictEqual(approveAudit.changes.status, "approved");
  assert.strictEqual(completeAudit.changes.status, "completed");
});

test("P8-T7: support ticket SLA tracking (response + resolution from SystemSettings)", async () => {
  await upsertSetting("sla.responseMinutes", 60);
  await upsertSetting("sla.resolutionMinutes", 120);

  const ticket = await supportService.createSupportTicket({
    customer: customer._id,
    subject: "SLA test",
    description: "Testing SLA tracking",
    category: "refund",
    priority: "high",
  }, supportAgent, { userPermissions: new Set(["ticket.manage"]) });
  assert.strictEqual(ticket.slaResponseMinutes, 60);
  assert.strictEqual(ticket.slaResolutionMinutes, 120);
  assert.strictEqual(ticket.slaBreached, false);

  // Assign -> first response recorded.
  const assigned = await supportService.assignSupportTicket(ticket._id, accountant._id, supportAgent);
  assert.ok(assigned.firstResponseAt, "first response time recorded on assignment");
  assert.strictEqual(assigned.slaResponseMinutes, 60);

  // Resolve -> resolution time recorded + SLA breach check.
  const resolved = await supportService.updateSupportTicket(ticket._id, { status: "resolved" }, accountant);
  assert.ok(resolved.resolutionDate, "resolution date recorded");
  assert.strictEqual(resolved.status, "resolved");
});

test("P8-T8: internal notes vs customer-visible notes", async () => {
  const ticket = await supportService.createSupportTicket({
    customer: customer._id,
    subject: "Notes test",
    description: "Testing note separation",
  }, supportAgent, { userPermissions: new Set(["ticket.manage"]) });

  const internal = await supportService.addInternalNote(ticket._id, { note: "Internal: do not share with customer" }, supportAgent);
  assert.ok(internal.internalNotes.find((n) => n.note.includes("Internal: do not share")));
  assert.ok(!internal.customerNotes.find((n) => n.note.includes("Internal: do not share")), "internal note must not leak to customer notes");

  const customerNote = await supportService.addCustomerNote(
    ticket._id,
    { note: "Customer-visible update" },
    supportAgent,
    { userPermissions: new Set(["ticket.view", "ticket.manage"]) },
  );
  assert.ok(customerNote.customerNotes.find((n) => n.note === "Customer-visible update" && n.isVisibleToCustomer === true));
  assert.ok(!customerNote.internalNotes.find((n) => n.note === "Customer-visible update"), "customer note must not be internal");
});
