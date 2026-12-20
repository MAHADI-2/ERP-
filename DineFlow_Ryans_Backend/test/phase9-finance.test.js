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
import ProductVariant from "../src/model/ProductVariant.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Order from "../src/model/Order.js";
import Expense from "../src/model/Expense.js";
import SystemSetting from "../src/model/SystemSetting.js";
import ExpenseCategory from "../src/model/ExpenseCategory.js";
import FinancialTransaction from "../src/model/FinancialTransaction.js";
import AuditLog from "../src/model/AuditLog.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import StockMovement from "../src/model/StockMovement.js";
import Inventory from "../src/model/Inventory.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import Supplier from "../src/model/Supplier.js";
import ChartOfAccount from "../src/model/ChartOfAccount.js";
import JournalEntry from "../src/model/JournalEntry.js";
import Campaign from "../src/model/Campaign.js";
import Coupon from "../src/model/Coupon.js";
import Attendance from "../src/model/Attendance.js";
import Payroll from "../src/model/Payroll.js";
import * as financeService from "../src/FinanceService&controller/financeService.js";
import { backfillDeliveredOrderCosts } from "../src/FinanceService&controller/deliveredOrderCostBackfill.js";
import * as orderService from "../src/OrderService&controller/orderService.js";
import * as productService from "../src/ProductService&controller/productService.js";
import * as inventoryService from "../src/InventoryService&controller/inventoryService.js";
import * as accountingService from "../src/AccountingService&controller/accountingService.js";
import * as dashboardService from "../src/DashboardService&controller/dashboardService.js";
import * as dashboardController from "../src/DashboardService&controller/dashboardController.js";
import * as expenseService from "../src/ExpenseService&controller/expenseService.js";
import { getWorkspace } from "../src/EmployeeService&controller/workspaceService.js";
import * as campaignService from "../src/MarketingService&controller/campaignService.js";
import * as hrService from "../src/EmployeeService&controller/hrService.js";
import { ensureDefaultSettings, getSettingValue } from "../src/utils/systemSettings.js";
import { withTransaction } from "../src/utils/transaction.js";

let mongod;
let server;
let request;
let company;
let division;
let district;
let branchA;
let warehouseA;
let branchB;
let warehouseB;
let brand;
let category;
let product;
let variant;
let customer;
let bmA;
let bmB;
let accountant;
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

const dhakaDate = (date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const loginAs = async (user) => {
  const response = await request
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: PASSWORD });
  assert.strictEqual(response.status, 200, JSON.stringify(response.body));
  return response.body.data.token;
};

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

test.before(async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await connectTestMongo(mongoose);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  request = supertest(server);

  company = await Company.create({ name: "Finance Co", code: "FC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  branchA = await Branch.create({ company: company._id, name: "Branch A", code: "BR-A", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  branchB = await Branch.create({ company: company._id, name: "Branch B", code: "BR-B", city: "Chittagong", division: division._id, district: district._id, address: { city: "Chittagong", district: district._id, division: division._id }, isActive: true });
  warehouseA = await Warehouse.create({ company: company._id, branch: branchA._id, name: "Warehouse A", code: "WH-A", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  warehouseB = await Warehouse.create({ company: company._id, branch: branchB._id, name: "Warehouse B", code: "WH-B", division: division._id, district: district._id, address: "Chittagong", isActive: true });
  brand = await Brand.create({ name: "Test Brand", slug: "test-brand", isActive: true });
  category = await Category.create({ name: "Test Category", slug: "test-category", isActive: true });
  product = await Product.create({ name: "Test Product", slug: `test-product-${Date.now()}`, sku: `SKU-${Date.now()}`, brand: brand._id, category: category._id, company: company._id, price: 1000, purchaseCost: 600, stock: 100, isActive: true, warrantyMonths: 12 });
  variant = await ProductVariant.create({ name: "128GB", sku: `VAR-${Date.now()}`, price: 1200, purchaseCost: 700, stock: 20, product: product._id, isActive: true });
  await Inventory.create({ product: product._id, warehouse: warehouseA._id, physicalStock: 100, reservedStock: 0, inTransitStock: 0 });
  await Inventory.create({ product: product._id, warehouse: warehouseB._id, physicalStock: 50, reservedStock: 0, inTransitStock: 0 });
  customer = await createUser({ role: "user", company: company._id, branch: branchA._id, name: "Customer One" });
  bmA = await createUser({ role: "branch-manager", company: company._id, branch: branchA._id, name: "BM A" });
  bmB = await createUser({ role: "branch-manager", company: company._id, branch: branchB._id, name: "BM B" });
  accountant = await createUser({ role: "accountant", company: company._id, branch: branchA._id, name: "Accountant" });
  admin = await createUser({ role: "admin", company: company._id, branch: branchA._id, name: "Admin" });

  // BM A is scoped to warehouse A only; BM B scoped to warehouse B only.
  await EmployeeAssignment.create({ employee: bmA._id, role: "branch-manager", warehouse: warehouseA._id, isActive: true, createdBy: admin._id });
  await EmployeeAssignment.create({ employee: bmB._id, role: "branch-manager", warehouse: warehouseB._id, isActive: true, createdBy: admin._id });

  await ensureDefaultSettings(company._id);

  // Delivered + paid orders: one in warehouse A (branch A), one in warehouse B (branch B).
  await Order.create({
    orderNumber: "ORD-A-001", company: company._id, branch: branchA._id, user: customer._id, warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ", paymentStatus: "paid", orderStatus: "delivered", currency: "BDT", exchangeRate: 1,
    items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 2, price: 1000, purchaseCost: 600, taxRate: 5, taxAmount: 100, taxInclusive: false }],
    shippingAddress, subtotal: 2000, shippingFee: 60, discount: 0, total: 2060, deliveredAt: new Date(),
  });
  await Order.create({
    orderNumber: "ORD-B-001", company: company._id, branch: branchB._id, user: customer._id, warehouse: warehouseB._id,
    paymentMethod: "COD", paymentStatus: "collected", orderStatus: "delivered", currency: "BDT", exchangeRate: 1,
    items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 1, price: 1000, purchaseCost: 600, taxRate: 5, taxAmount: 50, taxInclusive: false }],
    shippingAddress, subtotal: 1000, shippingFee: 60, discount: 0, total: 1060, deliveredAt: new Date(),
  });
  // A returned order (for return rate).
  await Order.create({
    orderNumber: "ORD-RET-001", company: company._id, branch: branchA._id, user: customer._id, warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ", paymentStatus: "paid", orderStatus: "returned", currency: "BDT", exchangeRate: 1,
    items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 1, price: 1000, purchaseCost: 600, taxRate: 5, taxAmount: 50, taxInclusive: false }],
    shippingAddress, subtotal: 1000, shippingFee: 60, discount: 0, total: 1060, deliveredAt: new Date(),
  });
  // A refund ledger entry (for refund rate).
  const ordA = await Order.findOne({ orderNumber: "ORD-A-001" });
  await FinancialTransaction.create({
    type: "refund", amount: 400, currency: "BDT", exchangeRate: 1, sourceType: "refund",
    sourceId: ordA._id, order: ordA._id,
    warehouse: warehouseA._id, idempotencyKey: "refund:test:001", description: "Refund test",
    occurredAt: new Date(),
  });
});

test.after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("P9-T1: expense approval uses configured L1 threshold for branch managers, accountants, and owners", async () => {
  await getSettingValue(company._id, "approval.expense.L1_MAX", 25000);
  await getSettingValue(company._id, "approval.expense.L2_MAX", 100000);

  const cat = await ExpenseCategory.create({ name: "Utilities", code: "UTIL", isActive: true });
  const businessOwner = await createUser({
    role: "business-owner",
    company: company._id,
    name: "Expense Approver",
  });

  // Tier 1: expense 20000 ≤ L1_MAX → branch-manager can approve.
  const e1 = await expenseService.createExpense({ categoryId: cat._id, category: "Utilities", amount: 20000, date: new Date(), description: "Internet" }, bmA);
  assert.strictEqual(e1.status, "pending-approval");
  assert.strictEqual(String(e1.warehouse), String(warehouseA._id));
  const bmAExpenses = await expenseService.listExpenses({}, bmA);
  const bmBExpenses = await expenseService.listExpenses({}, bmB);
  assert.ok(bmAExpenses.items.some((expense) => String(expense._id) === String(e1._id)));
  assert.ok(!bmBExpenses.items.some((expense) => String(expense._id) === String(e1._id)));
  await assert.rejects(
    expenseService.createExpense({
      category: "Utilities", amount: 10, date: new Date(), warehouse: warehouseB._id,
    }, bmA),
    /Not authorized for the requested region/,
  );
  const a1 = await expenseService.approveExpense(e1._id, bmA, {});
  assert.strictEqual(a1.status, "approved", "BM approves expense ≤ L1_MAX");

  // Expenses above L1_MAX require Business Owner approval.
  await getSettingValue(company._id, "approval.expense.L1_MAX", 25000);
  const e2 = await expenseService.createExpense({ categoryId: cat._id, category: "Utilities", amount: 50000, date: new Date(), description: "Rent" }, bmA);
  await assert.rejects(expenseService.approveExpense(e2._id, bmA, {}), /cannot approve/);
  await assert.rejects(expenseService.approveExpense(e2._id, accountant, {}), /cannot approve/);
  assert.strictEqual((await Expense.findById(e2._id)).status, "pending-approval");
  const a2 = await expenseService.approveExpense(e2._id, businessOwner, {});
  assert.strictEqual(a2.status, "approved", "Business Owner approves expenses above L1_MAX");

  // The legacy L2 setting does not change the L1 owner escalation rule.
  const e3 = await expenseService.createExpense({ categoryId: cat._id, category: "Utilities", amount: 150000, date: new Date(), description: "Equipment" }, bmA);
  await assert.rejects(expenseService.approveExpense(e3._id, accountant, {}), /cannot approve/);
  assert.strictEqual((await Expense.findById(e3._id)).status, "pending-approval");
  await assert.rejects(expenseService.approveExpense(e3._id, admin, {}), /cannot approve/);
  const a3 = await expenseService.approveExpense(e3._id, businessOwner, {});
  assert.strictEqual(a3.status, "approved", "Business Owner approves every expense above L1_MAX");

  // Rejected expense cannot be re-approved.
  const e4 = await expenseService.createExpense({ categoryId: cat._id, category: "Utilities", amount: 1000, date: new Date(), description: "Rejected" }, bmA);
  await expenseService.rejectExpense(e4._id, bmA, { reason: "Not valid" });
  assert.strictEqual((await Expense.findById(e4._id)).status, "rejected");
  await assert.rejects(expenseService.approveExpense(e4._id, bmA, {}), /cannot approve an expense that is rejected/i);

  // Approved expense creates ledger entry exactly once (idempotent).
  const tx = await FinancialTransaction.findOne({ idempotencyKey: `expense:${a1._id}` });
  assert.ok(tx, "expense ledger entry created on approval");
  assert.strictEqual(tx.type, "expense");
  assert.strictEqual(tx.amount, 20000);
});

test("P9-EXPENSE-OWNER: owner sees and approves a pending 100,000 BDT branch expense", async () => {
  const branchManager = await createUser({
    role: "branch-manager",
    company: company._id,
    branch: branchA._id,
    name: "Expense requester",
  });
  const businessOwner = await createUser({
    role: "business-owner",
    company: company._id,
    name: "Company owner",
  });
  await EmployeeAssignment.create({
    employee: branchManager._id,
    role: "branch-manager",
    warehouse: warehouseA._id,
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: admin._id,
  });

  const expense = await expenseService.createExpense({
    category: "Equipment",
    amount: 100000,
    date: new Date(),
    description: "Branch equipment",
  }, branchManager);
  const ownerDashboard = await dashboardService.getStaffDashboard(businessOwner);
  assert.ok(ownerDashboard.kpis.totalRevenue.value > 0, "owner dashboard should include paid company orders");
  assert.ok(ownerDashboard.kpis.totalExpenses.value >= 100000, "owner dashboard should include the pending 100,000 BDT expense");
  assert.ok(ownerDashboard.kpis.pendingExpenses.value >= 1, "owner dashboard should include pending branch expenses");
  assert.ok(ownerDashboard.kpis.employees.value >= 1, "owner dashboard should include company employees");
  assert.strictEqual(ownerDashboard.scope.assignmentRequired, false, "owner dashboard must not require a regional assignment");
  const comprehensiveDashboard = await dashboardService.getComprehensiveDashboard({}, businessOwner);
  assert.ok(comprehensiveDashboard.financial.grossSales > 0, "owner comprehensive dashboard should include paid company orders");
  const ownerWithoutRegion = await createUser({
    role: "business-owner",
    company: company._id,
    name: "Owner without regional assignment",
  });
  const unassignedOwnerExpenses = await expenseService.listExpenses({ status: "pending-approval" }, ownerWithoutRegion);
  assert.ok(unassignedOwnerExpenses.items.some((item) => String(item._id) === String(expense._id)));
  const unassignedOwnerDashboard = await dashboardService.getStaffDashboard(ownerWithoutRegion);
  assert.ok(unassignedOwnerDashboard.kpis.totalRevenue.value > 0);
  assert.strictEqual(unassignedOwnerDashboard.scope.assignmentRequired, false);
  const ownerMissingCompany = await createUser({ role: "business-owner", name: "Owner without company" });
  await assert.rejects(
    expenseService.listExpenses({ status: "pending-approval" }, ownerMissingCompany),
    /not associated with a company/,
  );
  await assert.rejects(
    dashboardService.getStaffDashboard(ownerMissingCompany),
    /not associated with a company/,
  );
  const superAdminDashboard = await dashboardService.getStaffDashboard(admin);
  assert.ok(superAdminDashboard.kpis.totalRevenue.value > 0, "super admin dashboard should include company revenue");
  assert.ok(superAdminDashboard.kpis.totalExpenses.value >= 100000, "super admin dashboard should include company expenses");
  assert.strictEqual(superAdminDashboard.scope.assignmentRequired, false);
  const ownerToken = await loginAs(businessOwner);
  const pendingResponse = await request
    .get("/api/v1/expenses?status=pending-approval")
    .set("Authorization", `Bearer ${ownerToken}`);
  assert.strictEqual(pendingResponse.status, 200, JSON.stringify(pendingResponse.body));
  const pendingExpense = pendingResponse.body.data.items.find((item) => String(item._id) === String(expense._id));
  assert.ok(pendingExpense, "owner should see branch manager's pending company expense");
  assert.strictEqual(pendingExpense.amount, 100000);

  const approvedResponse = await request
    .post(`/api/v1/expenses/${expense._id}/approve`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({});
  assert.strictEqual(approvedResponse.status, 200, JSON.stringify(approvedResponse.body));
  assert.strictEqual(approvedResponse.body.data.status, "approved");
});

test("P9-EXPENSE-SETTINGS: business owner can change the expense L1 setting through settings API", async () => {
  const businessOwner = await createUser({
    role: "business-owner",
    company: company._id,
    name: "Settings owner",
  });
  const ownerToken = await loginAs(businessOwner);
  const setting = await SystemSetting.findOne({
    company: company._id,
    key: "approval.expense.L1_MAX",
    isActive: true,
  });
  assert.ok(setting);

  const response = await request
    .put(`/api/v1/settings/${setting._id}`)
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ value: 75000, type: "number", category: "approval", isActive: true });
  assert.strictEqual(response.status, 200, JSON.stringify(response.body));
  assert.strictEqual(Number((await SystemSetting.findById(setting._id)).value), 75000);
});

test("P9-EXPENSE-BRANCH: branch-only assignment supports workspace and expense creation", async () => {
  const branchOnlyManager = await createUser({
    role: "branch-manager",
    company: company._id,
    name: "Branch-only manager",
  });
  await EmployeeAssignment.create({
    employee: branchOnlyManager._id,
    role: "branch-manager",
    branch: branchA._id,
    company: company._id,
    activeFrom: new Date(),
    isActive: true,
    createdBy: admin._id,
  });

  const workspace = await getWorkspace(branchOnlyManager);
  assert.strictEqual(String(workspace.employee.branch), String(branchA._id));

  const token = await loginAs(branchOnlyManager);
  const response = await request
    .post("/api/v1/expenses")
    .set("Authorization", `Bearer ${token}`)
    .send({
      category: "Utilities",
      amount: 125,
      date: new Date().toISOString(),
      description: "Branch internet",
      branch: workspace.employee.branch,
    });
  assert.strictEqual(response.status, 201, JSON.stringify(response.body));
  const expense = response.body.data;
  assert.strictEqual(String(expense.branch), String(branchA._id));

  const visibleExpenses = await expenseService.listExpenses({}, branchOnlyManager);
  assert.ok(visibleExpenses.items.some((item) => String(item._id) === String(expense._id)));
});

test("P9-T14: posted double-entry journals drive the General Ledger and statements", async () => {
  const cash = await accountingService.createChartOfAccount({
    company: company._id,
    code: `CASH-${Date.now()}`,
    name: "Operating Cash",
    type: "asset",
    currency: "BDT",
  }, accountant);
  const revenue = await accountingService.createChartOfAccount({
    company: company._id,
    code: `SALES-${Date.now()}`,
    name: "Sales Revenue",
    type: "revenue",
    currency: "BDT",
  }, accountant);

  await assert.rejects(
    accountingService.createJournalEntry({
      company: company._id,
      entryNumber: `JE-UNBALANCED-${Date.now()}`,
      description: "Unbalanced journal",
      lines: [{ account: cash._id, debit: 100 }, { account: revenue._id, credit: 99 }],
    }, accountant),
    /balance/i,
  );
  await assert.rejects(
    new JournalEntry({
      company: company._id,
      entryNumber: `JE-INVALID-${Date.now()}`,
      description: "Invalid journal line",
      createdBy: accountant._id,
      lines: [{ account: cash._id, debit: 0, credit: 0 }, { account: revenue._id, debit: 0, credit: 0 }],
    }).validate(),
    /positive debit or credit/i,
  );

  const entryDate = new Date();
  const entry = await accountingService.createJournalEntry({
    company: company._id,
    entryNumber: `JE-VALID-${Date.now()}`,
    entryDate,
    description: "Record a cash sale",
    status: "posted",
    lines: [
      { account: cash._id, debit: 1250.5, credit: 0 },
      { account: revenue._id, debit: 0, credit: 1250.5 },
    ],
  }, accountant);
  assert.equal(entry.status, "draft", "clients cannot bypass journal approval by choosing a status");
  await assert.rejects(accountingService.postJournalEntry(entry._id, accountant), /draft/i);
  await accountingService.submitJournalEntry(entry._id, accountant);
  await assert.rejects(accountingService.approveJournalEntry(entry._id, accountant), /creator cannot approve/i);
  await accountingService.approveJournalEntry(entry._id, admin);
  await accountingService.postJournalEntry(entry._id, accountant);

  const from = new Date(entryDate.getTime() - 1000).toISOString();
  const to = new Date(entryDate.getTime() + 1000).toISOString();
  const [ledger, profitAndLoss, balanceSheet] = await Promise.all([
    accountingService.getGeneralLedger({ account: cash._id, currency: "BDT" }, accountant),
    accountingService.getProfitAndLoss({ company: company._id, from, to }, accountant),
    accountingService.getBalanceSheet({ company: company._id, asOf: to }, accountant),
  ]);
  assert.equal(ledger.closingBalance, 1250.5);
  assert.equal(profitAndLoss.totalRevenue, 1250.5);
  assert.equal(profitAndLoss.totalExpenses, 0);
  assert.equal(profitAndLoss.netProfit, 1250.5);
  assert.equal(balanceSheet.totalAssets, 1250.5);
  assert.equal(balanceSheet.totalLiabilitiesAndEquity, 1250.5);
  assert.equal(balanceSheet.balanced, true);

  await ChartOfAccount.deleteMany({ _id: { $in: [cash._id, revenue._id] } });
});

test("P9-T2: branch manager cannot see another branch's sales (scoped to own warehouse)", async () => {
  const reportA = await financeService.getSalesReport({}, bmA);
  // BM A scoped to warehouse A: only ORD-A-001 (2000 gross).
  assert.strictEqual(reportA.totals.orders, 1, "BM A sees only own branch orders");
  assert.strictEqual(reportA.totals.gross, 2000, "BM A gross sales limited to warehouse A");

  const reportB = await financeService.getSalesReport({}, bmB);
  assert.strictEqual(reportB.totals.orders, 1, "BM B sees only own branch orders");
  assert.strictEqual(reportB.totals.gross, 1000, "BM B gross sales limited to warehouse B");
  const comprehensiveA = await financeService.getComprehensiveFinancialReport({}, bmA);
  assert.strictEqual(comprehensiveA.summary.orderCount, 1, "BM A comprehensive report is warehouse-scoped");
  await assert.rejects(
    financeService.getSalesReport({ warehouse: warehouseB._id }, bmA),
    /Not authorized for this warehouse/
  );
  await assert.rejects(
    financeService.getComprehensiveFinancialReport({ warehouse: warehouseB._id }, bmA),
    /Not authorized for this warehouse/
  );
});

test("P9-T3: accountant can see all finance (company-wide, no warehouse filter)", async () => {
  const report = await financeService.getSalesReport({}, accountant);
  assert.strictEqual(report.totals.orders, 2, "Accountant sees all branches' orders");
  assert.strictEqual(report.totals.gross, 3000, "Accountant gross sales company-wide");

  const comprehensive = await financeService.getComprehensiveFinancialReport({}, accountant);
  assert.strictEqual(comprehensive.summary.orderCount, 2, "Accountant comprehensive report company-wide");
});

test("P9-T4: P&L balances correctly (netProfit = grossProfit − opex; grossProfit = netSales − cogs)", async () => {
  const pnl = await financeService.getComprehensiveFinancialReport({}, accountant);
  const { grossSales, discounts, refunds, netSales, cogs, grossProfit, operatingExpenses, netProfit } = pnl.summary;

  assert.strictEqual(netSales, grossSales - discounts - refunds, "netSales = grossSales − discounts − refunds");
  assert.strictEqual(grossProfit, netSales - cogs, "grossProfit = netSales − cogs");
  assert.strictEqual(netProfit, grossProfit - operatingExpenses, "netProfit = grossProfit − operatingExpenses");
  // P&L is distinct from cash: collectedPayments ≠ netProfit (4 separate figures).
  assert.notStrictEqual(netProfit, pnl.summary.collectedPayments, "Profit ≠ Cash Collection");
});

test("P9-T5: customer LTV report aggregates per customer", async () => {
  const ltv = await financeService.getCustomerLTVReport({}, accountant);
  assert.ok(Array.isArray(ltv.items));
  const customerLTV = ltv.items.find((c) => String(c.customerId) === String(customer._id));
  assert.ok(customerLTV, "customer has an LTV entry");
  assert.ok(customerLTV.ltv > 0, "LTV greater than zero");
  assert.ok(customerLTV.orderCount >= 2, "orderCount reflects delivered+paid orders");
});

test("P9-T6: refund & return rate report", async () => {
  const rate = await financeService.getRefundReturnRateReport({}, accountant);
  assert.ok(rate.grossSales > 0);
  assert.ok(rate.refundAmount > 0, "refund amount captured");
  assert.strictEqual(rate.returnedOrders, 1, "returned orders are included in the return count");
  assert.strictEqual(rate.returnRate, 1 / 3, "return rate uses delivered and returned orders as denominator");
  assert.ok(rate.refundRate >= 0, "refund rate computed");
  assert.strictEqual(rate.netSales, rate.grossSales - rate.refundAmount, "netSales = grossSales − refunds");
});

test("P9-T7: tax report aggregates tax by country config", async () => {
  const tax = await financeService.getTaxReport({}, accountant);
  assert.ok(tax.totalTax >= 0);
  assert.ok(tax.taxableSales >= 0);
  assert.ok(Array.isArray(tax.taxConfigurations));
  assert.strictEqual(tax.totalTax, 150, "tax is summed from delivered order line items");
  assert.strictEqual(tax.taxableSales, 3000, "taxable sales include only taxable line items");
  assert.strictEqual(tax.effectiveTaxRate, tax.taxableSales > 0 ? tax.totalTax / tax.taxableSales : 0);
});

test("P9-T8: inventory valuation report", async () => {
  await Inventory.create({
    product: product._id,
    productVariant: variant._id,
    warehouse: warehouseA._id,
    physicalStock: 3,
    reservedStock: 0,
    inTransitStock: 0,
  });
  const val = await financeService.getInventoryValuationReport({}, accountant);
  assert.ok(val.summary.itemCount >= 1);
  assert.ok(val.summary.inventoryValueAtCost >= 0);
  assert.ok(val.summary.inventoryValueAtRetail >= 0);
  assert.ok(Array.isArray(val.rows));
  if (val.rows.length) {
    assert.strictEqual(val.rows[0].valueAtCost, val.rows[0].availableStock * val.rows[0].purchaseCost);
  }
  const variantRow = val.rows.find((row) => String(row.productVariant) === String(variant._id));
  assert.ok(variantRow, "variant inventory is included");
  assert.strictEqual(variantRow.purchaseCost, variant.purchaseCost);
  assert.strictEqual(variantRow.price, variant.price);
  assert.strictEqual(variantRow.valueAtCost, 3 * variant.purchaseCost);
});

test("P9-T9: stock movement report is paginated", async () => {
  // Seed a stock movement.
  await withTransaction(async (session) => {
    await StockMovement.create([{
      product: product._id, warehouse: warehouseA._id, operation: "stock-adjustment",
      previousQuantity: 100, changedQuantity: 5, newQuantity: 105,
      referenceType: "manual", referenceNumber: "ADJ-001", reason: "Cycle count",
    }], { session });
  });
  const mov = await financeService.getStockMovementReport({}, accountant);
  assert.ok(Array.isArray(mov.items));
  assert.ok(mov.total >= 1);
  assert.ok(mov.page && mov.pages && mov.limit);
  const adjustments = await financeService.getStockMovementReport({ type: "stock-adjustment" }, accountant);
  assert.ok(adjustments.items.length > 0);
  assert.ok(adjustments.items.every((item) => item.operation === "stock-adjustment"));
});

test("P9-T10: dashboard has NO fake metrics (zeros when no data)", async () => {
  // A brand-new employee with no assigned warehouses gets an empty (zeroed) dashboard, not dummy data.
  const emptyUser = await createUser({ role: "branch-manager", company: company._id, name: "Empty BM" });
  const emptyDash = await dashboardService.getComprehensiveDashboard({}, emptyUser);
  assert.ok(emptyDash);
  assert.strictEqual(emptyDash.totals.revenue, 0, "no fake revenue");
  assert.strictEqual(emptyDash.financial.netProfit, 0, "no fake profit");
  assert.strictEqual(emptyDash.inventory.inventoryValueCost, 0, "no fake inventory value");
});

test("P9-T11: audit log is immutable — no edit route exists (attempted edit fails)", async () => {
  const log = await AuditLog.create({ user: admin._id, userName: admin.name, userRole: admin.role, action: "test.action", entity: "Test", entityId: admin._id, changes: { before: 1, after: 2 } });
  // No PUT/PATCH/DELETE route for audit logs → any edit attempt fails (404 = no such route → immutable).
  const res = await request.patch(`/api/v1/audit-logs/${log._id}`).send({ changes: { tampered: true } });
  assert.strictEqual(res.status, 404, "audit log edit route does not exist (append-only)");
  // The original log is unchanged.
  const unchanged = await AuditLog.findById(log._id);
  assert.strictEqual(unchanged.changes.before, 1);
  assert.strictEqual(unchanged.changes.after, 2);
});

test("P9-T12: warehouse performance counts orders, not order lines", async () => {
  await Order.create({
    orderNumber: "ORD-A-MULTI-LINE",
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [
      { product: product._id, name: "Test Product", sku: product.sku, qty: 1, price: 1000, purchaseCost: 600 },
      { product: product._id, name: "Test Product", sku: product.sku, qty: 1, price: 1000, purchaseCost: 600 },
    ],
    shippingAddress,
    subtotal: 2000,
    shippingFee: 60,
    discount: 0,
    total: 2060,
    deliveredAt: new Date(),
  });

  const [report, comprehensive] = await Promise.all([
    financeService.getWarehousePerformance({ warehouse: warehouseA._id }, bmA),
    financeService.getComprehensiveFinancialReport({ warehouse: warehouseA._id }, bmA),
  ]);
  const warehouseReport = report.find((row) => String(row.warehouseId) === String(warehouseA._id));
  const comprehensiveWarehouse = comprehensive.warehousePerformance.find(
    (row) => String(row.warehouseId) === String(warehouseA._id)
  );
  assert.strictEqual(warehouseReport.revenue, comprehensive.summary.netSales);
  assert.strictEqual(warehouseReport.orders, 2);
  assert.strictEqual(warehouseReport.cogs, 2400);
  assert.strictEqual(comprehensiveWarehouse.revenue, comprehensive.summary.netSales);
  assert.strictEqual(comprehensiveWarehouse.orders, 2);
});

test("P9-T13: unpaid delivered orders are excluded from revenue but remain pending COD", async () => {
  const [beforeReport, beforeStats] = await Promise.all([
    dashboardService.getFinancialReport(),
    dashboardService.getAdminStats(),
  ]);
  const beforeProductRevenue = beforeStats.topProducts.find(
    (row) => String(row._id) === String(product._id),
  )?.revenue || 0;
  await Order.create({
    orderNumber: "ORD-UNPAID-DELIVERED",
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "COD",
    paymentStatus: "pending",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: "Test Product", sku: product.sku, qty: 3, price: 9000, purchaseCost: 600 }],
    shippingAddress,
    subtotal: 27000,
    shippingFee: 60,
    discount: 0,
    total: 27060,
    deliveredAt: new Date(),
  });

  const [afterReport, afterStats] = await Promise.all([
    dashboardService.getFinancialReport(),
    dashboardService.getAdminStats(),
  ]);
  assert.equal(afterReport.grossSales, beforeReport.grossSales);
  assert.equal(afterReport.cogs, beforeReport.cogs);
  assert.equal(afterReport.deliveryExpenses, beforeReport.deliveryExpenses);
  assert.equal(afterReport.pendingCODCollection, beforeReport.pendingCODCollection + 27060);
  assert.equal(afterStats.totals.revenue, beforeStats.totals.revenue);
  assert.equal(
    afterStats.topProducts.find((row) => String(row._id) === String(product._id)).revenue,
    beforeProductRevenue,
  );
});

test("Task C metrics: dashboard, orders, reports, finance, and inventory share totals", async () => {
  const now = new Date();
  const from = dhakaDate(new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000));
  const to = dhakaDate(now);
  const metricProduct = await Product.create({
    name: "Metrics Test Product",
    slug: `metrics-test-${Date.now()}`,
    sku: `METRICS-${Date.now()}`,
    brand: brand._id,
    category: category._id,
    company: company._id,
    price: 1000,
    purchaseCost: 900,
    stock: 10,
    isActive: true,
  });
  const metricVariant = await ProductVariant.create({
    name: "Metrics Test Variant",
    sku: `METRICS-VAR-${Date.now()}`,
    product: metricProduct._id,
    price: 950,
    purchaseCost: 700,
    stock: 10,
    isActive: true,
  });
  await Inventory.create({
    product: metricProduct._id,
    productVariant: metricVariant._id,
    warehouse: warehouseA._id,
    physicalStock: 10,
    reservedStock: 1,
    inTransitStock: 1,
  });

  const supplier = await Supplier.create({
    name: "Metrics Supplier",
    companyName: "Metrics Supplier Ltd",
    phone: `+88018${String(Date.now()).slice(-8)}`,
    warehouse: warehouseA._id,
  });
  await PurchaseOrder.create({
    poNumber: `METRICS-PO-${Date.now()}`,
    supplier: supplier._id,
    supplierName: supplier.name,
    destinationWarehouse: warehouseA._id,
    createdBy: admin._id,
    status: "fully-received",
    items: [{
      product: metricProduct._id,
      productVariant: metricVariant._id,
      name: metricProduct.name,
      sku: metricVariant.sku,
      orderedQuantity: 10,
      receivedQuantity: 10,
      unitPurchaseCost: 700,
      lineTotal: 7000,
    }],
    subtotal: 7000,
    totalPurchaseAmount: 7000,
  });

  const paidOrder = await Order.create({
    orderNumber: `METRICS-PAID-${Date.now()}`,
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: metricProduct._id, name: metricProduct.name, sku: metricProduct.sku, qty: 2, price: 1100, purchaseCost: 500 }],
    shippingAddress,
    subtotal: 2200,
    shippingFee: 60,
    discount: 100,
    total: 2160,
    deliveredAt: now,
  });
  await Order.create({
    orderNumber: `METRICS-COD-${Date.now()}`,
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "COD",
    paymentStatus: "pending",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: metricProduct._id, name: metricProduct.name, sku: metricProduct.sku, qty: 1, price: 800, purchaseCost: 400 }],
    shippingAddress,
    subtotal: 800,
    shippingFee: 50,
    discount: 0,
    total: 850,
    deliveredAt: now,
  });
  await FinancialTransaction.create([
    {
      type: "payment_collection",
      amount: 2160,
      currency: "BDT",
      exchangeRate: 1,
      paymentStatus: "verified",
      sourceType: "order",
      sourceId: paidOrder._id,
      order: paidOrder._id,
      warehouse: warehouseA._id,
      idempotencyKey: `metrics:collection:${paidOrder._id}`,
      occurredAt: now,
    },
    {
      type: "refund",
      amount: 200,
      currency: "BDT",
      exchangeRate: 1,
      sourceType: "refund",
      sourceId: paidOrder._id,
      order: paidOrder._id,
      warehouse: warehouseA._id,
      idempotencyKey: `metrics:refund:${paidOrder._id}`,
      occurredAt: now,
    },
  ]);

  const [finance, dashboard, orders, staffReports, financialReport, revenueReport, inventory, inventoryList] = await Promise.all([
    financeService.getComprehensiveFinancialReport({ from, to }, admin),
    dashboardService.getComprehensiveDashboard({ from, to }, admin),
    orderService.listAll({ from, to }, admin, true),
    dashboardService.getStaffReports({ from, to }, admin),
    dashboardService.getFinancialReport(from, to, admin),
    dashboardService.getRevenueReport("monthly", from, to, admin),
    financeService.getInventoryValuationReport({}, admin),
    inventoryService.listInventory({}, admin),
  ]);

  const financialSummaries = [
    finance.summary,
    dashboard.financial,
    orders.summary,
    staffReports,
    financialReport,
    revenueReport.totals,
  ];
  for (const summary of financialSummaries.slice(1)) {
    for (const key of ["grossSales", "discounts", "refunds", "netSales", "cogs", "grossProfit", "collectedPayments", "pendingCODCollection"]) {
      assert.equal(summary[key], finance.summary[key], `${key} is consistent across report APIs`);
    }
  }
  assert.ok(finance.summary.grossSales >= 2200);
  assert.ok(finance.summary.refunds >= 200);
  assert.ok(finance.summary.collectedPayments >= 2160);
  assert.ok(finance.summary.pendingCODCollection >= 850);
  assert.ok(finance.summary.cogs >= 1000);
  assert.notEqual(finance.summary.grossProfit, null);
  assert.equal(dashboard.totals.revenue, finance.summary.netSales);

  assert.equal(dashboard.inventory.inventoryValueCost, inventory.summary.inventoryValueAtCost);
  assert.equal(staffReports.inventoryValueCost, inventory.summary.inventoryValueAtCost);
  assert.equal(inventoryList.summary.inventoryValueAtCost, inventory.summary.inventoryValueAtCost);
  assert.equal(inventory.summary.inventoryValueAtCost, 97700);
});

test("Task C permissions: dashboard omits financial values without finance.view", async () => {
  let response;
  let error;
  await dashboardController.getComprehensiveDashboard(
    { query: {}, user: admin, userPermissions: new Set(["reports.view"]) },
    { json: (body) => { response = body; } },
    (caught) => { error = caught; },
  );
  assert.ifError(error);
  assert.equal(response.data.financial, undefined);
  assert.equal(response.data.totals.revenue, undefined);
  assert.equal(response.data.inventory.inventoryValueCost, undefined);
});

test("P9-T15: campaign ROI uses attributed paid revenue, COGS, and spend", async () => {
  const coupon = await Coupon.create({
    code: `ROI-${Date.now()}`,
    type: "fixed",
    value: 100,
    isActive: true,
  });
  const now = new Date();
  const campaign = await Campaign.create({
    name: "ROI test campaign",
    startDate: new Date(now.getTime() - 60_000),
    endDate: new Date(now.getTime() + 60_000),
    spent: 100,
    coupons: [coupon._id],
    createdBy: admin._id,
  });
  await Order.create({
    orderNumber: `ROI-${Date.now()}`,
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    couponCode: coupon.code,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 1000, purchaseCost: 600 }],
    shippingAddress,
    subtotal: 1000,
    shippingFee: 0,
    discount: 100,
    total: 900,
    deliveredAt: now,
  });

  const result = await campaignService.campaignAnalytics(campaign._id, admin);
  assert.equal(result.ordersGenerated, 1);
  assert.equal(result.revenueGenerated, 900);
  assert.equal(result.costOfGoodsSold, 600);
  assert.equal(result.campaignSpend, 100);
  assert.equal(result.returnOnInvestmentPercent, 200);
});

test("P9-T16: attendance punches and payroll payslips are idempotent and journaled", async () => {
  const employee = await createUser({
    role: "accountant",
    company: company._id,
    name: "Payroll Employee",
    payrollProfile: {
      basicSalary: 50000,
      currency: "BDT",
      allowances: [{ name: "Transport", amount: 5000 }],
      deductions: [{ name: "Tax", amount: 2000 }],
    },
  });
  const checkIn = await hrService.checkIn(employee, { note: "office" });
  assert.ok(checkIn.checkInAt);
  await assert.rejects(hrService.checkIn(employee), /already has a check-in/i);
  const checkOut = await hrService.checkOut(employee, { note: "end of day" });
  assert.ok(checkOut.checkOutAt);
  await assert.rejects(hrService.checkOut(employee), /already checked out/i);

  const period = "2026-10";
  const firstRun = await hrService.generatePayroll({ company: company._id, period }, admin);
  const secondRun = await hrService.generatePayroll({ company: company._id, period }, admin);
  const payslip = firstRun.payslips.find((item) => String(item.employee) === String(employee._id));
  assert.ok(payslip);
  assert.equal(payslip.grossSalary, 55000);
  assert.equal(payslip.totalDeductions, 2000);
  assert.equal(payslip.netSalary, 53000);
  assert.equal(secondRun.payslips.find((item) => String(item.employee) === String(employee._id))._id.toString(), payslip._id.toString());

  const savedPayroll = await Payroll.findById(payslip._id);
  const journal = await JournalEntry.findById(savedPayroll.journalEntry);
  assert.equal(journal.sourceType, "Payroll");
  assert.equal(journal.sourceId.toString(), savedPayroll._id.toString());
  assert.equal(journal.status, "posted");
  assert.equal(journal.totalDebit, 55000);
  assert.equal(journal.totalCredit, 55000);
  assert.equal(await Attendance.countDocuments({ employee: employee._id }), 1);
  assert.equal(await Payroll.countDocuments({ employee: employee._id, period }), 1);
});

test("Task C metrics: missing item cost disables profit instead of showing zero", async () => {
  const now = new Date();
  await Order.create({
    orderNumber: `METRICS-NO-COST-${Date.now()}`,
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: warehouseA._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [{ product: product._id, name: product.name, sku: product.sku, qty: 1, price: 1000, purchaseCost: 0 }],
    shippingAddress,
    subtotal: 1000,
    shippingFee: 0,
    discount: 0,
    total: 1000,
    deliveredAt: now,
  });

  const report = await financeService.getComprehensiveFinancialReport({
    from: dhakaDate(now),
    to: dhakaDate(now),
  }, admin);
  assert.ok(report.summary.costMissingCount > 0);
  assert.match(report.summary.costWarning, /Cost missing/);
  assert.equal(report.summary.grossProfit, null);
  assert.equal(report.summary.netProfit, null);
});

test("Finance revenue sections align, missing costs stay unavailable, and cost backfill is dry-run-first/idempotent", async () => {
  const suffix = Date.now();
  const financeWarehouse = await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: `Finance Parity Warehouse ${suffix}`,
    code: `FP-${suffix}`,
    division: division._id,
    district: district._id,
    address: "Finance parity test",
    isActive: true,
  });
  const estimatedCostProduct = await Product.create({
    name: "Estimated Cost Product",
    slug: `estimated-cost-${suffix}`,
    sku: `EST-COST-${suffix}`,
    brand: brand._id,
    category: category._id,
    company: company._id,
    price: 500,
    purchaseCost: 250,
    stock: 10,
    isActive: true,
  });
  const knownCostProduct = await Product.create({
    name: "Known Cost Product",
    slug: `known-cost-${suffix}`,
    sku: `KNOWN-COST-${suffix}`,
    brand: brand._id,
    category: category._id,
    company: company._id,
    price: 500,
    purchaseCost: 100,
    stock: 10,
    isActive: true,
  });
  const missingCatalogCostProduct = await Product.create({
    name: "Missing Catalog Cost Product",
    slug: `missing-catalog-cost-${suffix}`,
    sku: `MISSING-COST-${suffix}`,
    brand: brand._id,
    category: category._id,
    company: company._id,
    price: 500,
    purchaseCost: 0,
    stock: 10,
    isActive: true,
  });
  const order = await Order.create({
    orderNumber: `FINANCE-PARITY-${suffix}`,
    company: company._id,
    branch: branchA._id,
    user: customer._id,
    warehouse: financeWarehouse._id,
    paymentMethod: "SSLCOMMERZ",
    paymentStatus: "paid",
    orderStatus: "delivered",
    currency: "BDT",
    exchangeRate: 1,
    items: [
      { product: estimatedCostProduct._id, name: estimatedCostProduct.name, sku: estimatedCostProduct.sku, qty: 2, price: 500, purchaseCost: 0 },
      { product: knownCostProduct._id, name: knownCostProduct.name, sku: knownCostProduct.sku, qty: 1, price: 500, purchaseCost: 100 },
    ],
    shippingAddress,
    subtotal: 1500,
    shippingFee: 60,
    discount: 150,
    total: 1410,
    createdAt: new Date("2021-06-15T12:00:00.000Z"),
    deliveredAt: new Date("2021-06-16T12:00:00.000Z"),
  });
  await FinancialTransaction.create({
    type: "refund",
    amount: 50,
    currency: "BDT",
    exchangeRate: 1,
    sourceType: "refund",
    sourceId: order._id,
    order: order._id,
    warehouse: financeWarehouse._id,
    idempotencyKey: `finance-parity-refund:${order._id}`,
    occurredAt: new Date("2022-06-15T12:00:00.000Z"),
  });

  const query = {
    from: "2020-01-01",
    to: "2035-12-31",
    warehouse: financeWarehouse._id,
  };
  const [beforeBackfill, warehouseRows] = await Promise.all([
    financeService.getComprehensiveFinancialReport(query, admin),
    financeService.getWarehousePerformance(query, admin),
  ]);
  const warehouseRow = beforeBackfill.warehousePerformance.find(
    (row) => String(row.warehouseId) === String(financeWarehouse._id)
  );
  const standaloneWarehouseRow = warehouseRows.find(
    (row) => String(row.warehouseId) === String(financeWarehouse._id)
  );
  assert.equal(beforeBackfill.summary.netSales, 1300);
  assert.equal(warehouseRow.revenue, beforeBackfill.summary.netSales);
  assert.equal(standaloneWarehouseRow.revenue, beforeBackfill.summary.netSales);
  assert.ok(Math.abs(beforeBackfill.topProducts.reduce((sum, item) => sum + item.revenue, 0) - beforeBackfill.summary.netSales) < 0.0001);
  assert.ok(Math.abs(beforeBackfill.timeSeries.reduce((sum, item) => sum + item.net, 0) - beforeBackfill.summary.netSales) < 0.0001);

  const productWithoutSnapshot = beforeBackfill.topProducts.find(
    (item) => String(item._id) === String(estimatedCostProduct._id)
  );
  assert.equal(productWithoutSnapshot.grossProfit, null);
  assert.equal(productWithoutSnapshot.margin, null);
  assert.equal(warehouseRow.grossProfit, null);
  assert.equal(beforeBackfill.summary.grossProfit, null);
  assert.ok(beforeBackfill.timeSeries.some((row) => row.costMissingCount > 0));

  const refundOnlyQuery = {
    from: "2022-06-15",
    to: "2022-06-15",
    warehouse: financeWarehouse._id,
  };
  const [refundOnlyPeriod, refundOnlyWarehouseRows] = await Promise.all([
    financeService.getComprehensiveFinancialReport(refundOnlyQuery, admin),
    financeService.getWarehousePerformance(refundOnlyQuery, admin),
  ]);
  const refundOnlyWarehouse = refundOnlyPeriod.warehousePerformance.find(
    (row) => String(row.warehouseId) === String(financeWarehouse._id)
  );
  const refundOnlyStandaloneWarehouse = refundOnlyWarehouseRows.find(
    (row) => String(row.warehouseId) === String(financeWarehouse._id)
  );
  assert.equal(refundOnlyPeriod.summary.grossSales, 0);
  assert.equal(refundOnlyPeriod.summary.refunds, 50);
  assert.equal(refundOnlyPeriod.summary.netSales, -50);
  assert.equal(refundOnlyWarehouse.revenue, refundOnlyPeriod.summary.netSales);
  assert.equal(refundOnlyStandaloneWarehouse.revenue, refundOnlyPeriod.summary.netSales);
  assert.ok(Math.abs(refundOnlyPeriod.topProducts.reduce((sum, item) => sum + item.revenue, 0) + 50) < 0.0001);
  assert.ok(Math.abs(refundOnlyPeriod.timeSeries.reduce((sum, item) => sum + item.net, 0) + 50) < 0.0001);

  const dryRun = await backfillDeliveredOrderCosts({ orderId: order._id });
  assert.equal(dryRun.dryRun, true);
  assert.equal(dryRun.itemsEligible, 1);
  assert.equal((await Order.findById(order._id)).items[0].purchaseCost, 0);

  const applied = await backfillDeliveredOrderCosts({ apply: true, orderId: order._id });
  assert.equal(applied.itemsBackfilled, 1);
  const rerun = await backfillDeliveredOrderCosts({ apply: true, orderId: order._id });
  assert.equal(rerun.itemsMissingCost, 0);
  assert.equal(rerun.itemsBackfilled, 0);

  const savedOrder = await Order.findById(order._id);
  assert.equal(savedOrder.items[0].purchaseCost, 250);
  assert.equal(savedOrder.items[0].costEstimated, true);
  const afterBackfill = await financeService.getComprehensiveFinancialReport(query, admin);
  assert.equal(afterBackfill.summary.costMissingCount, 0);
  assert.equal(afterBackfill.summary.costEstimatedCount, 1);
  assert.match(afterBackfill.summary.costWarning, /Estimated current cost/);
  assert.equal(afterBackfill.summary.grossProfit, 700);
  assert.equal(afterBackfill.timeSeries.reduce((sum, row) => sum + row.cogs, 0), afterBackfill.summary.cogs);

  const productsMissingCost = await productService.getProducts({ missingCost: "true", limit: 100 });
  assert.ok(productsMissingCost.products.some((item) => String(item._id) === String(missingCatalogCostProduct._id)));
  assert.ok(productsMissingCost.products.every((item) => Number(item.purchaseCost) <= 0));
});
