import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import CommercialDocument from "../model/CommercialDocument.js";
import Product from "../model/Product.js";
import { createOrder } from "../OrderService&controller/orderService.js";
import { updateStatus } from "../OrderService&controller/orderService.js";
import PaymentTransaction from "../model/PaymentTransaction.js";
import { withRequiredTransaction } from "../utils/transaction.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";

const nextNumber = async (type, session = null) => {
  const prefix = type === "quotation" ? "QT" : "INV";
  const countQuery = CommercialDocument.countDocuments({ documentType: type });
  const count = await (session ? countQuery.session(session) : countQuery);
  return `${prefix}-${new Date().getUTCFullYear()}-${String(count + 1).padStart(6, "0")}`;
};

const companyFor = (actor) => actor.company;

export const createDocument = async (body, actor, req = null) => withRequiredTransaction(async (session) => {
  const documentType = body.documentType;
  if (!["quotation", "direct-invoice"].includes(documentType)) throw new AppError("Invalid document type", 400);
  const company = companyFor(actor);
  if (!company) throw new AppError("Company scope is required", 403);
  if (body.idempotencyKey) {
    const existing = await CommercialDocument.findOne({ company, idempotencyKey: body.idempotencyKey }).session(session);
    if (existing) return existing;
  }
  if (!Array.isArray(body.items) || body.items.length === 0) throw new AppError("At least one item is required", 400);

  const items = [];
  let subtotal = 0;
  for (const line of body.items) {
    const product = await Product.findById(line.product).session(session);
    if (!product) throw new AppError(`Product ${line.product} not found`, 404);
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new AppError("Quantity must be a positive integer", 400);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new AppError("Unit price must be zero or greater", 400);
    const discount = Number(line.discount || 0);
    const taxAmount = Number(line.taxAmount || 0);
    const lineTotal = Math.max(0, quantity * unitPrice - discount + taxAmount);
    subtotal += quantity * unitPrice;
    items.push({
      product: product._id,
      productVariant: line.productVariant || undefined,
      name: product.name,
      sku: line.sku || product.sku,
      quantity,
      unitPrice,
      discount,
      taxAmount,
      serialNumbers: Array.isArray(line.serialNumbers) ? line.serialNumbers : [],
      batchNumber: line.batchNumber || undefined,
      lineTotal,
    });
  }
  const discount = Number(body.discount || 0);
  const taxAmount = items.reduce((sum, item) => sum + Number(item.taxAmount || 0), 0);
  const total = Math.max(0, subtotal - discount + taxAmount);
  const [document] = await CommercialDocument.create([{
    documentType,
    documentNumber: body.documentNumber || await nextNumber(documentType),
    company,
    branch: body.branch || actor.branch || undefined,
    warehouse: body.warehouse || undefined,
    customer: body.customer || undefined,
    customerSnapshot: body.customerSnapshot,
    items,
    currency: body.currency || "BDT",
    subtotal,
    discount,
    taxAmount,
    total,
    status: documentType === "quotation" ? "draft" : "issued",
    validUntil: body.validUntil ? new Date(body.validUntil) : undefined,
    paymentStatus: body.paymentStatus || "pending",
    paidAmount: Number(body.paidAmount || 0),
    notes: body.notes,
    createdBy: actor._id,
    idempotencyKey: body.idempotencyKey || undefined,
  }], { session });

  if (documentType === "direct-invoice") {
    if (!body.shippingAddress) throw new AppError("Shipping address is required for direct billing", 400);
    let order;
    try {
      order = await createOrder(body.customer || null, {
        items: items.map((item) => ({ product: item.product, productVariant: item.productVariant, qty: item.quantity, price: item.unitPrice })),
        shippingAddress: body.shippingAddress,
        paymentMethod: body.paymentMethod || "COD",
        currency: document.currency,
        idempotencyKey: body.orderIdempotencyKey || `direct-invoice:${document._id}`,
        note: body.notes,
      }, req, { session });
    } catch (error) {
      await CommercialDocument.deleteOne({ _id: document._id }, { session });
      throw error;
    }
    document.convertedOrder = order._id;
    if (body.immediatePayment === true || Number(body.paidAmount || 0) >= document.total) {
      order.paymentStatus = "paid";
      order.paidAmount = document.total;
      await order.save({ session });
      await PaymentTransaction.updateOne({ order: order._id }, { $set: { status: "captured", amount: document.total } }, { session });
      const payment = await PaymentTransaction.findOne({ order: order._id }).session(session);
      if (payment) {
        await postOperationalJournal({
          company,
          currency: document.currency || "BDT",
          entryNumber: `AUTO-INVOICE-PAYMENT-${payment._id}`,
          description: `Captured payment for direct invoice ${document.documentNumber}`,
          sourceType: "PaymentTransaction",
          sourceId: payment._id,
          sourceEvent: "captured",
          actor,
          session,
          lines: [
            { account: "cash", debit: document.total, description: "Direct invoice payment capture" },
            { account: "salesRevenue", credit: document.total, description: "Direct invoice revenue" },
          ],
        });
      }
    }
    await document.save({ session });
  }
  return document;
});

export const listDocuments = (actor, query = {}) => CommercialDocument.find({
  company: companyFor(actor),
  ...(query.documentType ? { documentType: query.documentType } : {}),
  ...(query.status ? { status: query.status } : {}),
}).sort({ createdAt: -1 }).limit(200);

export const getDocument = async (actor, id, session = null) => {
  const query = CommercialDocument.findOne({ _id: id, company: companyFor(actor) });
  const document = await (session ? query.session(session) : query);
  if (!document) throw new AppError("Commercial document not found", 404);
  return document;
};

export const updateDocumentStatus = async (actor, id, status, req = null) => withRequiredTransaction(async (session) => {
  const allowed = ["draft", "sent", "accepted", "rejected", "expired", "converted", "issued", "paid", "partial", "cancelled"];
  if (!allowed.includes(status)) throw new AppError("Invalid document status", 400);
  const document = await getDocument(actor, id, session);
  if (document.convertedOrder && ["converted"].includes(status)) return document;
  if (document.documentType === "quotation" && status === "accepted" && document.validUntil && document.validUntil < new Date()) {
    throw new AppError("Quotation has expired", 409);
  }
  if (document.documentType === "quotation" && status === "converted") {
    if (document.convertedOrder) return document;
    if (document.status !== "accepted") throw new AppError("Quotation must be accepted before conversion", 409);
    if (!document.customer) throw new AppError("Quotation conversion requires a customer", 400);
    if (!req?.body?.shippingAddress) throw new AppError("Shipping address is required for quotation conversion", 400);
    const order = await createOrder(document.customer, {
      items: document.items.map((item) => ({ product: item.product, productVariant: item.productVariant, qty: item.quantity, price: item.unitPrice })),
      shippingAddress: req.body.shippingAddress,
      paymentMethod: req.body.paymentMethod || "COD",
      currency: document.currency,
      idempotencyKey: `quotation:${document._id}`,
      note: req.body.notes || document.notes,
    }, req, { session, quotationDocument: document._id });
    document.convertedOrder = order._id;
  }
  document.status = status;
  await document.save({ session });
  return document;
});

export const reviseDocument = async (actor, id, body) => withRequiredTransaction(async (session) => {
  const document = await getDocument(actor, id, session);
  if (document.documentType !== "quotation") throw new AppError("Only quotations support revisions", 400);
  if (["converted", "cancelled"].includes(document.status)) throw new AppError(`Cannot revise ${document.status} quotation`, 409);
  document.revisions.push({
    revisionNumber: document.revisions.length + 1,
    snapshot: document.toObject(),
    changedBy: actor._id,
  });
  if (Array.isArray(body.items) && body.items.length > 0) {
    let subtotal = 0;
    document.items = body.items.map((line) => {
      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);
      const discount = Number(line.discount || 0);
      const taxAmount = Number(line.taxAmount || 0);
      const lineTotal = Math.max(0, quantity * unitPrice - discount + taxAmount);
      subtotal += quantity * unitPrice;
      return { ...line, quantity, unitPrice, discount, taxAmount, lineTotal };
    });
    document.subtotal = subtotal;
  }
  if (body.validUntil) document.validUntil = new Date(body.validUntil);
  if (body.notes !== undefined) document.notes = body.notes;
  document.status = "draft";
  await document.save({ session });
  return document;
});
