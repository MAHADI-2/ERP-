import Supplier from "../model/Supplier.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import SupplierPayment from "../model/SupplierPayment.js";
import SupplierInvoice from "../model/SupplierInvoice.js";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";

const money = (n) => Number(n || 0);

export const listSuppliers = async (q = {}) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { companyName: { $regex: q.search, $options: "i" } },
      { contactPerson: { $regex: q.search, $options: "i" } },
      { email: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Supplier.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Supplier.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getSupplier = async (id) => {
  const s = await Supplier.findById(id);
  if (!s) throw new AppError("Supplier not found", 404);
  return s;
};

export const createSupplier = async (body, actor, req = null) => {
  const existing = await Supplier.findOne({
    $or: [
      { email: body.email && body.email.toLowerCase() },
      { name: body.name, companyName: body.companyName },
    ].filter(Boolean),
  });
  if (existing) throw new AppError("Supplier with this name/company or email already exists", 409);
  const supplier = await Supplier.create(body);
  try { await auditLog({ user: actor, action: "supplier.create", entity: "Supplier", entityId: supplier._id, changes: body, req }); } catch { /* ignore */ }
  return supplier;
};

export const updateSupplier = async (id, body, actor, req = null) => {
  const supplier = await Supplier.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!supplier) throw new AppError("Supplier not found", 404);
  try { await auditLog({ user: actor, action: "supplier.update", entity: "Supplier", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return supplier;
};

export const deleteSupplier = async (id, actor, req = null) => {
  const poCount = await PurchaseOrder.countDocuments({ supplier: id });
  if (poCount > 0) throw new AppError("Cannot delete supplier with existing purchase orders", 409);
  const supplier = await Supplier.findByIdAndDelete(id);
  if (!supplier) throw new AppError("Supplier not found", 404);
  try { await auditLog({ user: actor, action: "supplier.delete", entity: "Supplier", entityId: id, changes: { name: supplier.name }, req }); } catch { /* ignore */ }
  return supplier;
};

export const supplierPurchaseHistory = async (supplierId) => {
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) throw new AppError("Supplier not found", 404);
  const pos = await PurchaseOrder.find({ supplier: supplierId }).sort({ createdAt: -1 }).populate("items.product", "name sku");
  const payments = await SupplierPayment.find({ supplier: supplierId }).sort({ paymentDate: -1 });
  const grns = await GoodsReceivedNote.find({ supplier: supplierId }).sort({ createdAt: -1 });
  const totalPurchased = pos.reduce((s, p) => s + (p.totalPurchaseAmount || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
  const opening = money(supplier.openingBalance);
  const outstanding = opening + totalPurchased - totalPaid;
  return {
    supplier,
    totalPurchased,
    totalPaid,
    outstanding,
    purchaseOrders: pos,
    payments,
    goodsReceivedNotes: grns,
  };
};

export const recordSupplierPayment = async (body, actor, req = null) => {
  const { supplier, amount, paymentDate, paymentMethod, referenceNumber, notes, purchaseOrder } = body;
  if (!supplier || !amount || !paymentDate) throw new AppError("Supplier, amount and payment date are required", 400);
  const supplierDoc = await Supplier.findById(supplier);
  if (!supplierDoc) throw new AppError("Supplier not found", 404);
  const payment = await SupplierPayment.create({
    supplier, supplierName: supplierDoc.name, amount: Number(amount),
    paymentDate, paymentMethod, referenceNumber, notes, purchaseOrder,
    recordedBy: actor._id, recordedByName: actor.name,
  });
  try { await auditLog({ user: actor, action: "supplier.payment", entity: "SupplierPayment", entityId: payment._id, changes: { supplier, amount, paymentDate }, req }); } catch { /* ignore */ }
  return payment;
};

export const getSupplierOutstanding = async (supplierId) => {
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) throw new AppError("Supplier not found", 404);
  const pos = await PurchaseOrder.find({ supplier: supplierId, status: { $in: ["approved", "sent-to-supplier", "partially-received", "fully-received"] } });
  const payments = await SupplierPayment.find({ supplier: supplierId });
  const invoices = await SupplierInvoice.find({ supplier: supplierId, status: { $in: ["sent", "partially-paid"] } });
  const totalPurchased = pos.reduce((s, p) => s + (p.totalPurchaseAmount || 0), 0);
  const totalInvoiced = invoices.reduce((s, p) => s + (p.amountOutstanding || 0), 0);
  const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
  return {
    supplier,
    openingBalance: money(supplier.openingBalance),
    totalPurchased,
    totalInvoiced,
    totalPaid,
    outstanding: money(supplier.openingBalance) + totalPurchased + totalInvoiced - totalPaid,
  };
};
