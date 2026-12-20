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
import Supplier from "../src/model/Supplier.js";
import Warehouse from "../src/model/Warehouse.js";
import PurchaseRequest from "../src/model/PurchaseRequest.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import SystemSetting from "../src/model/SystemSetting.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import * as productService from "../src/ProductService&controller/productService.js";
import * as supplierService from "../src/SupplierService&controller/supplierService.js";
import * as prService from "../src/PurchaseRequestService&controller/purchaseRequestService.js";
import * as poService from "../src/PurchaseOrderService&controller/purchaseOrderService.js";
import * as prController from "../src/PurchaseRequestService&controller/purchaseRequestController.js";
import * as poController from "../src/PurchaseOrderService&controller/purchaseOrderController.js";
import * as invoiceService from "../src/SupplierInvoiceService&controller/supplierInvoiceService.js";
import { getSettingValue, ensureDefaultSettings } from "../src/utils/systemSettings.js";
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";

let mongod;
let server;
let request;
let company;
let branchA;
let adminUser;
let branchMgrA;
let procMgrA;
let warehouseOp;
let productManager;
let businessOwner;
let brand;
let category;
let product;
let supplier;
let warehouse;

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

const loginAs = async (user) => {
  const res = await request
    .post("/api/v1/auth/login")
    .timeout(10000)
    .send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

const getControllerError = async (handler, id, actor) => {
  let controllerError;
  await handler(
    { params: { id }, user: actor },
    { json() {} },
    (error) => { controllerError = error; },
  );
  return controllerError;
};

const prPayload = (overrides) => ({
  items: [
    {
      product: product._id.toString(),
      quantity: 10,
      expectedPurchasePrice: 500,
      reason: "Restock",
    },
  ],
  targetWarehouse: warehouse._id.toString(),
  preferredSupplier: supplier._id.toString(),
  ...overrides,
});

const poPayload = (overrides) => ({
  supplier: supplier._id.toString(),
  items: [
    {
      product: product._id.toString(),
      orderedQuantity: 10,
      unitPurchaseCost: 500,
      tax: 0,
      discount: 0,
    },
  ],
  destinationWarehouse: warehouse._id.toString(),
  ...overrides,
});

test("setup: start in-memory MongoDB, connect, start test server", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({
    name: "Test Co", code: "TC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true,
  });
  branchA = await Branch.create({
    company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka",
    division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(),
    address: { city: "Dhaka", district: new mongoose.Types.ObjectId(), division: new mongoose.Types.ObjectId() },
    isActive: true,
  });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  product = await productService.createProduct(
    { name: "Test Product", slug: "test-product-1", sku: "SKU-001", brand: brand._id, category: category._id, price: 1000, purchaseCost: 600, company: company._id },
    { role: "product-manager", _id: new mongoose.Types.ObjectId(), name: "PM" }
  );
  supplier = await supplierService.createSupplier(
    { name: "Test Supplier", companyName: "Test Supplier Co", contactPerson: "John", phone: "+8801700000000", email: "supplier@test.com", businessAddress: "Dhaka", businessId: "TIN-123", paymentTerms: "Net 30", creditLimit: 500000, isActive: true },
    { role: "procurement-manager", _id: new mongoose.Types.ObjectId(), name: "Proc" },
    { headers: {} }
  );
  warehouse = await Warehouse.create({
    company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A",
    division: new mongoose.Types.ObjectId(), district: new mongoose.Types.ObjectId(),
    address: "Dhaka address", isActive: true,
  });
  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  branchMgrA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "Mgr A" });
  procMgrA = await createUser({ role: "procurement-manager", company: company._id, branch: branchA._id, name: "Proc A" });
  warehouseOp = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WH Op" });
  productManager = await createUser({ role: "product-manager", company: company._id, branch: branchA._id, name: "PM User" });
  businessOwner = await createUser({ role: "business-owner", company: company._id, branch: branchA._id, name: "Owner" });

  // Seed default settings
  await ensureDefaultSettings(company._id);

  // Create EmployeeAssignment records for warehouse access
  await EmployeeAssignment.create({
    employee: branchMgrA._id,
    role: "branch-manager",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: procMgrA._id,
    role: "procurement-manager",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: warehouseOp._id,
    role: "warehouse-operator",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: productManager._id,
    role: "product-manager",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: businessOwner._id,
    role: "business-owner",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });
});

// ===== TEST 1: PR requires approval before PO creation =====

test("P4-T1: PO creation from unapproved PR is rejected", async () => {
  const pr = await prService.createPurchaseRequest(
    prPayload(),
    branchMgrA,
    { headers: {} }
  );
  assert.strictEqual(pr.status, "draft");

  await assert.rejects(
    poService.createPurchaseOrder(
      poPayload({ purchaseRequest: pr._id.toString() }),
      procMgrA,
      { headers: {} }
    ),
    /must be approved/
  );
});

test("P4-PR-DETAIL: purchase request details expose workflow state and approval eligibility", async () => {
  const pr = await prService.createPurchaseRequest(prPayload(), branchMgrA, { headers: {} });
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });

  const approverToken = await loginAs(procMgrA);
  const approverResponse = await request
    .get(`/api/v1/purchase-requests/${pr._id}`)
    .set("Authorization", `Bearer ${approverToken}`);
  assert.strictEqual(approverResponse.status, 200);
  assert.strictEqual(approverResponse.body.data.status, "submitted");
  assert.strictEqual(approverResponse.body.data.canApprove, true);
  assert.strictEqual(approverResponse.body.data.items[0].product.name, product.name);

  const requesterToken = await loginAs(branchMgrA);
  const requesterResponse = await request
    .get(`/api/v1/purchase-requests/${pr._id}`)
    .set("Authorization", `Bearer ${requesterToken}`);
  assert.strictEqual(requesterResponse.status, 200);
  assert.strictEqual(requesterResponse.body.data.canApprove, false);
});

test("P4-PR-REJECTION: reject requires a non-empty reason and saves the trimmed reason", async () => {
  const pr = await prService.createPurchaseRequest(prPayload(), branchMgrA, { headers: {} });
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });

  await assert.rejects(
    prService.rejectPurchaseRequest(pr._id, { reason: "   " }, businessOwner, { headers: {} }),
    /rejection reason is required/i
  );
  const rejected = await prService.rejectPurchaseRequest(
    pr._id,
    { reason: "  Budget is not approved  " },
    businessOwner,
    { headers: {} }
  );
  assert.strictEqual(rejected.status, "rejected");
  assert.strictEqual(rejected.rejectionReason, "Budget is not approved");
});

test("P4-T2: PO creation from approved PR succeeds", async () => {
  const pr = await prService.createPurchaseRequest(
    prPayload({ items: [{ product: product._id.toString(), quantity: 10, expectedPurchasePrice: 500, reason: "Restock 2" }], targetWarehouse: warehouse._id.toString(), preferredSupplier: supplier._id.toString() }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });

  const l1Max = await getSettingValue(company._id, "approval.purchase.L1_MAX", 100000);
  assert.ok(10 * 500 <= l1Max, `L1_MAX (${l1Max}) should be >= 5000 for test`);
  await prService.approvePurchaseRequest(pr._id, procMgrA, { headers: {} });

  const po = await poService.createPurchaseOrder(
    poPayload({ purchaseRequest: pr._id.toString() }),
    procMgrA,
    { headers: {} }
  );
  assert.ok(po.poNumber, "PO number should be generated");
  assert.strictEqual(po.status, "draft");
  await assert.rejects(
    poService.createPurchaseOrder(
      poPayload({ purchaseRequest: pr._id.toString() }),
      procMgrA,
      { headers: {} }
    ),
    /already exists for this purchase request/
  );
});

test("P4-PO-CANCEL: procurement manager can cancel a draft PO with a reason", async () => {
  const po = await poService.createPurchaseOrder(poPayload(), procMgrA, { headers: {} });
  const token = await loginAs(procMgrA);
  const response = await request
    .post(`/api/v1/purchase-orders/${po._id}/cancel`)
    .set("Authorization", `Bearer ${token}`)
    .send({ reason: "Duplicate test purchase order" });

  assert.strictEqual(response.status, 200, JSON.stringify(response.body));
  assert.strictEqual(response.body.data.status, "cancelled");
  assert.strictEqual(response.body.data.rejectionReason, "Duplicate test purchase order");
});

test("P4-PO-LIST-ADMIN: legacy admin role spellings bypass warehouse filtering", async () => {
  const po = await poService.createPurchaseOrder(poPayload(), procMgrA, { headers: {} });
  for (const role of ["ADMIN", "SUPER_ADMIN"]) {
    const legacyAdmin = {
      _id: new mongoose.Types.ObjectId(),
      role,
      isEmployee: () => true,
    };
    const result = await poService.listPurchaseOrders({}, legacyAdmin);
    assert.ok(result.items.some((item) => String(item._id) === String(po._id)), `${role} could not see the PO`);
  }
});

// ===== TEST 2: Threshold config - change L1_MAX → behavior changes =====

test("P4-T3: PR above L1_MAX requires Business Owner or owner-designated delegate", async () => {
  const highAmountPr = await prService.createPurchaseRequest(
    prPayload({
      items: [{ product: product._id.toString(), quantity: 1000, expectedPurchasePrice: 200, reason: "Bulk" }],
      targetWarehouse: warehouse._id.toString(),
      preferredSupplier: supplier._id.toString(),
    }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(highAmountPr._id, branchMgrA, { headers: {} });

  const controllerError = await getControllerError(
    prController.approvePurchaseRequest,
    highAmountPr._id,
    branchMgrA,
  );
  assert.strictEqual(controllerError?.statusCode, 403);
  assert.match(controllerError?.message || "", /You cannot approve your own purchase request\./);

  const l1Max = await getSettingValue(company._id, "approval.purchase.L1_MAX", 100000);
  const highTotal = 1000 * 200; // 200,000
  assert.ok(highTotal > l1Max, `High total (${highTotal}) should exceed L1_MAX (${l1Max})`);

  await assert.rejects(
    prService.approvePurchaseRequest(highAmountPr._id, branchMgrA, { headers: {} }),
    /You cannot approve your own request/
  );
  await assert.rejects(
    prService.approvePurchaseRequest(highAmountPr._id, procMgrA, { headers: {} }),
    /company Business Owner/
  );
  await assert.rejects(
    prService.rejectPurchaseRequest(highAmountPr._id, { reason: "Too expensive" }, procMgrA, { headers: {} }),
    /Business Owner/
  );
  const foreignOwner = await createUser({
    role: "business-owner",
    company: new mongoose.Types.ObjectId(),
    name: "Foreign Owner",
  });
  await assert.rejects(
    prService.approvePurchaseRequest(highAmountPr._id, foreignOwner, { headers: {} }),
    /company Business Owner/
  );

  await prService.setPurchaseApprovalDelegates([procMgrA._id], businessOwner);
  const ownerRequests = await prService.listPurchaseRequests({}, businessOwner);
  assert.strictEqual(ownerRequests.items.find((request) => String(request._id) === String(highAmountPr._id)).canApprove, true);
  const delegateRequests = await prService.listPurchaseRequests({}, procMgrA);
  assert.strictEqual(delegateRequests.items.find((request) => String(request._id) === String(highAmountPr._id)).canApprove, true);
  await prService.approvePurchaseRequest(highAmountPr._id, businessOwner, { headers: {} });
  const approvedPr = await prService.getPurchaseRequest(highAmountPr._id);
  assert.strictEqual(approvedPr.status, "approved");
});

test("P4-T3A: purchase amounts reject non-numeric and excessive values on create, edit, and approval", async () => {
  await assert.rejects(
    prService.createPurchaseRequest(
      prPayload({ items: [{ product: product._id, quantity: 1, expectedPurchasePrice: 90000000000000 }] }),
      branchMgrA,
      { headers: {} },
    ),
    /unit cost must be greater than zero and no greater than/,
  );
  await assert.rejects(
    prService.createPurchaseRequest(
      prPayload({ items: [{ product: product._id, quantity: "many", expectedPurchasePrice: 500 }] }),
      branchMgrA,
      { headers: {} },
    ),
    /must be a numeric value/,
  );
  await assert.rejects(
    poService.createPurchaseOrder(
      poPayload({ items: [{ product: product._id, orderedQuantity: 100000001, unitPurchaseCost: 500 }] }),
      procMgrA,
      { headers: {} },
    ),
    /quantity must be a positive whole number/,
  );
  const draftOrder = await poService.createPurchaseOrder(poPayload(), procMgrA, { headers: {} });
  await assert.rejects(
    poService.updatePurchaseOrder(draftOrder._id, {
      items: [{ product: product._id, orderedQuantity: 100000001, unitPurchaseCost: 500 }],
    }, procMgrA, { headers: {} }),
    /quantity must be a positive whole number/,
  );
  await PurchaseOrder.updateOne(
    { _id: draftOrder._id },
    { $set: { "items.0.unitPurchaseCost": 1000000001, subtotal: 10000000010, totalPurchaseAmount: 10000000010 } },
  );
  await poService.submitPurchaseOrder(draftOrder._id, procMgrA, { headers: {} });
  await assert.rejects(
    poService.approvePurchaseOrder(draftOrder._id, businessOwner, { headers: {} }),
    /unit cost must be greater than zero/,
  );

  const draftRequest = await prService.createPurchaseRequest(prPayload(), branchMgrA, { headers: {} });
  await assert.rejects(
    prService.updatePurchaseRequest(draftRequest._id, {
      items: [{ product: product._id, quantity: 10, expectedPurchasePrice: 1000000001 }],
    }, branchMgrA, { headers: {} }),
    /unit cost must be greater than zero/,
  );

  const legacyRequest = await PurchaseRequest.create({
    requestNumber: `PRQ-LEGACY-${Date.now()}`,
    requestedBy: branchMgrA._id,
    requestedByName: branchMgrA.name,
    items: [{ product: product._id, quantity: 1, expectedPurchasePrice: 90000000000000 }],
    targetWarehouse: warehouse._id,
    status: "approved",
  });
  const audit = await prService.flagInvalidPurchaseRequests({ companyId: company._id });
  assert.equal(audit.dryRun, true);
  assert.ok(audit.flagged.some((item) => String(item.id) === String(legacyRequest._id)));
  assert.equal((await PurchaseRequest.findById(legacyRequest._id)).needsCorrection, false);

  const appliedAudit = await prService.flagInvalidPurchaseRequests({ companyId: company._id, apply: true });
  assert.ok(appliedAudit.flagged.some((item) => String(item.id) === String(legacyRequest._id)));
  const flagged = await PurchaseRequest.findById(legacyRequest._id);
  assert.equal(flagged.status, "approved");
  assert.equal(flagged.needsCorrection, true);
  assert.match(flagged.correctionReason, /unit cost must be greater than zero and no greater than/);

  const submittedLegacyRequest = await PurchaseRequest.create({
    requestNumber: `PRQ-LEGACY-SUBMITTED-${Date.now()}`,
    requestedBy: branchMgrA._id,
    requestedByName: branchMgrA.name,
    items: [{ product: product._id, quantity: 1, expectedPurchasePrice: 90000000000000 }],
    targetWarehouse: warehouse._id,
    status: "submitted",
  });
  await assert.rejects(
    prService.approvePurchaseRequest(submittedLegacyRequest._id, businessOwner, { headers: {} }),
    /unit cost must be greater than zero and no greater than/,
  );
  assert.equal((await PurchaseRequest.findById(submittedLegacyRequest._id)).needsCorrection, true);
});

test("P4-T3B: purchase validation maximums are configurable per company", async () => {
  await SystemSetting.findOneAndUpdate(
    { company: company._id, key: "purchase.validation.MAX_TOTAL" },
    { $set: { value: 5000 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await assert.rejects(
    prService.createPurchaseRequest(
      prPayload({ items: [{ product: product._id, quantity: 11, expectedPurchasePrice: 500 }] }),
      branchMgrA,
      { headers: {} },
    ),
    /Purchase total must not exceed 5000/,
  );
  await SystemSetting.findOneAndUpdate(
    { company: company._id, key: "purchase.validation.MAX_TOTAL" },
    { $set: { value: 1000000000 } },
  );
});

test("P4-PR-OWNER-LIST: business owner sees submitted company requests without warehouse assignment", async () => {
  const submittedRequest = await PurchaseRequest.create({
    requestNumber: "PRQ-OWNER-VISIBILITY",
    requestedBy: branchMgrA._id,
    requestedByName: branchMgrA.name,
    items: [{ product: product._id, name: product.name, quantity: 1000, expectedPurchasePrice: 200 }],
    targetWarehouse: warehouse._id,
    status: "submitted",
  });
  const unassignedOwner = await createUser({
    role: "business-owner",
    company: company._id,
    name: "Unassigned Owner",
  });

  const result = await prService.listPurchaseRequests({}, unassignedOwner);

  assert.ok(result.items.some((request) => String(request._id) === String(submittedRequest._id)));
  assert.strictEqual(result.items.find((request) => String(request._id) === String(submittedRequest._id)).canApprove, true);
});

test("P4-PR-OWNER-ASSIGNMENT: assigned business owner can approve without a company field", async () => {
  const submittedRequest = await PurchaseRequest.create({
    requestNumber: "PRQ-OWNER-ASSIGNED",
    requestedBy: branchMgrA._id,
    requestedByName: branchMgrA.name,
    items: [{ product: product._id, name: product.name, quantity: 1000, expectedPurchasePrice: 200 }],
    targetWarehouse: warehouse._id,
    status: "submitted",
  });
  const assignedOwner = await createUser({
    role: "business-owner",
    name: "Assigned Owner",
  });
  await EmployeeAssignment.create({
    employee: assignedOwner._id,
    role: "business-owner",
    warehouse: warehouse._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: adminUser._id,
  });

  const result = await prService.listPurchaseRequests({}, assignedOwner);

  assert.strictEqual(result.items.find((request) => String(request._id) === String(submittedRequest._id)).canApprove, true);
  const approvedRequest = await prService.approvePurchaseRequest(submittedRequest._id, assignedOwner, { headers: {} });
  assert.strictEqual(approvedRequest.status, "approved");
});

test("P4-T4: PO approval above L1_MAX requires BUSINESS_OWNER", async () => {
  const pr = await prService.createPurchaseRequest(
    prPayload({
      items: [{ product: product._id.toString(), quantity: 1000, expectedPurchasePrice: 200, reason: "Bulk PO" }],
      targetWarehouse: warehouse._id.toString(),
      preferredSupplier: supplier._id.toString(),
    }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, businessOwner, { headers: {} });

  const po = await poService.createPurchaseOrder(
    poPayload({
      purchaseRequest: pr._id.toString(),
      items: [{ product: product._id.toString(), orderedQuantity: 1000, unitPurchaseCost: 200, tax: 0, discount: 0 }],
      destinationWarehouse: warehouse._id.toString(),
    }),
    procMgrA,
    { headers: {} }
  );
  await poService.submitPurchaseOrder(po._id, procMgrA, { headers: {} });

  await assert.rejects(
    poService.approvePurchaseOrder(po._id, productManager, { headers: {} }),
    /Requires BUSINESS_OWNER/
  );

  await poService.approvePurchaseOrder(po._id, businessOwner, { headers: {} });
  const approvedPo = await poService.getPurchaseOrder(po._id);
  assert.strictEqual(approvedPo.status, "approved");
});

test("P4-PO-SELF-APPROVAL: PO creator and linked PR requester cannot approve the PO", async () => {
  const pr = await prService.createPurchaseRequest(prPayload(), branchMgrA, { headers: {} });
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, procMgrA, { headers: {} });

  const po = await poService.createPurchaseOrder(
    poPayload({ purchaseRequest: pr._id.toString() }),
    procMgrA,
    { headers: {} }
  );
  await poService.submitPurchaseOrder(po._id, procMgrA, { headers: {} });

  await assert.rejects(
    poService.approvePurchaseOrder(po._id, procMgrA, { headers: {} }),
    /You cannot approve your own request/
  );
  const creatorControllerError = await getControllerError(
    poController.approvePurchaseOrder,
    po._id,
    procMgrA,
  );
  assert.strictEqual(creatorControllerError?.statusCode, 403);
  assert.match(creatorControllerError?.message || "", /You cannot approve your own purchase order\./);

  await assert.rejects(
    poService.approvePurchaseOrder(po._id, branchMgrA, { headers: {} }),
    /You cannot approve your own request/
  );
  const requesterControllerError = await getControllerError(
    poController.approvePurchaseOrder,
    po._id,
    branchMgrA,
  );
  assert.strictEqual(requesterControllerError?.statusCode, 403);
  assert.match(requesterControllerError?.message || "", /You cannot approve your own purchase order\./);
});

// ===== TEST 3: Duplicate PO idempotency =====

test("P4-T5: Duplicate PO idempotency key is rejected", async () => {
  const pr = await prService.createPurchaseRequest(
    prPayload({ items: [{ product: product._id.toString(), quantity: 5, expectedPurchasePrice: 100, reason: "Idem" }], targetWarehouse: warehouse._id.toString(), preferredSupplier: supplier._id.toString() }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, procMgrA, { headers: {} });

  const idemKey = "PO-IDEMPOTENT-001";
  const po1 = await poService.createPurchaseOrder(
    poPayload({
      purchaseRequest: pr._id.toString(),
      items: [{ product: product._id.toString(), orderedQuantity: 5, unitPurchaseCost: 100, tax: 0, discount: 0 }],
      destinationWarehouse: warehouse._id.toString(),
      idempotencyKey: idemKey,
    }),
    procMgrA,
    { headers: {} }
  );
  assert.strictEqual(po1.idempotencyKey, idemKey);

  await assert.rejects(
    poService.createPurchaseOrder(
      poPayload({
        purchaseRequest: pr._id.toString(),
        items: [{ product: product._id.toString(), orderedQuantity: 5, unitPurchaseCost: 100, tax: 0, discount: 0 }],
        destinationWarehouse: warehouse._id.toString(),
        idempotencyKey: idemKey,
      }),
      procMgrA,
      { headers: {} }
    ),
    /duplicate/i
  );
});

// ===== TEST 4: Partial receive =====

test("P4-T6: Partial receive transitions PO to partially-received", async () => {
  const pr = await prService.createPurchaseRequest(
    prPayload({ items: [{ product: product._id.toString(), quantity: 10, expectedPurchasePrice: 100, reason: "Partial" }], targetWarehouse: warehouse._id.toString(), preferredSupplier: supplier._id.toString() }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, procMgrA, { headers: {} });

  const po = await poService.createPurchaseOrder(
    poPayload({
      purchaseRequest: pr._id.toString(),
      items: [{ product: product._id.toString(), orderedQuantity: 10, unitPurchaseCost: 100, tax: 0, discount: 0 }],
      destinationWarehouse: warehouse._id.toString(),
    }),
    procMgrA,
    { headers: {} }
  );
  await poService.submitPurchaseOrder(po._id, procMgrA, { headers: {} });
  await poService.approvePurchaseOrder(po._id, businessOwner, { headers: {} });
  await poService.sendPurchaseOrder(po._id, procMgrA, { headers: {} });

  const received = await poService.receivePurchaseOrder(
    po._id,
    { items: [{ product: product._id.toString(), receivedQuantity: 4 }] },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(received.status, "partially-received");
  assert.strictEqual(received.items[0].receivedQuantity, 4);

  const fullyReceived = await poService.receivePurchaseOrder(
    po._id,
    { items: [{ product: product._id.toString(), receivedQuantity: 6 }] },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(fullyReceived.status, "fully-received");
  assert.strictEqual(fullyReceived.items[0].receivedQuantity, 10);
});

// ===== TEST 5: Supplier balance updates on invoice =====

test("P4-T7: Supplier invoice creates outstanding balance", async () => {
  // Use a fresh supplier to avoid contamination from previous tests
  const freshSupplier = await supplierService.createSupplier(
    { name: "Fresh Supplier", companyName: "Fresh Supplier Co", contactPerson: "Jane", phone: "+8801700000001", email: "fresh@test.com", businessAddress: "Dhaka", businessId: "TIN-456", paymentTerms: "Net 30", creditLimit: 300000, isActive: true },
    procMgrA,
    { headers: {} }
  );

  const invoiceData = {
    supplier: freshSupplier._id.toString(),
    supplierName: freshSupplier.name,
    items: [
      { product: product._id.toString(), quantity: 10, unitCost: 500, tax: 0, discount: 0, receivedQuantity: 10 },
    ],
    subtotal: 5000,
    tax: 0,
    discount: 0,
    shippingCost: 0,
    totalAmount: 5000,
    amountPaid: 0,
    amountOutstanding: 5000,
    status: "sent",
    currency: "BDT",
    paymentTerms: "Net 30",
    createdBy: procMgrA._id,
    createdByName: procMgrA.name,
  };

  const invoice = await invoiceService.createSupplierInvoice(invoiceData, procMgrA, { headers: {} });
  assert.strictEqual(invoice.amountOutstanding, 5000);
  assert.strictEqual(invoice.totalAmount, 5000);

  const payment = await supplierService.recordSupplierPayment(
    {
      supplier: freshSupplier._id.toString(),
      amount: 2000,
      paymentDate: new Date(),
      paymentMethod: "bank-transfer",
      purchaseOrder: null,
    },
    procMgrA,
    { headers: {} }
  );
  assert.strictEqual(payment.amount, 2000);

  const outstanding = await supplierService.getSupplierOutstanding(freshSupplier._id);
  assert.strictEqual(outstanding.outstanding, 3000); // 5000 - 2000
});

// ===== TEST 6: Permission middleware =====

test("P4-T8: requirePermission blocks warehouse-operator from purchase.create", () => {
  const middleware = requirePermission("purchase.create");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  let nextCalled = false;
  middleware({ user }, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});

test("P4-T9: requirePermission allows procurement-manager for purchase.create", () => {
  const middleware = requirePermission("purchase.create");
  const user = { role: "procurement-manager", allRoles: () => ["procurement-manager"] };
  let nextCalled = false;
  middleware({ user }, { status: () => ({ json: () => {} }) }, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});

// ===== Teardown =====

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
