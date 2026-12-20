import SupplierPayment from "../model/SupplierPayment.js";
import Supplier from "../model/Supplier.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

const paySeq = async () => {
  const count = await SupplierPayment.countDocuments();
  return "SPAY-" + String(count + 1).padStart(6, "0");
};

export const listSupplierPayments = async (q = {}) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.purchaseOrder) filter.purchaseOrder = q.purchaseOrder;
  if (q.from || q.to) {
    filter.paymentDate = {};
    if (q.from) filter.paymentDate.$gte = new Date(q.from);
    if (q.to) filter.paymentDate.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SupplierPayment.find(filter).sort({ paymentDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("supplier", "name companyName")
      .populate("purchaseOrder", "poNumber")
      .populate("recordedBy", "name email employeeId"),
    SupplierPayment.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createSupplierPayment = async (body, actor, req = null) => {
  const { supplier, amount, paymentDate, paymentMethod, referenceNumber, notes, purchaseOrder } = body;
  if (!supplier || !amount || !paymentDate) throw new AppError("Supplier, amount and payment date are required", 400);
  const supplierDoc = await Supplier.findById(supplier);
  if (!supplierDoc) throw new AppError("Supplier not found", 404);
  if (purchaseOrder) {
    const po = await PurchaseOrder.findById(purchaseOrder);
    if (!po || String(po.supplier) !== String(supplier)) throw new AppError("Purchase order does not belong to this supplier", 400);
  }
  const payment = await SupplierPayment.create({
    paymentNumber: await paySeq(),
    supplier, supplierName: supplierDoc.name, amount: Number(amount),
    paymentDate, paymentMethod, referenceNumber, notes, purchaseOrder,
    recordedBy: actor._id, recordedByName: actor.name,
  });
  try { await auditLog({ user: actor, action: "supplier-payment.create", entity: "SupplierPayment", entityId: payment._id, changes: { supplier, amount, paymentDate }, req }); } catch { /* ignore */ }
  return payment;
};

export const getSupplierPayment = async (id) => {
  const p = await SupplierPayment.findById(id)
    .populate("supplier", "name companyName")
    .populate("purchaseOrder", "poNumber")
    .populate("recordedBy", "name email employeeId");
  if (!p) throw new AppError("Supplier payment not found", 404);
  return p;
};

export const updateSupplierPayment = async (id, body, actor, req = null) => {
  const p = await SupplierPayment.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!p) throw new AppError("Supplier payment not found", 404);
  try { await auditLog({ user: actor, action: "supplier-payment.update", entity: "SupplierPayment", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return p;
};

export const deleteSupplierPayment = async (id, actor, req = null) => {
  const p = await SupplierPayment.findByIdAndDelete(id);
  if (!p) throw new AppError("Supplier payment not found", 404);
  try { await auditLog({ user: actor, action: "supplier-payment.delete", entity: "SupplierPayment", entityId: id, changes: { paymentNumber: p.paymentNumber }, req }); } catch { /* ignore */ }
  return p;
};

export const supplierPaymentSummary = async (q = {}) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.from || q.to) {
    filter.paymentDate = {};
    if (q.from) filter.paymentDate.$gte = new Date(q.from);
    if (q.to) filter.paymentDate.$lte = new Date(q.to);
  }
  const summary = await SupplierPayment.aggregate([
    { $match: filter },
    { $group: { _id: "$supplier", total: { $sum: "$amount" }, count: { $sum: 1 } } },
    { $lookup: { from: "suppliers", localField: "_id", foreignField: "_id", as: "s" } },
    { $unwind: "$s" },
    { $project: { _id: 0, supplier: "$s.name", total: 1, count: 1 } },
    { $sort: { total: -1 } },
  ]);
  const grandTotal = await SupplierPayment.aggregate([
    { $match: filter },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  return { summary, grandTotal: grandTotal[0] || { total: 0, count: 0 } };
};
