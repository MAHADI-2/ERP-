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
import Inventory from "../src/model/Inventory.js";
import Warehouse from "../src/model/Warehouse.js";
import ProductRevision from "../src/model/ProductRevision.js";
import * as productService from "../src/ProductService&controller/productService.js";
import * as csvService from "../src/ProductService&controller/productCsvService.js";
import { validatePrice, validateSku, resolveSellingPrice } from "../src/PricingService&controller/pricingService.js";
import { requirePermission } from "../src/midleware/Authorization/permissionMiddleware.js";

let mongod;
let server;
let request;
let company;
let branchA;
let adminUser;
let productManager;
let warehouseOperator;
let brand;
let category;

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
  adminUser = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });
  productManager = await createUser({ role: "product-manager", company: company._id, branch: branchA._id, name: "PM" });
  warehouseOperator = await createUser({ role: "warehouse-operator", company: company._id, branch: branchA._id, name: "WH Op" });
});

test("sales representatives can search company products without warehouse inventory records", async () => {
  await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: "Sales Search Warehouse",
    code: "SALES-SEARCH-WH",
    division: branchA.address.division,
    district: branchA.address.district,
    address: "Dhaka",
  });
  const salesRep = await createUser({
    role: "sales-representative",
    company: company._id,
    branch: branchA._id,
    name: "Catalog Search Sales Rep",
  });
  const product = await Product.create({
    name: "Searchable Laptop Without Stock Row",
    slug: "searchable-laptop-without-stock-row",
    sku: "SEARCH-LAPTOP-001",
    price: 25000,
    stock: 5,
    company: company._id,
    status: "published",
  });

  const result = await productService.getProducts(
    { search: "Searchable Laptop Without Stock Row", company: String(company._id) },
    salesRep
  );

  assert.ok(result.products.some((item) => String(item._id) === String(product._id)));
  assert.equal(result.products.find((item) => String(item._id) === String(product._id)).availableStock, 0);
});

test("sales representatives can search products stocked in their company warehouse when product company is unset", async () => {
  const warehouse = await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: "Legacy Product Stock Warehouse",
    code: "LEGACY-PRODUCT-STOCK-WH",
    division: branchA.address.division,
    district: branchA.address.district,
    address: "Dhaka",
  });
  const salesRep = await createUser({
    role: "sales-representative",
    company: company._id,
    branch: branchA._id,
    name: "Legacy Product Stock Sales Rep",
  });
  const product = await Product.create({
    name: "Legacy Stocked Radeon 6500",
    slug: "legacy-stocked-radeon-6500",
    sku: "LEGACY-RADEON-6500",
    price: 20000,
    status: "published",
  });
  await Inventory.create({
    product: product._id,
    warehouse: warehouse._id,
    physicalStock: 10,
    reservedStock: 0,
    inTransitStock: 0,
  });

  const result = await productService.getProducts(
    { search: "LEGACY-RADEON-6500", company: String(company._id) },
    salesRep
  );
  const stockedProduct = result.products.find((item) => String(item._id) === String(product._id));
  assert.ok(stockedProduct, "product stocked in the assigned company warehouse should be searchable");
  assert.equal(stockedProduct.availableStock, 10);

  const token = await loginAs(salesRep);
  const response = await request
    .get("/api/v1/products")
    .query({ search: "LEGACY-RADEON-6500", limit: 10, company: String(company._id) })
    .set("Authorization", `Bearer ${token}`);
  assert.strictEqual(response.status, 200, JSON.stringify(response.body));
  const apiProduct = response.body.products.find((item) => String(item._id) === String(product._id));
  assert.ok(apiProduct, "the create-order product search API should return the stocked product");
  assert.equal(apiProduct.availableStock, 10);
});

// ===== CSV Import Validation Tests (direct service calls) =====

test("CSV-T1: Import rejects missing required fields with error reporting", async () => {
  const csv = `name,brand,category,price,sku
Test Product,Test Brand,Test Category,1000,SKU-001
,Test Brand,Test Category,2000,SKU-002
Test Product2,,Test Category,3000,SKU-003`;

  const result = await csvService.importProductsCsv(csv, productManager);
  assert.ok(result.errors.length >= 2, `expected at least 2 errors, got ${result.errors.length}`);
  assert.ok(result.skipped.length >= 2, `expected at least 2 skipped, got ${result.skipped.length}`);
  const nameError = result.errors.find((e) => e.field === "name");
  const brandError = result.errors.find((e) => e.field === "brand");
  assert.ok(nameError, "expected name required error");
  assert.ok(brandError, "expected brand required error");
});

test("CSV-T2: Import rejects duplicate SKUs within the import", async () => {
  const csv = `name,brand,category,price,sku
Product A,Test Brand,Test Category,1000,DUP-001
Product B,Test Brand,Test Category,2000,DUP-001`;

  const result = await csvService.importProductsCsv(csv, productManager);
  assert.ok(result.errors.length >= 1, `expected at least 1 duplicate SKU error`);
  const dupError = result.errors.find((e) => e.field === "sku" && e.error.includes("Duplicate SKU"));
  assert.ok(dupError, "expected duplicate SKU error within import");
});

test("CSV-T3: Import rejects duplicate SKU already in database", async () => {
  // First create a product via service
  await productService.createProduct(
    { name: "Existing", slug: "existing", sku: "EXISTING-001", brand: brand._id, category: category._id, price: 1000, company: company._id },
    productManager
  );

  const csv = `name,brand,category,price,sku
New Product,Test Brand,Test Category,2000,EXISTING-001`;

  const result = await csvService.importProductsCsv(csv, productManager);
  assert.ok(result.errors.length >= 1, `expected at least 1 duplicate SKU error`);
  const dupError = result.errors.find((e) => e.error.includes("already exists"));
  assert.ok(dupError, "expected 'already exists' error for duplicate SKU in DB");
});

test("CSV-T4: Import rejects invalid price", async () => {
  const csv = `name,brand,category,price,sku
Bad Price Product,Test Brand,Test Category,-500,BAD-001`;

  const result = await csvService.importProductsCsv(csv, productManager);
  assert.ok(result.errors.length >= 1, `expected at least 1 error for invalid price`);
  const priceError = result.errors.find((e) => e.field === "price" || e.error.toLowerCase().includes("price"));
  assert.ok(priceError, "expected price validation error");
});

test("CSV-T5: Import creates valid products successfully", async () => {
  const csv = `name,brand,category,price,sku,status
Valid Product 1,Test Brand,Test Category,1000,VALID-001,draft
Valid Product 2,Test Brand,Test Category,2000,VALID-002,published`;

  const result = await csvService.importProductsCsv(csv, productManager);
  assert.strictEqual(result.imported, 2, `expected 2 imported, got ${result.imported}. errors: ${JSON.stringify(result.errors.slice(0, 3))}`);
  assert.strictEqual(result.skipped.length, 0, `expected 0 skipped`);
  assert.strictEqual(result.errors.length, 0, `expected 0 errors`);
});

// ===== CSV Export Test (direct service call) =====

test("CSV-T6: Export returns CSV with products", async () => {
  const csv = await csvService.exportProductsCsv({});
  assert.ok(csv.includes("name"), "CSV should contain name header");
  assert.ok(csv.includes("sku"), "CSV should contain sku header");
  assert.ok(csv.includes("price"), "CSV should contain price header");
});

// ===== Revision History Tests =====

test("REV-T1: Revision history is created on product create", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Rev Test Product", slug: "rev-test-1", sku: "REV-001", brand: brand._id, category: category._id, price: 1000, company: company._id },
    productManager
  );

  const revisions = await ProductRevision.find({ product: product._id }).sort({ createdAt: -1 });
  assert.ok(revisions.length >= 1, `expected at least 1 revision, got ${revisions.length}`);
  assert.strictEqual(revisions[0].action, "create");
  assert.strictEqual(revisions[0].actor.toString(), productManager._id.toString());
  assert.strictEqual(revisions[0].previousStatus, null);
  assert.strictEqual(revisions[0].newStatus, "draft");
});

test("REV-T2: Revision history tracks update with field-level diff", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Rev Update Test", slug: "rev-update-1", sku: "REV-002", brand: brand._id, category: category._id, price: 1000, company: company._id },
    productManager
  );

  const updated = await productService.updateProduct(product._id, { price: 2000, name: "Renamed Product" }, productManager);

  const revisions = await ProductRevision.find({ product: product._id }).sort({ createdAt: -1 });
  const updateRev = revisions.find((r) => r.action === "update");
  assert.ok(updateRev, "expected an update revision");
  assert.ok(updateRev.changes.price, "expected price change in revision");
  assert.strictEqual(updateRev.changes.price.before, 1000);
  assert.strictEqual(updateRev.changes.price.after, 2000);
  assert.ok(updateRev.changes.name, "expected name change in revision");
  assert.strictEqual(updateRev.changes.name.before, "Rev Update Test");
  assert.strictEqual(updateRev.changes.name.after, "Renamed Product");
});

test("REV-T3: Revision history tracks approval workflow", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Rev Approval Test", slug: "rev-approval-1", sku: "REV-003", brand: brand._id, category: category._id, price: 1000, purchaseCost: 600, company: company._id },
    productManager
  );

  // Submit for approval
  await productService.submitProductForApproval(product._id, productManager);
  // Approve
  await productService.approveProduct(product._id, productManager);
  // Publish
  await productService.publishProduct(product._id, productManager);

  const revisions = await ProductRevision.find({ product: product._id }).sort({ createdAt: 1 });
  const actions = revisions.map((r) => r.action);
  assert.ok(actions.includes("approve"), `expected 'approve' action, got ${JSON.stringify(actions)}`);
  assert.ok(actions.includes("publish"), `expected 'publish' action, got ${JSON.stringify(actions)}`);

  // Find the approve revision (where newStatus is "approved", not the submit revision)
  const approveRev = revisions.find((r) => r.action === "approve" && r.newStatus === "approved");
  assert.ok(approveRev, "expected approve revision with newStatus 'approved'");
  assert.strictEqual(approveRev.previousStatus, "pending-approval");
  assert.strictEqual(approveRev.newStatus, "approved");
  assert.strictEqual(approveRev.actor.toString(), productManager._id.toString());
});

test("REV-T4: Get product revisions API endpoint", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Rev API Test", slug: "rev-api-1", sku: "REV-004", brand: brand._id, category: category._id, price: 1000, purchaseCost: 600, company: company._id },
    productManager
  );
  await productService.submitProductForApproval(product._id, productManager);
  await productService.approveProduct(product._id, productManager);

  const res = await request
    .get(`/api/v1/products/${product._id}/revisions`)
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  assert.ok(Array.isArray(res.body.data), "expected data to be an array");
  assert.ok(res.body.data.length >= 2, `expected at least 2 revisions, got ${res.body.data.length}`);
  assert.ok(res.body.total >= 2, `expected total >= 2`);
  assert.ok(res.body.data[0].action, "expected action field");
  assert.ok(res.body.data[0].actor, "expected actor field");
});

// ===== Pagination & Filtering Tests =====

test("PAG-T1: Pagination returns correct page and limit", async () => {
  const token = await loginAs(productManager);
  // Create 5 products
  for (let i = 1; i <= 5; i++) {
    await productService.createProduct(
      { name: `Page Test ${i}`, slug: `page-test-${i}`, sku: `PAGE-00${i}`, brand: brand._id, category: category._id, price: i * 100, company: company._id, status: "published" },
      productManager
    );
  }

  const res = await request
    .get("/api/v1/products?page=1&limit=2")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  const body = res.body || {};
  assert.ok(Array.isArray(body.products), `body.products should be an array`);
  assert.strictEqual(body.page, 1);
  assert.ok(body.total >= 5, `expected total >= 5`);
  assert.ok(body.pages >= 3, `expected at least 3 pages`);
});

test("PAG-T2: Filter by status", async () => {
  const token = await loginAs(productManager);
  const res = await request
    .get("/api/v1/products?status=draft")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  res.body.products.forEach((p) => {
    assert.strictEqual(p.status, "draft", `expected all products to be draft, got ${p.status}`);
  });
});

test("PAG-T3: Filter by brand", async () => {
  const token = await loginAs(productManager);
  const res = await request
    .get(`/api/v1/products?brand=${brand._id}`)
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  res.body.products.forEach((p) => {
    assert.ok(p.brand, "expected brand field");
  });
});

test("PAG-T4: Search by name", async () => {
  const token = await loginAs(productManager);
  const res = await request
    .get("/api/v1/products?search=Page Test")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  assert.ok(res.body.products.length > 0, "expected at least one product matching search");
  res.body.products.forEach((p) => {
    assert.ok(p.name.toLowerCase().includes("page test"), `expected name to contain 'Page Test', got ${p.name}`);
  });
});

test("PAG-T5: Search by SKU", async () => {
  const token = await loginAs(productManager);
  const res = await request
    .get("/api/v1/products?search=PAGE-001")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  assert.ok(res.body.products.length > 0, "expected at least one product matching SKU search");
  assert.ok(res.body.products.some((p) => p.sku === "PAGE-001"), "expected product with SKU PAGE-001");
});

test("PAG-T6: Filter by price range", async () => {
  const token = await loginAs(productManager);
  const res = await request
    .get("/api/v1/products?minPrice=100&maxPrice=300")
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  res.body.products.forEach((p) => {
    assert.ok(p.price >= 100 && p.price <= 300, `expected price between 100 and 300, got ${p.price}`);
  });
});

// ===== Pricing Endpoint Tests =====

test("PRICE-T1: Product price endpoint returns computed pricing", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Price Test", slug: "price-test-1", sku: "PRICE-001", brand: brand._id, category: category._id, price: 1000, purchaseCost: 600, compareAt: 1200, company: company._id },
    productManager
  );

  const res = await request
    .get(`/api/v1/products/${product._id}/price`)
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.sellingPrice, 1000);
  assert.strictEqual(res.body.data.cost, 600);
  assert.strictEqual(res.body.data.compareAtPrice, 1200);
  assert.strictEqual(res.body.data.source, "product");
});

test("PRICE-T2: Price endpoint with line item calculation", async () => {
  const token = await loginAs(productManager);
  const product = await productService.createProduct(
    { name: "Price Line Item", slug: "price-li-1", sku: "PRICE-002", brand: brand._id, category: category._id, price: 500, purchaseCost: 300, company: company._id },
    productManager
  );

  const res = await request
    .get(`/api/v1/products/${product._id}/price?qty=3&currency=BDT&targetCurrency=USD&exchangeRate=0.0083`)
    .timeout(10000)
    .set("Authorization", `Bearer ${token}`);

  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.lineItem, "expected lineItem");
  assert.strictEqual(res.body.data.lineItem.lineSubtotal, 1500);
  assert.strictEqual(res.body.data.lineItem.qty, 3);
  assert.ok(res.body.data.lineItem.currencyInfo, "expected currencyInfo");
  assert.strictEqual(res.body.data.lineItem.currencyInfo.convertedCurrency, "USD");
});

// ===== Permission Tests =====

test("PERM-T1: requirePermission blocks warehouse-operator from product.create", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "warehouse-operator", allRoles: () => ["warehouse-operator"] };
  let nextCalled = false;
  let errMsg = null;
  const res = { status: () => ({ json: () => {} }) };
  const next = (err) => { nextCalled = true; errMsg = err.message; };
  middleware({ user }, res, next);
  assert.strictEqual(nextCalled, true);
  assert.ok(errMsg.includes("Insufficient permissions"));
});

test("PERM-T2: requirePermission allows product-manager for product.create", () => {
  const middleware = requirePermission("product.create");
  const user = { role: "product-manager", allRoles: () => ["product-manager"] };
  let nextCalled = false;
  const res = { status: () => ({ json: () => {} }) };
  const next = () => { nextCalled = true; };
  middleware({ user }, res, next);
  assert.strictEqual(nextCalled, true);
});

// ===== Teardown =====

test("teardown: close server, disconnect mongoose, stop in-memory MongoDB", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
