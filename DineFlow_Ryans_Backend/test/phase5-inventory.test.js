import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import User from "../src/model/User.js";
import Brand from "../src/model/Brand.js";
import Category from "../src/model/Category.js";
import Product from "../src/model/Product.js";
import Supplier from "../src/model/Supplier.js";
import Warehouse from "../src/model/Warehouse.js";
import Inventory from "../src/model/Inventory.js";
import StockMovement from "../src/model/StockMovement.js";
import JournalEntry from "../src/model/JournalEntry.js";
import SystemSetting from "../src/model/SystemSetting.js";
import * as productService from "../src/ProductService&controller/productService.js";
import * as supplierService from "../src/SupplierService&controller/supplierService.js";
import * as prService from "../src/PurchaseRequestService&controller/purchaseRequestService.js";
import * as poService from "../src/PurchaseOrderService&controller/purchaseOrderService.js";
import * as grnService from "../src/GoodsReceivedNoteService&controller/goodsReceivedNoteService.js";
import * as inventoryService from "../src/InventoryService&controller/inventoryService.js";
import { getSettingValue, ensureDefaultSettings } from "../src/utils/systemSettings.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import * as regionalService from "../src/RegionalService&controller/regionalService.js";

test.after(async () => {
  if (isRedisAvailable && redis) {
    await redis.quit();
  }
  if (queue) {
    await queue.close();
  }
});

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

  // Create EmployeeAssignment records for warehouse access
  await EmployeeAssignment.create({
    employee: branchMgrA._id, role: "branch-manager", warehouse: warehouse._id, branch: branchA._id, company: company._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: procMgrA._id, role: "procurement-manager", warehouse: warehouse._id, branch: branchA._id, company: company._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: warehouseOp._id, role: "warehouse-operator", warehouse: warehouse._id, branch: branchA._id, company: company._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: productManager._id, role: "product-manager", warehouse: warehouse._id, branch: branchA._id, company: company._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id,
  });
  await EmployeeAssignment.create({
    employee: businessOwner._id, role: "business-owner", warehouse: warehouse._id, branch: branchA._id, company: company._id, activeFrom: new Date(), isActive: true, createdBy: adminUser._id,
  });

  // Seed default settings
  await ensureDefaultSettings(company._id);
});

test("P5-T0A: owner sees company warehouses while a Branch Manager stays in their assigned warehouse", async () => {
  const secondBranch = await Branch.create({
    company: company._id,
    name: "Branch B",
    code: "BR-B",
    address: {
      city: "Chattogram",
      district: new mongoose.Types.ObjectId(),
      division: new mongoose.Types.ObjectId(),
    },
    isActive: true,
  });
  const secondWarehouse = await Warehouse.create({
    company: company._id,
    branch: secondBranch._id,
    name: "Warehouse B",
    code: "WH-B",
    division: secondBranch.address.division,
    district: secondBranch.address.district,
    address: "Chattogram address",
    isActive: true,
  });
  await Inventory.create({
    product: product._id,
    warehouse: secondWarehouse._id,
    physicalStock: 12,
    reservedStock: 0,
    inTransitStock: 0,
    minStockThreshold: 5,
  });

  const ownerWarehouses = await regionalService.listWarehouses({}, businessOwner);
  const branchManagerWarehouses = await regionalService.listWarehouses({}, branchMgrA);
  assert.deepEqual(
    ownerWarehouses.map((item) => String(item._id)).sort(),
    [String(warehouse._id), String(secondWarehouse._id)].sort(),
  );
  assert.deepEqual(branchManagerWarehouses.map((item) => String(item._id)), [String(warehouse._id)]);

  const ownerInventory = await inventoryService.listInventory({}, businessOwner);
  const branchManagerInventory = await inventoryService.listInventory({}, branchMgrA);
  assert.ok(ownerInventory.items.some((item) => String(item.warehouse?._id || item.warehouse) === String(secondWarehouse._id)));
  assert.ok(!branchManagerInventory.items.some((item) => String(item.warehouse?._id || item.warehouse) === String(secondWarehouse._id)));
});

// ===== TEST 1: PO without approval cannot create GRN =====

test("P5-T1: PO without approval cannot create GRN", async () => {
  // Create PO in draft state (not approved)
  const pr = await prService.createPurchaseRequest(
    prPayload(),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, procMgrA, { headers: {} });

  const po = await poService.createPurchaseOrder(
    poPayload({ purchaseRequest: pr._id.toString() }),
    procMgrA,
    { headers: {} }
  );
  // PO is in draft, not approved - GRN creation should fail
  await assert.rejects(
    grnService.createGRN(
      {
        purchaseOrder: po._id.toString(),
        items: [
          {
            product: product._id.toString(),
            receivedQuantity: 10,
            unitPurchaseCost: 500,
          },
        ],
      },
      warehouseOp,
      { headers: {} }
    ),
    /must be approved first/
  );
});

// ===== TEST 2: Duplicate GRN idempotency key =====

test("P5-T2: Duplicate GRN idempotency key is rejected", async () => {
  // Create and approve PR
  const pr = await prService.createPurchaseRequest(
    prPayload({
      items: [{ product: product._id.toString(), quantity: 5, expectedPurchasePrice: 100, reason: "GRN idem" }],
      targetWarehouse: warehouse._id.toString(),
      preferredSupplier: supplier._id.toString(),
    }),
    branchMgrA,
    { headers: {} }
  );
  await prService.submitPurchaseRequest(pr._id, branchMgrA, { headers: {} });
  await prService.approvePurchaseRequest(pr._id, businessOwner, { headers: {} });

  // Create and submit PO
  const po = await poService.createPurchaseOrder(
    poPayload({
      purchaseRequest: pr._id.toString(),
      items: [{ product: product._id.toString(), orderedQuantity: 5, unitPurchaseCost: 100, tax: 0, discount: 0 }],
      destinationWarehouse: warehouse._id.toString(),
    }),
    procMgrA,
    { headers: {} }
  );
  await poService.submitPurchaseOrder(po._id, procMgrA, { headers: {} });
  await poService.approvePurchaseOrder(po._id, businessOwner, { headers: {} });

  // First GRN creation
  const idemKey = "GRN-IDEMPOTENT-001";
  const grn1 = await grnService.createGRN(
    {
      purchaseOrder: po._id.toString(),
      items: [
        {
          product: product._id.toString(),
          receivedQuantity: 5,
        },
      ],
      idempotencyKey: idemKey,
    },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(grn1.idempotencyKey, idemKey);
  assert.strictEqual(grn1.totalAmount, 500, "GRN valuation should use the purchase order item cost");
  const journal = await JournalEntry.findOne({
    sourceType: "GoodsReceivedNote",
    sourceId: grn1._id,
    sourceEvent: "accepted-inventory",
  });
  assert.ok(journal, "accepted GRN automatically creates a source-linked journal entry");
  assert.equal(journal.status, "posted");
  assert.equal(journal.totalDebit, 500);
  assert.equal(journal.totalCredit, 500);

  // Second GRN with same idempotency key should return existing (not create duplicate)
  const grn2 = await grnService.createGRN(
    {
      purchaseOrder: po._id.toString(),
      items: [
        {
          product: product._id.toString(),
          receivedQuantity: 5,
          unitPurchaseCost: 100,
        },
      ],
      idempotencyKey: idemKey,
    },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(grn2.grnNumber, grn1.grnNumber, "Duplicate idempotency key should return existing GRN");
  assert.equal(await JournalEntry.countDocuments({
    sourceType: "GoodsReceivedNote",
    sourceId: grn1._id,
    sourceEvent: "accepted-inventory",
  }), 1);
});

// ===== TEST 3: Partial GRN updates PO state =====

test("P5-T3: Partial GRN updates PO state to partially-received", async () => {
  // Create and approve PR and PO
  const pr = await prService.createPurchaseRequest(
    prPayload({
      items: [{ product: product._id.toString(), quantity: 10, expectedPurchasePrice: 100, reason: "Partial GRN" }],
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
      items: [{ product: product._id.toString(), orderedQuantity: 10, unitPurchaseCost: 100, tax: 0, discount: 0 }],
      destinationWarehouse: warehouse._id.toString(),
    }),
    procMgrA,
    { headers: {} }
  );
  await poService.submitPurchaseOrder(po._id, procMgrA, { headers: {} });
  await poService.approvePurchaseOrder(po._id, businessOwner, { headers: {} });

  // Receive 4 out of 10
  const grn1 = await grnService.createGRN(
    {
      purchaseOrder: po._id.toString(),
      items: [
        {
          product: product._id.toString(),
          receivedQuantity: 4,
          unitPurchaseCost: 100,
        },
      ],
    },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(grn1.totalReceivedQuantity, 4);
  assert.strictEqual(grn1.totalAcceptedQuantity, 4);

  // Check PO status is partially-received
  const poAfterPartial = await poService.getPurchaseOrder(po._id);
  assert.strictEqual(poAfterPartial.status, "partially-received");

  // Receive remaining 6
  const grn2 = await grnService.createGRN(
    {
      purchaseOrder: po._id.toString(),
      items: [
        {
          product: product._id.toString(),
          receivedQuantity: 6,
          unitPurchaseCost: 100,
        },
      ],
    },
    warehouseOp,
    { headers: {} }
  );
  assert.strictEqual(grn2.totalReceivedQuantity, 6);

  // Check PO status is fully-received
  const poAfterFull = await poService.getPurchaseOrder(po._id);
  assert.strictEqual(poAfterFull.status, "fully-received");
});

// ===== TEST 4: Stock reserves on order, releases on cancel =====

test("P5-T4: Stock reserves on order, releases on cancel", async () => {
  // Create inventory with stock via stockIn
  await inventoryService.stockIn(
    { product: product._id, warehouse: warehouse._id, qty: 100, reason: "Initial stock", idempotencyKey: "init-stock-001" },
    adminUser,
    { headers: {} }
  );

  const initialInv = await inventoryService.listInventory({ product: product._id, warehouse: warehouse._id });
  const initialAvailable = initialInv.items[0]?.availableStock || 100;

  // Reserve stock (simulating order placement)
  await inventoryService.reserveInventory(
    {
      product: product._id,
      warehouse: warehouse._id,
      qty: 20,
      reason: "Order reservation",
      referenceKey: "order-ref-001",
    },
    adminUser,
    { headers: {} }
  );

  const afterReserve = await inventoryService.listInventory({ product: product._id, warehouse: warehouse._id });
  assert.strictEqual(afterReserve.items[0].availableStock, initialAvailable - 20);

  // Release the reservation (cancel order)
  await inventoryService.releaseInventory(
    {
      product: product._id,
      warehouse: warehouse._id,
      reason: "Order cancelled",
      referenceKey: "order-ref-001",
    },
    adminUser,
    { headers: {} }
  );

  const afterRelease = await inventoryService.listInventory({ product: product._id, warehouse: warehouse._id });
  assert.strictEqual(afterRelease.items[0].availableStock, initialAvailable);
});

// ===== TEST 5: Adjustment respects config threshold =====

test("P5-T5: Stock adjustment threshold blocking", async () => {
  // Create inventory with stock
  await inventoryService.stockIn(
    { product: product._id, warehouse: warehouse._id, qty: 1000, reason: "Initial stock", idempotencyKey: "ledger-init-001" },
    adminUser,
    { headers: {} }
  );

  const l1Percent = await getSettingValue(company._id, "approval.stock.L1_PERCENT", 10);
  const l2Percent = await getSettingValue(company._id, "approval.stock.L2_PERCENT", 25);

  // Warehouse operator tries to adjust by > L1_PERCENT (should fail)
  const adjustmentPercent = 15; // > L1 (10%) but < L2 (25%)
  const newQty = Math.floor(1000 * (1 + adjustmentPercent / 100));
  await assert.rejects(
    inventoryService.stockAdjustment(
      { product: product._id, warehouse: warehouse._id, qty: newQty, reason: "Large adjustment", idempotencyKey: "adj-wo-001" },
      warehouseOp,
      { headers: {} }
    ),
    /exceeds.*approval limit/
  );

  // Branch manager tries same adjustment (should succeed if L1 < 15% <= L2)
  if (adjustmentPercent > l1Percent && adjustmentPercent <= l2Percent) {
    const result = await inventoryService.stockAdjustment(
      { product: product._id, warehouse: warehouse._id, qty: newQty, reason: "Large adjustment by BM", idempotencyKey: "adj-bm-001" },
      branchMgrA,
      { headers: {} }
    );
    assert.ok(result, "Branch manager should be able to adjust within L2_PERCENT");
  }
});

// ===== TEST 6: Ledger balances = sum of movements =====

test("P5-T6: Stock movement ledger balances match inventory", async () => {
  const testProduct = await productService.createProduct(
    { name: "Ledger Test Product", slug: "ledger-test-1", sku: "LEDGER-001", brand: brand._id, category: category._id, price: 100, purchaseCost: 50, company: company._id },
    productManager
  );

  // Stock in 100
  await inventoryService.stockIn(
    { product: testProduct._id, warehouse: warehouse._id, qty: 100, reason: "Initial stock", idempotencyKey: "ledger-init-002" },
    adminUser,
    { headers: {} }
  );

  // Stock out 30
  await inventoryService.stockOut(
    { product: testProduct._id, warehouse: warehouse._id, qty: 30, reason: "Sale", idempotencyKey: "ledger-out-001" },
    adminUser,
    { headers: {} }
  );

  // Get inventory and movements
  const invResult = await inventoryService.listInventory({ product: testProduct._id, warehouse: warehouse._id });
  const inventory = invResult.items[0];

  const movements = await inventoryService.listMovements({ product: testProduct._id, warehouse: warehouse._id });
  const totalMovements = movements.items.reduce((sum, m) => sum + m.changedQuantity, 0);

  assert.strictEqual(inventory.availableStock, 70);
  assert.strictEqual(totalMovements, 70);
});

test("P5-T6A: Stock-in, stock-out, damaged, and returned movements post idempotent journals", async () => {
  const testProduct = await productService.createProduct(
    { name: "Journal Test Product", slug: "journal-test-product", sku: "JOURNAL-001", brand: brand._id, category: category._id, price: 100, purchaseCost: 50, company: company._id },
    productManager
  );
  await inventoryService.stockIn(
    { product: testProduct._id, warehouse: warehouse._id, qty: 10, idempotencyKey: "journal-stock-in" },
    adminUser
  );
  await inventoryService.stockOut(
    { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "journal-stock-out" },
    adminUser
  );
  await inventoryService.markDamaged(
    { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "journal-damaged" },
    adminUser
  );
  await inventoryService.markReturned(
    { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "journal-returned" },
    adminUser
  );

  const movements = await StockMovement.find({ product: testProduct._id });
  assert.equal(movements.length, 4);
  for (const movement of movements) {
    const journal = await JournalEntry.findOne({
      sourceType: "StockMovement",
      sourceId: movement._id,
      sourceEvent: `inventory-${movement.operation}`,
    });
    assert.ok(journal, `${movement.operation} should have a source-linked journal`);
    assert.equal(movement.unitCost, 50);
    assert.equal(journal.totalDebit, journal.totalCredit);
    assert.equal(journal.totalDebit, Math.abs(movement.changedQuantity) * 50);
  }
  await inventoryService.stockIn(
    { product: testProduct._id, warehouse: warehouse._id, qty: 10, idempotencyKey: "journal-stock-in" },
    adminUser
  );
  const stockInMovement = movements.find((movement) => movement.operation === "stock-in");
  assert.equal(
    await JournalEntry.countDocuments({
      sourceType: "StockMovement",
      sourceId: stockInMovement._id,
      sourceEvent: "inventory-stock-in",
    }),
    1,
  );
});

test("P5-T6B: Low-stock webhook fires once when stock crosses from 6 to 5", async () => {
  const testProduct = await productService.createProduct(
    { name: "Low Stock Webhook Product", slug: "low-stock-webhook-product", sku: "LOW-WEBHOOK-001", brand: brand._id, category: category._id, price: 100, purchaseCost: 50, company: company._id },
    productManager
  );
  const originalPost = axios.post;
  const calls = [];
  axios.post = async (...args) => {
    calls.push(args);
    return { status: 200 };
  };

  try {
    await inventoryService.stockIn(
      { product: testProduct._id, warehouse: warehouse._id, qty: 6, idempotencyKey: "low-webhook-stock-in" },
      adminUser
    );
    await inventoryService.stockOut(
      { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "low-webhook-crossing" },
      adminUser
    );
    await inventoryService.stockOut(
      { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "low-webhook-below" },
      adminUser
    );
    await inventoryService.stockOut(
      { product: testProduct._id, warehouse: warehouse._id, qty: 1, idempotencyKey: "low-webhook-crossing" },
      adminUser
    );
  } finally {
    axios.post = originalPost;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "http://localhost:5678/webhook/96fa3efd-4499-42c4-b5b1-8f0e8fe71362");
  assert.deepEqual(calls[0][1], {
    event: "low_stock",
    productName: testProduct.name,
    currentStock: 5,
    warehouseName: warehouse.name,
  });
});

// ===== TEST 7: Negative stock blocked =====

test("P5-T7: Negative stock blocked (unless config allows)", async () => {
  const testProduct2 = await productService.createProduct(
    { name: "Negative Test Product", slug: "negative-test-1", sku: "NEG-001", brand: brand._id, category: category._id, price: 100, purchaseCost: 50, company: company._id },
    productManager
  );

  // Stock in 10
  await inventoryService.stockIn(
    { product: testProduct2._id, warehouse: warehouse._id, qty: 10, reason: "Initial stock", idempotencyKey: "neg-init-001" },
    adminUser,
    { headers: {} }
  );

  // Try to stock out 20 (more than available) - should fail
  await assert.rejects(
    inventoryService.stockOut(
      { product: testProduct2._id, warehouse: warehouse._id, qty: 20, reason: "Overdraft", idempotencyKey: "neg-out-001" },
      adminUser,
      { headers: {} }
    ),
    /Insufficient available stock/
  );

  // Now enable negative stock and try again
  await SystemSetting.findOneAndUpdate(
    { company: company._id, key: "stock.allowNegative" },
    { $set: { value: true, type: "boolean" } },
    { upsert: true }
  );

  // Should now succeed with negative stock allowed
  const originalPost = axios.post;
  axios.post = async () => ({ status: 200 });
  try {
    await inventoryService.stockOut(
      { product: testProduct2._id, warehouse: warehouse._id, qty: 20, reason: "Overdraft allowed", idempotencyKey: "neg-out-002" },
      adminUser,
      { headers: {} }
    );
  } finally {
    axios.post = originalPost;
  }
  // Verify stock went negative
  const invResult = await inventoryService.listInventory({ product: testProduct2._id, warehouse: warehouse._id });
  const inv = invResult.items[0];
  assert.ok(inv, `Inventory should exist for product ${testProduct2._id}`);
  assert.ok(inv.availableStock <= 0, `Available stock should be <= 0, got ${inv.availableStock}`);
});

test("P5-T8: Low-stock inventory filtering subtracts in-transit stock", async () => {
  const testProduct = await productService.createProduct(
    { name: "In Transit Low Stock", slug: "in-transit-low-stock", sku: "TRANSIT-LOW-001", brand: brand._id, category: category._id, price: 100, purchaseCost: 50, company: company._id },
    productManager
  );
  await Inventory.create({
    product: testProduct._id,
    warehouse: warehouse._id,
    physicalStock: 10,
    reservedStock: 0,
    inTransitStock: 6,
    minStockThreshold: 5,
  });

  const result = await inventoryService.listInventory({
    product: testProduct._id,
    warehouse: warehouse._id,
    lowStock: "true",
  });
  assert.strictEqual(result.total, 1, "available stock is 4 after the in-transit quantity is excluded");
});

// ===== Teardown =====

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
