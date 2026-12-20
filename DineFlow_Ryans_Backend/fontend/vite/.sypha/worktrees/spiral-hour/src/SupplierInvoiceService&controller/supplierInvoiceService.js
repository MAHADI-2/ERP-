import SupplierInvoice from "../model/SupplierInvoice.js";
import Supplier from "../model/Supplier.js";
import PurchaseOrder from "../model/PurchaseOrder.js";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import EmployeeTask from "../model/EmployeeTask.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { getSettingValue } from "../utils/systemSettings.js";

const invSeq = async () => {
  const count = await SupplierInvoice.countDocuments();
  return "INV-" + String(count + 1).padStart(6, "0");
};

export const listSupplierInvoices = async (q = {}) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.status) filter.status = q.status;
  if (q.purchaseOrder) filter.purchaseOrder = q.purchaseOrder;
  if (q.grn) filter.grn = q.grn;
  if (q.from || q.to) {
    filter.invoiceDate = {};
    if (q.from) filter.invoiceDate.$gte = new Date(q.from);
    if (q.to) filter.invoiceDate.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SupplierInvoice.find(filter)
      .populate("supplier", "name companyName")
      .populate("purchaseOrder", "poNumber")
      .populate("grn", "grnNumber")
      .populate("createdBy", "name email employeeId")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    SupplierInvoice.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getSupplierInvoice = async (id) => {
  const inv = await SupplierInvoice.findById(id)
    .populate("supplier", "name companyName phone email")
    .populate("purchaseOrder", "poNumber")
    .populate("grn", "grnNumber")
    .populate("createdBy", "name email employeeId");
  if (!inv) throw new AppError("Supplier invoice not found", 404);
  return inv;
};

export const createSupplierInvoice = async (body, actor, req = null) => {
  const { supplier, purchaseOrder, grn, items, invoiceDate, dueDate, paymentTerms, currency, notes, status } = body;
  if (!supplier) throw new AppError("Supplier is required", 400);
  if (!items || !items.length) throw new AppError("At least one item is required", 400);

  const supplierDoc = await Supplier.findById(supplier);
  if (!supplierDoc) throw new AppError("Supplier not found", 404);

  let po = null;
  if (purchaseOrder) {
    po = await PurchaseOrder.findById(purchaseOrder);
    if (!po || String(po.supplier) !== String(supplier)) {
      throw new AppError("Purchase order does not belong to this supplier", 400);
    }
  }

  let grnDoc = null;
  if (grn) {
    grnDoc = await GoodsReceivedNote.findById(grn);
    if (!grnDoc || String(grnDoc.supplier) !== String(supplier)) {
      throw new AppError("GRN does not belong to this supplier", 400);
    }
  }

  // ---- Three-way matching: PO <-> GRN <-> Supplier Invoice ----
  let matchingResult = null;
  let requiresApproval = false;
  let mismatchReasons = [];

  if (po && grnDoc) {
    const qtyTol = await getSettingValue(po.destinationWarehouse || supplierDoc._id, "matching.tolerance.quantityPercent", 5);
    const costTol = await getSettingValue(po.destinationWarehouse || supplierDoc._id, "matching.tolerance.unitCostPercent", 2);
    const totalTol = await getSettingValue(po.destinationWarehouse || supplierDoc._id, "matching.tolerance.totalAmountPercent", 5);
    const requireApproval = await getSettingValue(po.destinationWarehouse || supplierDoc._id, "matching.requireApprovalOnMismatch", true);

    // Build PO item map keyed by product+variant
    const poItemMap = new Map();
    for (const it of po.items) {
      const key = String(it.product) + (it.productVariant ? ":" + String(it.productVariant) : "");
      poItemMap.set(key, {
        orderedQuantity: it.orderedQuantity,
        receivedQuantity: it.receivedQuantity || 0,
        unitPurchaseCost: it.unitPurchaseCost,
        sku: it.sku,
        name: it.name,
      });
    }

    // Build GRN accepted quantity map
    const grnAcceptedMap = new Map();
    for (const it of grnDoc.items) {
      const key = String(it.product) + (it.productVariant ? ":" + String(it.productVariant) : "");
      grnAcceptedMap.set(key, {
        acceptedQuantity: it.acceptedQuantity || 0,
        receivedQuantity: it.receivedQuantity || 0,
        unitPurchaseCost: it.unitPurchaseCost,
      });
    }

    let poSubtotal = 0, invoiceSubtotal = 0;
    const matchedItems = [];

    for (const it of items) {
      const key = String(it.product) + (it.productVariant ? ":" + String(it.productVariant) : "");
      const poEntry = poItemMap.get(key);
      const grnEntry = grnAcceptedMap.get(key);
      const qty = Math.max(parseInt(it.quantity) || 0, 0);
      const cost = Math.max(Number(it.unitCost) || 0, 0);
      const lineTotal = qty * cost + Math.max(Number(it.tax) || 0, 0) - Math.max(Number(it.discount) || 0, 0);

      poSubtotal += poEntry ? poEntry.orderedQuantity * poEntry.unitPurchaseCost : 0;
      invoiceSubtotal += lineTotal;

      const itemMatch = {
        product: it.product,
        productVariant: it.productVariant || null,
        name: it.name || "",
        sku: it.sku || "",
        quantity: qty,
        unitCost: cost,
        lineTotal,
        poOrderedQuantity: poEntry ? poEntry.orderedQuantity : null,
        grnAcceptedQuantity: grnEntry ? grnEntry.acceptedQuantity : null,
        grnReceivedQuantity: grnEntry ? grnEntry.receivedQuantity : null,
        poUnitCost: poEntry ? poEntry.unitPurchaseCost : null,
        grnUnitCost: grnEntry ? grnEntry.unitPurchaseCost : null,
        variances: [],
      };

      // Quantity: invoiced must not exceed GRN accepted
      if (grnEntry && qty > grnEntry.acceptedQuantity) {
        mismatchReasons.push(`Invoiced quantity ${qty} exceeds GRN accepted quantity ${grnEntry.acceptedQuantity} for ${it.name || it.sku}`);
        itemMatch.variances.push(`invoiced_qty_${qty}_exceeds_grn_accepted_${grnEntry.acceptedQuantity}`);
      }

      // Quantity tolerance vs PO ordered
      if (poEntry) {
        const qtyVariancePct = poEntry.orderedQuantity > 0 ? Math.abs((qty - poEntry.orderedQuantity) / poEntry.orderedQuantity) * 100 : 0;
        if (qtyVariancePct > qtyTol) {
          mismatchReasons.push(`Invoiced quantity ${qty} deviates ${qtyVariancePct.toFixed(1)}% from PO ordered ${poEntry.orderedQuantity} for ${it.name || it.sku} (tolerance ${qtyTol}%)`);
          itemMatch.variances.push(`qty_variance_${qtyVariancePct.toFixed(1)}%`);
        }

        // Unit cost tolerance vs PO
        if (poEntry.unitPurchaseCost > 0 && cost > 0) {
          const costVariancePct = Math.abs((cost - poEntry.unitPurchaseCost) / poEntry.unitPurchaseCost) * 100;
          if (costVariancePct > costTol) {
            mismatchReasons.push(`Invoiced unit cost ${cost} deviates ${costVariancePct.toFixed(1)}% from PO cost ${poEntry.unitPurchaseCost} for ${it.name || it.sku} (tolerance ${costTol}%)`);
            itemMatch.variances.push(`cost_variance_${costVariancePct.toFixed(1)}%`);
          }
        }
      }

      matchedItems.push(itemMatch);
    }

    // Total amount tolerance vs PO total
    if (poSubtotal > 0) {
      const totalVariancePct = Math.abs((invoiceSubtotal - poSubtotal) / poSubtotal) * 100;
      if (totalVariancePct > totalTol) {
        mismatchReasons.push(`Invoiced total ${invoiceSubtotal} deviates ${totalVariancePct.toFixed(1)}% from PO subtotal ${poSubtotal} (tolerance ${totalTol}%)`);
      }
    }

    matchingResult = {
      poNumber: po.poNumber,
      grnNumber: grnDoc.grnNumber,
      items: matchedItems,
      poSubtotal,
      invoiceSubtotal,
      totalVariancePct: poSubtotal > 0 ? Math.abs((invoiceSubtotal - poSubtotal) / poSubtotal) * 100 : 0,
      mismatchReasons,
      matched: mismatchReasons.length === 0,
    };

    requiresApproval = requireApproval && mismatchReasons.length > 0;
  }

  let subtotal = 0, tax = 0, discount = 0;
  const validatedItems = [];
  for (const it of items) {
    const qty = Math.max(parseInt(it.quantity) || 0, 0);
    const cost = Math.max(Number(it.unitCost) || 0, 0);
    const t = Math.max(Number(it.tax) || 0, 0);
    const d = Math.max(Number(it.discount) || 0, 0);
    subtotal += qty * cost;
    tax += t;
    discount += d;
    validatedItems.push({
      product: it.product,
      productVariant: it.productVariant || null,
      name: it.name || "",
      sku: it.sku || "",
      quantity: qty,
      unitCost: cost,
      tax: t,
      discount: d,
      lineTotal: qty * cost + t - d,
      receivedQuantity: Math.max(parseInt(it.receivedQuantity) || 0, 0),
    });
  }

  const shippingCost = Math.max(Number(body.shippingCost) || 0, 0);
  const totalAmount = subtotal + tax + shippingCost - discount;

  const invoice = await SupplierInvoice.create({
    invoiceNumber: await invSeq(),
    supplier, supplierName: supplierDoc.name,
    purchaseOrder: po ? po._id : null,
    poNumber: po ? po.poNumber : undefined,
    grn: grnDoc ? grnDoc._id : null,
    grnNumber: grnDoc ? grnDoc.grnNumber : undefined,
    items: validatedItems,
    subtotal, tax, discount, shippingCost, totalAmount,
    amountPaid: 0,
    amountOutstanding: totalAmount,
    invoiceDate: invoiceDate ? new Date(invoiceDate) : new Date(),
    dueDate: dueDate ? new Date(dueDate) : undefined,
    currency: currency || "BDT",
    paymentTerms: paymentTerms || supplierDoc.paymentTerms,
    notes: notes || (matchingResult ? `Three-way matching: ${matchingResult.matched ? "MATCHED" : "MISMATCH - " + matchingResult.mismatchReasons.join("; ")}` : ""),
    status: requiresApproval ? "pending-approval" : (status || "draft"),
    createdBy: actor._id,
    createdByName: actor.name,
    matchingResult: matchingResult || undefined,
    requiresApproval: requiresApproval || false,
  });

  // Create a task for the accountant when there's a mismatch requiring approval
  if (requiresApproval && po && grnDoc) {
    try {
      const accountants = await User.find({ role: "accountant", isBlocked: false, status: "active" }).lean();
      if (accountants.length > 0) {
        const assignee = accountants[0];
        await EmployeeTask.create({
          taskNumber: await (async () => { const c = await EmployeeTask.countDocuments(); return "TASK-" + String(c + 1).padStart(6, "0"); })(),
          title: `Three-way matching mismatch: ${invoice.invoiceNumber}`,
          description: `Invoice ${invoice.invoiceNumber} has matching variances requiring approval: ${mismatchReasons.join("; ")}`,
          taskType: "supplier-invoice-matching",
          assignedTo: assignee._id,
          assignedToName: assignee.name,
          assignedToRole: assignee.role,
          assignedBy: actor._id,
          assignedByName: actor.name,
          company: po.destinationWarehouse ? await (await import("../model/Warehouse.js")).default.findById(po.destinationWarehouse).then(w => w ? w.company : null) : null,
          warehouse: po.destinationWarehouse,
          priority: "high",
          status: "assigned",
          dueDate: new Date(Date.now() + 48 * 60 * 60 * 1000),
          nextAction: "Review and approve or reject the supplier invoice after three-way matching",
          requiresApproval: true,
          approvalThreshold: totalAmount,
          relatedEntity: "SupplierInvoice",
          relatedEntityId: invoice._id,
          relatedEntityNumber: invoice.invoiceNumber,
          notes: JSON.stringify(matchingResult),
          idempotencyKey: `invoice-match:${invoice._id}`,
        });
        try {
          await createNotification(
            {
              user: assignee._id,
              title: `Invoice matching mismatch: ${invoice.invoiceNumber}`,
              message: `Review three-way matching variances for invoice ${invoice.invoiceNumber}`,
              type: "warning",
              relatedId: invoice._id,
              relatedModel: "SupplierInvoice",
              url: `/staff/supplier-invoices/${invoice._id}`,
            },
            actor,
            req
          );
        } catch { /* ignore */ }
      }
    } catch {
      // Task creation failure must not fail invoice creation
    }
  }

  try {
    await auditLog({
      user: actor,
      action: "supplier-invoice.create",
      entity: "SupplierInvoice",
      entityId: invoice._id,
      changes: { invoiceNumber: invoice.invoiceNumber, supplier, total: totalAmount, matchingResult, requiresApproval },
      req,
    });
  } catch {
    /* ignore */
  }

  return invoice;
};

export const updateSupplierInvoice = async (id, body, actor, req = null) => {
  const invoice = await SupplierInvoice.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!invoice) throw new AppError("Supplier invoice not found", 404);
  try { await auditLog({ user: actor, action: "supplier-invoice.update", entity: "SupplierInvoice", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return invoice;
};

export const deleteSupplierInvoice = async (id, actor, req = null) => {
  const invoice = await SupplierInvoice.findByIdAndDelete(id);
  if (!invoice) throw new AppError("Supplier invoice not found", 404);
  try { await auditLog({ user: actor, action: "supplier-invoice.delete", entity: "SupplierInvoice", entityId: id, changes: { invoiceNumber: invoice.invoiceNumber }, req }); } catch { /* ignore */ }
  return invoice;
};

export const recordSupplierInvoicePayment = async (id, { amount, paymentDate, referenceNumber, notes }, actor, req = null) => {
  const invoice = await SupplierInvoice.findById(id);
  if (!invoice) throw new AppError("Supplier invoice not found", 404);

  const amt = Math.max(Number(amount) || 0, 0);
  if (amt <= 0) throw new AppError("Payment amount must be greater than zero", 400);

  invoice.amountPaid = Math.min(invoice.amountPaid + amt, invoice.totalAmount);
  invoice.amountOutstanding = Math.max(invoice.totalAmount - invoice.amountPaid, 0);
  if (invoice.amountOutstanding === 0) {
    invoice.status = "paid";
  } else if (invoice.amountPaid > 0) {
    invoice.status = "partially-paid";
  }
  await invoice.save();

  try { await auditLog({ user: actor, action: "supplier-invoice.payment", entity: "SupplierInvoice", entityId: id, changes: { amountPaid: invoice.amountPaid, amountOutstanding: invoice.amountOutstanding, status: invoice.status }, req }); } catch { /* ignore */ }
  return invoice;
};

export const getSupplierInvoiceSummary = async (q = {}) => {
  const filter = {};
  if (q.supplier) filter.supplier = q.supplier;
  if (q.from || q.to) {
    filter.invoiceDate = {};
    if (q.from) filter.invoiceDate.$gte = new Date(q.from);
    if (q.to) filter.invoiceDate.$lte = new Date(q.to);
  }

  const summary = await SupplierInvoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: "$supplier",
        totalInvoiced: { $sum: "$totalAmount" },
        totalPaid: { $sum: "$amountPaid" },
        totalOutstanding: { $sum: "$amountOutstanding" },
        count: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "suppliers",
        localField: "_id",
        foreignField: "_id",
        as: "s",
      },
    },
    { $unwind: "$s" },
    {
      $project: {
        _id: 0,
        supplier: "$s.name",
        companyName: "$s.companyName",
        totalInvoiced: 1,
        totalPaid: 1,
        totalOutstanding: 1,
        count: 1,
      },
    },
    { $sort: { totalOutstanding: -1 } },
  ]);

  const grandTotal = await SupplierInvoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        totalInvoiced: { $sum: "$totalAmount" },
        totalPaid: { $sum: "$amountPaid" },
        totalOutstanding: { $sum: "$amountOutstanding" },
        count: { $sum: 1 },
      },
    },
  ]);

  return {
    summary,
    grandTotal: grandTotal[0] || { totalInvoiced: 0, totalPaid: 0, totalOutstanding: 0, count: 0 },
  };
};

export const approveSupplierInvoice = async (id, { approvalNote }, actor, req = null) => {
  const invoice = await SupplierInvoice.findById(id);
  if (!invoice) throw new AppError("Supplier invoice not found", 404);
  if (invoice.requiresApproval && invoice.status !== "pending-approval") {
    throw new AppError(`Invoice is not pending approval (status: ${invoice.status})`, 400);
  }
  if (!invoice.requiresApproval && invoice.status !== "draft" && invoice.status !== "sent") {
    throw new AppError(`Cannot approve invoice with status ${invoice.status}`, 400);
  }

  invoice.status = "approved";
  invoice.approvalNote = approvalNote || "";
  invoice.approvedBy = actor._id;
  invoice.approvedByName = actor.name;
  invoice.approvedAt = new Date();
  await invoice.save();

  // Complete the related matching task
  try {
    const task = await EmployeeTask.findOne({ relatedEntity: "SupplierInvoice", relatedEntityId: invoice._id, status: { $nin: ["completed", "rejected", "cancelled"] } });
    if (task) {
      task.status = "completed";
      task.completedAt = new Date();
      task.completedBy = actor._id;
      task.completedByName = actor.name;
      task.history.push({ status: "completed", note: approvalNote || "Invoice approved", actor: actor._id, actorName: actor.name, at: new Date() });
      await task.save();
    }
  } catch { /* ignore */ }

  try {
    await auditLog({ user: actor, action: "supplier-invoice.approve", entity: "SupplierInvoice", entityId: invoice._id, changes: { invoiceNumber: invoice.invoiceNumber, status: "approved", approvalNote }, req });
  } catch { /* ignore */ }

  return invoice;
};

export const rejectSupplierInvoice = async (id, { rejectionReason }, actor, req = null) => {
  const invoice = await SupplierInvoice.findById(id);
  if (!invoice) throw new AppError("Supplier invoice not found", 404);
  if (invoice.requiresApproval && invoice.status !== "pending-approval") {
    throw new AppError(`Invoice is not pending approval (status: ${invoice.status})`, 400);
  }
  if (!rejectionReason) throw new AppError("Rejection reason is required", 400);

  invoice.status = "rejected";
  invoice.rejectionReason = rejectionReason;
  await invoice.save();

  // Reject the related matching task
  try {
    const task = await EmployeeTask.findOne({ relatedEntity: "SupplierInvoice", relatedEntityId: invoice._id, status: { $nin: ["completed", "rejected", "cancelled"] } });
    if (task) {
      task.status = "rejected";
      task.rejectionReason = rejectionReason;
      task.history.push({ status: "rejected", note: rejectionReason, actor: actor._id, actorName: actor.name, at: new Date() });
      await task.save();
    }
  } catch { /* ignore */ }

  try {
    await auditLog({ user: actor, action: "supplier-invoice.reject", entity: "SupplierInvoice", entityId: invoice._id, changes: { invoiceNumber: invoice.invoiceNumber, status: "rejected", rejectionReason }, req });
  } catch { /* ignore */ }

  return invoice;
};
