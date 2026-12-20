import WholesalePricing from "../model/WholesalePricing.js";
import CustomerGroup from "../model/CustomerGroup.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import User from "../model/User.js";
import Order from "../model/Order.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";
import { postDeliveredOrderJournal } from "../utils/operationalJournalPosting.js";

const isValidDate = (value) => !value || Number.isFinite(new Date(value).getTime());
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const assertCompanyAccess = (company, actor) => {
  if (!actor || actor.role === "admin") return;
  if (!actor.company || String(actor.company) !== String(company)) throw new AppError("Not authorized for this company", 403);
};

const scopedFilter = (q, actor) => {
  const filter = {};
  if (actor && actor.role !== "admin") {
    if (!actor.company) throw new AppError("Company assignment is required", 403);
    if (q.company && String(q.company) !== String(actor.company)) throw new AppError("Not authorized for this company", 403);
    filter.company = actor.company;
  } else if (q.company) {
    filter.company = q.company;
  }
  return filter;
};

const allowedFields = [
  "company", "customerGroup", "customer", "product", "productVariant",
  "price", "currency", "minimumOrderQuantity", "validFrom", "validTo", "isActive",
];

const cleanRule = (body, { includeCompany = true } = {}) => Object.fromEntries(
  allowedFields.filter((field) => body[field] !== undefined && (includeCompany || field !== "company"))
    .map((field) => [field, body[field]]),
);

const validateRule = async (input, { session = null, existingId = null } = {}) => {
  const { company, product, productVariant, customerGroup, customer, price, minimumOrderQuantity, validFrom, validTo } = input;
  if (!company || !product) throw new AppError("Company and product are required", 400);
  if (Boolean(customerGroup) === Boolean(customer)) {
    throw new AppError("Set exactly one target: customerGroup or customer", 400);
  }
  const numericPrice = Number(price);
  const minQty = Number(minimumOrderQuantity ?? 1);
  if (!Number.isFinite(numericPrice) || numericPrice < 0) throw new AppError("Price must be a non-negative number", 400);
  if (!Number.isSafeInteger(minQty) || minQty < 1) throw new AppError("Minimum order quantity must be a positive whole number", 400);
  if (!isValidDate(validFrom) || !isValidDate(validTo) || (validFrom && validTo && new Date(validFrom) > new Date(validTo))) {
    throw new AppError("Wholesale price validity dates are invalid", 400);
  }

  let productQuery = Product.findOne({ _id: product, company });
  if (session) productQuery = productQuery.session(session);
  if (!await productQuery) throw new AppError("Product not found in the selected company", 404);

  if (productVariant) {
    let variantQuery = ProductVariant.findOne({ _id: productVariant, product });
    if (session) variantQuery = variantQuery.session(session);
    if (!await variantQuery) throw new AppError("Product variant does not belong to the selected product", 400);
  }
  if (customerGroup) {
    let groupQuery = CustomerGroup.findOne({ _id: customerGroup, company, isActive: true });
    if (session) groupQuery = groupQuery.session(session);
    if (!await groupQuery) throw new AppError("Customer group not found in the selected company", 404);
  }
  if (customer) {
    let customerQuery = User.findOne({ _id: customer, role: "user", company });
    if (session) customerQuery = customerQuery.session(session);
    if (!await customerQuery) throw new AppError("Customer not found in the selected company", 404);
  }
  return {
    ...input,
    price: roundMoney(numericPrice),
    currency: String(input.currency || "BDT").toUpperCase(),
    minimumOrderQuantity: minQty,
    customerGroup: customerGroup || undefined,
    customer: customer || undefined,
    productVariant: productVariant || undefined,
    validFrom: validFrom || undefined,
    validTo: validTo || undefined,
    ...(existingId ? { _id: { $ne: existingId } } : {}),
  };
};

export const listWholesalePricing = async (q = {}, actor = null) => {
  const filter = scopedFilter(q, actor);
  if (q.customerGroup) filter.customerGroup = q.customerGroup;
  if (q.customer) filter.customer = q.customer;
  if (q.product) filter.product = q.product;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(parseInt(q.limit, 10) || 20, 100);
  const [items, total] = await Promise.all([
    WholesalePricing.find(filter).populate("company", "name code").populate("customerGroup", "name code tier").populate("customer", "name email").populate("product", "name sku").populate("productVariant", "name sku").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    WholesalePricing.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createWholesalePricing = async (body, actor, req = null) => {
  const input = cleanRule(body);
  assertCompanyAccess(input.company, actor);
  const validated = await validateRule(input);
  try {
    const pricing = await WholesalePricing.create(validated);
    await auditLog({ user: actor, action: "wholesale-pricing.create", entity: "WholesalePricing", entityId: pricing._id, changes: { company: pricing.company, product: pricing.product, customerGroup: pricing.customerGroup, customer: pricing.customer, price: pricing.price, currency: pricing.currency }, req });
    return pricing;
  } catch (error) {
    if (error?.code === 11000) throw new AppError("A price rule already exists for this target, product, and currency", 409);
    throw error;
  }
};

export const updateWholesalePricing = async (id, body, actor, req = null) => {
  const current = await WholesalePricing.findById(id);
  if (!current) throw new AppError("Wholesale pricing not found", 404);
  assertCompanyAccess(current.company, actor);
  const changes = cleanRule(body, { includeCompany: false });
  const merged = { ...current.toObject(), ...changes };
  const validated = await validateRule(merged, { existingId: current._id });
  delete validated._id;
  try {
    const pricing = await WholesalePricing.findOneAndUpdate(
      { _id: id, company: current.company },
      { $set: validated },
      { returnDocument: "after", runValidators: true },
    );
    if (!pricing) throw new AppError("Wholesale pricing not found", 404);
    await auditLog({ user: actor, action: "wholesale-pricing.update", entity: "WholesalePricing", entityId: id, changes, req });
    return pricing;
  } catch (error) {
    if (error?.code === 11000) throw new AppError("A price rule already exists for this target, product, and currency", 409);
    throw error;
  }
};

export const deleteWholesalePricing = async (id, actor, req = null) => {
  const current = await WholesalePricing.findById(id);
  if (!current) throw new AppError("Wholesale pricing not found", 404);
  assertCompanyAccess(current.company, actor);
  await current.deleteOne();
  await auditLog({ user: actor, action: "wholesale-pricing.delete", entity: "WholesalePricing", entityId: id, changes: { product: current.product }, req });
  return current;
};

export const resolveWholesalePrice = async ({
  company,
  customer,
  customerGroup,
  product,
  productVariant = null,
  quantity,
  currency = "BDT",
  session = null,
}) => {
  if (!company || !product || (!customer && !customerGroup) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) return null;
  const now = new Date();
  const filter = {
    company,
    product,
    isActive: true,
    currency: String(currency).toUpperCase(),
    minimumOrderQuantity: { $lte: Number(quantity) },
    $and: [
      { $or: [{ validFrom: null }, { validFrom: { $exists: false } }, { validFrom: { $lte: now } }] },
      { $or: [{ validTo: null }, { validTo: { $exists: false } }, { validTo: { $gte: now } }] },
      { $or: [{ productVariant: productVariant || null }, { productVariant: { $exists: false } }] },
      { $or: [
        ...(customer ? [{ customer }] : []),
        ...(customerGroup ? [{ customerGroup }] : []),
      ] },
    ],
  };
  let query = WholesalePricing.find(filter).lean();
  if (session) query = query.session(session);
  const candidates = await query;
  candidates.sort((left, right) => {
    const priority = (rule) => [
      customer && String(rule.customer) === String(customer) ? 2 : 1,
      productVariant && String(rule.productVariant) === String(productVariant) ? 1 : 0,
      Number(rule.minimumOrderQuantity) || 1,
      rule.validFrom ? new Date(rule.validFrom).getTime() : 0,
    ];
    const a = priority(left);
    const b = priority(right);
    return b[0] - a[0] || b[1] - a[1] || b[2] - a[2] || b[3] - a[3];
  });
  return candidates[0] || null;
};

export const setCustomerCreditProfile = async (customerId, body, actor, req = null) => {
  const customer = await User.findOne({ _id: customerId, role: "user" });
  if (!customer) throw new AppError("Customer not found", 404);
  assertCompanyAccess(customer.company, actor);

  const creditLimit = body.creditLimit === undefined ? customer.creditLimit : Number(body.creditLimit);
  const creditEnabled = body.creditEnabled === undefined ? customer.creditEnabled : Boolean(body.creditEnabled);
  const groupId = body.customerGroup === undefined ? customer.customerGroup : body.customerGroup;
  if (!Number.isFinite(creditLimit) || creditLimit < 0) throw new AppError("Credit limit must be a non-negative number", 400);
  if (creditLimit < (Number(customer.creditExposure) || 0)) throw new AppError("Credit limit cannot be lower than the customer's current exposure", 409);

  let group = null;
  if (groupId) {
    group = await CustomerGroup.findOne({ _id: groupId, company: customer.company, isActive: true });
    if (!group) throw new AppError("Customer group not found in the customer's company", 404);
  }
  if (creditEnabled && (!group || !group.isWholesale)) {
    throw new AppError("Credit terms are available only to customers in an active wholesale group", 400);
  }

  customer.customerGroup = group?._id || undefined;
  customer.creditEnabled = creditEnabled;
  customer.creditLimit = roundMoney(creditLimit);
  await customer.save();
  await auditLog({ user: actor, action: "customer.credit-profile.update", entity: "User", entityId: customer._id, changes: { customerGroup: customer.customerGroup, creditEnabled, creditLimit: customer.creditLimit }, req });
  return customer;
};

export const recordCustomerCreditPayment = async (orderId, body, actor, req = null) => {
  const { idempotencyKey, method = "bank-transfer", referenceNumber } = body;
  if (!idempotencyKey || String(idempotencyKey).trim().length > 200) {
    throw new AppError("A valid idempotencyKey is required", 400);
  }
  const validMethods = new Set(["cash", "bank-transfer", "mobile-banking", "check", "other"]);
  if (!validMethods.has(method)) throw new AppError("Unsupported customer payment method", 400);
  const amount = roundMoney(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError("Payment amount must be greater than zero", 400);

  try {
    const result = await withTransaction(async (session) => {
      const duplicate = await FinancialTransaction.findOne({ idempotencyKey }).session(session);
      if (duplicate) {
        if (String(duplicate.order) !== String(orderId) || duplicate.type !== "customer_payment" || Number(duplicate.amount) !== amount) {
          throw new AppError("Idempotency key was already used for a different payment", 409);
        }
        return Order.findById(orderId).session(session);
      }

      const order = await Order.findById(orderId).session(session);
      if (!order) throw new AppError("Credit order not found", 404);
      assertCompanyAccess(order.company, actor);
      if (order.paymentMethod !== "CREDIT" || order.orderStatus !== "delivered" || order.paymentStatus !== "pending") {
        throw new AppError("Only delivered, outstanding credit orders can be settled", 409);
      }
      const outstanding = roundMoney(order.total - (Number(order.paidAmount) || 0));
      if (amount > outstanding) throw new AppError(`Payment exceeds the outstanding balance of ${outstanding}`, 400);
      const customer = await User.findOneAndUpdate(
        { _id: order.user, creditExposure: { $gte: amount } },
        { $inc: { creditExposure: -amount } },
        { returnDocument: "after", session },
      );
      if (!customer) throw new AppError("Customer credit exposure is inconsistent; reconciliation is required", 409);

      order.paidAmount = roundMoney((Number(order.paidAmount) || 0) + amount);
      if (order.paidAmount >= order.total) order.paymentStatus = "paid";
      await order.save({ session });
      if (order.paymentStatus === "paid") {
        await postDeliveredOrderJournal({ order, actor, session });
      }
      await FinancialTransaction.create([{
        type: "customer_payment",
        amount,
        currency: order.currency || "BDT",
        paymentMethod: method,
        paymentStatus: "verified",
        sourceType: "customer-credit-payment",
        sourceId: order._id,
        order: order._id,
        customer: order.user,
        idempotencyKey: String(idempotencyKey).trim(),
        description: `Credit invoice payment for ${order.orderNumber}`,
        referenceNumber,
        verifiedBy: actor._id,
        verifiedAt: new Date(),
      }], { session });
      return order;
    });
    await auditLog({ user: actor, action: "customer.credit-payment.record", entity: "Order", entityId: result._id, changes: { amount, idempotencyKey }, req });
    return result;
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = await FinancialTransaction.findOne({ idempotencyKey: String(idempotencyKey).trim() });
      if (duplicate && String(duplicate.order) === String(orderId) && Number(duplicate.amount) === amount) {
        return Order.findById(orderId);
      }
      throw new AppError("Idempotency key was already used for a different payment", 409);
    }
    throw error;
  }
};
