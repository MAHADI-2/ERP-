import mongoose from "mongoose";
import ChartOfAccount from "../model/ChartOfAccount.js";
import JournalEntry from "../model/JournalEntry.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "./AppError.js";

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const SYSTEM_ACCOUNTS = {
  cash: { code: "SYS-CASH", name: "Cash and Bank", type: "asset" },
  inventory: { code: "SYS-INVENTORY", name: "Inventory", type: "asset" },
  inventoryInTransit: { code: "SYS-INVENTORY-TRANSIT", name: "Inventory in Transit", type: "asset" },
  inventoryShrinkage: { code: "SYS-INVENTORY-SHRINKAGE", name: "Inventory Shrinkage", type: "expense" },
  accountsPayable: { code: "SYS-AP", name: "Accounts Payable", type: "liability" },
  salesRevenue: { code: "SYS-SALES", name: "Sales Revenue", type: "revenue" },
  shippingRevenue: { code: "SYS-SHIPPING-REV", name: "Shipping Revenue", type: "revenue" },
  vatPayable: { code: "SYS-VAT-PAYABLE", name: "VAT Payable", type: "liability" },
  aitPayable: { code: "SYS-AIT-PAYABLE", name: "AIT Payable", type: "liability" },
  costOfGoodsSold: { code: "SYS-COGS", name: "Cost of Goods Sold", type: "expense" },
  salaryExpense: { code: "SYS-SALARY-EXP", name: "Salary Expense", type: "expense" },
  payrollPayable: { code: "SYS-PAYROLL-PAYABLE", name: "Payroll Payable", type: "liability" },
  payrollDeductionsPayable: { code: "SYS-PAYROLL-DEDUCTIONS", name: "Payroll Deductions Payable", type: "liability" },
  employeeAdvancesReceivable: { code: "SYS-EMPLOYEE-ADVANCES", name: "Employee Advances Receivable", type: "asset" },
};

const withSession = (query, session) => session ? query.session(session) : query;

const getSystemAccount = async (company, currency, accountName, session) => {
  const definition = SYSTEM_ACCOUNTS[accountName];
  if (!definition) throw new AppError("Unknown system account mapping", 500);
  const code = `${definition.code}-${currency}`;
  let account = await withSession(
    ChartOfAccount.findOne({ company, code }),
    session,
  );
  if (account) {
    if (account.type !== definition.type || account.currency !== currency || !account.isActive) {
      throw new AppError(`System account ${code} is misconfigured; correct it before posting`, 409);
    }
    return account;
  }

  try {
    const [created] = await ChartOfAccount.create([{
      company,
      code,
      name: definition.name,
      type: definition.type,
      currency,
      isSystem: true,
    }], session ? { session } : {});
    return created;
  } catch (error) {
    if (error?.code !== 11000) throw error;
    account = await withSession(ChartOfAccount.findOne({ company, code }), session);
    if (!account || account.type !== definition.type || account.currency !== currency || !account.isActive) {
      throw new AppError(`System account ${code} could not be initialized`, 409);
    }
    return account;
  }
};

export const postOperationalJournal = async ({
  company,
  currency = "BDT",
  entryNumber,
  entryDate = new Date(),
  description,
  sourceType,
  sourceId,
  sourceEvent,
  actor,
  lines,
  session = null,
}) => {
  if (!company || !mongoose.isValidObjectId(company)) {
    throw new AppError("A valid company is required for operational journal posting", 409);
  }
  if (!sourceType || !sourceId || !sourceEvent || !actor?._id) {
    throw new AppError("Source event and posting actor are required for operational journal posting", 500);
  }
  const normalizedCurrency = String(currency || "BDT").toUpperCase();
  const source = { company, sourceType, sourceId, sourceEvent };
  const existing = await withSession(JournalEntry.findOne(source), session);
  if (existing) return existing;

  const normalizedLines = [];
  for (const line of lines || []) {
    const debit = roundMoney(line.debit || 0);
    const credit = roundMoney(line.credit || 0);
    if (debit === 0 && credit === 0) continue;
    if (debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) {
      throw new AppError("Operational journal lines require exactly one positive debit or credit", 500);
    }
    const account = await getSystemAccount(company, normalizedCurrency, line.account, session);
    normalizedLines.push({
      account: account._id,
      debit,
      credit,
      description: line.description || description,
      referenceType: sourceType,
      referenceId: sourceId,
    });
  }
  const debitCents = normalizedLines.reduce((sum, line) => sum + Math.round(line.debit * 100), 0);
  const creditCents = normalizedLines.reduce((sum, line) => sum + Math.round(line.credit * 100), 0);
  if (normalizedLines.length < 2 || debitCents <= 0 || debitCents !== creditCents) {
    throw new AppError("Operational journal debits and credits must balance to the cent", 500);
  }

  try {
    const [entry] = await JournalEntry.create([{
      ...source,
      entryNumber,
      entryDate,
      currency: normalizedCurrency,
      description,
      lines: normalizedLines,
      totalDebit: debitCents / 100,
      totalCredit: creditCents / 100,
      status: "posted",
      postedBy: actor._id,
      postedAt: entryDate,
      createdBy: actor._id,
      createdByName: actor.name,
    }], session ? { session } : {});
    return entry;
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const duplicate = await withSession(JournalEntry.findOne(source), session);
    if (duplicate) return duplicate;
    throw error;
  }
};

export const postDeliveredOrderJournal = async ({ order, actor, session = null }) => {
  if (!order || order.orderStatus !== "delivered" || !["paid", "collected"].includes(order.paymentStatus)) {
    return null;
  }
  const warehouse = order.company
    ? null
    : await withSession(Warehouse.findById(order.warehouse).select("company"), session);
  const company = order.company || warehouse?.company;
  if (!company) throw new AppError("Cannot post order accounting without a company assignment", 409);

  const items = order.items || [];
  const vatAmount = roundMoney(items
    .filter((item) => item.taxNature !== "AIT")
    .reduce((sum, item) => sum + Number(item.vatTaxAmount ?? item.taxAmount ?? 0), 0));
  const inclusiveVatAmount = roundMoney(items.reduce(
    (sum, item) => sum + (item.taxInclusive ? Number(item.vatTaxAmount ?? item.taxAmount ?? 0) : 0),
    0,
  ));
  const aitCollectedAmount = roundMoney(items.reduce(
    (sum, item) => sum + (item.aitCollectAtCheckout ? Number(item.aitTaxAmount || 0) : 0),
    0,
  ));
  const inclusiveAitAmount = roundMoney(items.reduce(
    (sum, item) => sum + (item.aitTaxInclusive && item.aitCollectAtCheckout ? Number(item.aitTaxAmount || 0) : 0),
    0,
  ));
  const salesRevenue = roundMoney(
    Number(order.subtotal || 0) - Number(order.discount || 0) - inclusiveVatAmount - inclusiveAitAmount,
  );
  const cogs = roundMoney(items.reduce(
    (sum, item) => sum + Number(item.purchaseCost || 0) * Number(item.qty || 0),
    0,
  ));
  const now = order.deliveredAt || new Date();
  return postOperationalJournal({
    company,
    currency: order.currency || "BDT",
    entryNumber: `AUTO-ORDER-${order._id}`,
    entryDate: now,
    description: `Paid delivery and inventory cost for ${order.orderNumber}`,
    sourceType: "Order",
    sourceId: order._id,
    sourceEvent: "paid-delivery",
    actor,
    session,
    lines: [
      { account: "cash", debit: Number(order.total || 0) },
      { account: "salesRevenue", credit: salesRevenue },
      { account: "shippingRevenue", credit: Number(order.shippingFee || 0) },
      { account: "vatPayable", credit: vatAmount },
      { account: "aitPayable", credit: aitCollectedAmount },
      { account: "costOfGoodsSold", debit: cogs },
      { account: "inventory", credit: cogs },
    ],
  });
};

export default { postOperationalJournal, postDeliveredOrderJournal };
