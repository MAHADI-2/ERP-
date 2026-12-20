import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { PDFDocument } = require("pdfkit");
const PurchaseOrder = require("../model/PurchaseOrder.js");
const Supplier = require("../model/Supplier.js");
const Warehouse = require("../model/Warehouse.js");
const Company = require("../model/Company.js");

const money = (n) => Number(n || 0).toLocaleString("en-US");

export const generatePOPdf = async (poId) => {
  const po = await PurchaseOrder.findById(poId)
    .populate("supplier", "name companyName contactPerson phone email businessAddress")
    .populate("destinationWarehouse", "name code address phone email")
    .populate("createdBy", "name email employeeId")
    .populate("approvedBy", "name email employeeId")
    .populate("company", "name legalName tradingName registrationNumber taxId contactEmail contactPhone address country");

  if (!po) throw new Error("Purchase order not found");

  const company = po.company || {};
  const companyName = company.tradingName || company.legalName || company.name || "Company Name";
  const companyAddress = company.address || {};
  const companyAddressStr = [
    companyAddress.street,
    companyAddress.city,
    company.country || "Bangladesh",
  ].filter(Boolean).join(", ");
  const companyPhone = company.contactPhone || "";
  const companyEmail = company.contactEmail || "";
  const companyRegNo = company.registrationNumber || "";
  const companyTaxId = company.taxId || "";

  const doc = new PDFDocument({ size: "A4", margin: 50 });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));

  // Header
  doc.fontSize(20).font("Helvetica-Bold").fillColor("#0a5a3e").text("PURCHASE ORDER", 50, 60, { align: "center" });
  doc.fontSize(11).font("Helvetica-Bold").text(companyName, 50, 85, { align: "center" });
  if (companyAddressStr) {
    doc.fontSize(9).font("Helvetica").text(companyAddressStr, 50, 98, { align: "center" });
  }
  if (companyPhone) {
    doc.fontSize(9).font("Helvetica").text(`Phone: ${companyPhone}`, 50, 110, { align: "center" });
  }
  if (companyEmail) {
    doc.fontSize(9).font("Helvetica").text(`Email: ${companyEmail}`, 50, 122, { align: "center" });
  }
  if (companyRegNo) {
    doc.fontSize(9).font("Helvetica").text(`Reg No: ${companyRegNo}`, 50, 134, { align: "center" });
  }
  if (companyTaxId) {
    doc.fontSize(9).font("Helvetica").text(`Tax ID: ${companyTaxId}`, 50, 146, { align: "center" });
  }

  let y = 165;

  // PO Number and Date
  doc.fontSize(10).font("Helvetica-Bold").text("PO Number:", 50, y);
  doc.fontSize(10).font("Helvetica").text(po.poNumber, 200, y);
  doc.fontSize(10).font("Helvetica-Bold").text("PO Date:", 400, y);
  doc.fontSize(10).font("Helvetica").text(new Date(po.createdAt).toLocaleDateString("en-BD"), 500, y);
  y += 20;

  doc.fontSize(10).font("Helvetica-Bold").text("Status:", 50, y);
  doc.fontSize(10).font("Helvetica").text(po.status, 200, y);
  doc.fontSize(10).font("Helvetica-Bold").text("Payment Terms:", 400, y);
  doc.fontSize(10).font("Helvetica").text(po.paymentTerms || "Net 30", 500, y);
  y += 30;

  // Supplier info
  doc.fontSize(12).font("Helvetica-Bold").text("Supplier:", 50, y);
  y += 15;
  doc.fontSize(10).font("Helvetica").text(po.supplierName || po.supplier?.name || "Unknown", 50, y);
  y += 12;
  doc.text(po.supplier?.companyName || "", 50, y);
  y += 12;
  doc.text(`Contact: ${po.supplier?.contactPerson || ""}`, 50, y);
  y += 12;
  doc.text(`Phone: ${po.supplier?.phone || ""}`, 50, y);
  doc.text(`Email: ${po.supplier?.email || ""}`, 200, y);
  y += 12;
  doc.text(`Address: ${po.supplier?.businessAddress || ""}`, 50, y);
  y += 25;

  // Warehouse info
  doc.fontSize(12).font("Helvetica-Bold").text("Destination Warehouse:", 50, y);
  y += 15;
  doc.fontSize(10).font("Helvetica").text(po.destinationWarehouse?.name || "Unknown", 50, y);
  y += 12;
  doc.text(`Code: ${po.destinationWarehouse?.code || ""}`, 50, y);
  y += 12;
  doc.text(`Address: ${po.destinationWarehouse?.address || ""}`, 50, y);
  y += 25;

  // Items table header
  y += 5;
  doc.fontSize(10).font("Helvetica-Bold").text("Product", 50, y);
  doc.text("SKU", 200, y);
  doc.text("Qty", 280, y);
  doc.text("Unit Cost", 340, y);
  doc.text("Tax", 410, y);
  doc.text("Discount", 470, y);
  doc.text("Line Total", 540, y);
  y += 12;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 8;

  // Items
  for (const item of po.items) {
    doc.fontSize(9).font("Helvetica").text(item.name, 50, y, { width: 140, ellipsis: true });
    doc.text(item.sku || "", 200, y);
    doc.text(item.orderedQuantity || 0, 280, y);
    doc.text(`Tk ${money(item.unitPurchaseCost || 0)}`, 340, y);
    doc.text(`Tk ${money(item.tax || 0)}`, 410, y);
    doc.text(`Tk ${money(item.discount || 0)}`, 470, y);
    doc.text(`Tk ${money(item.lineTotal || 0)}`, 540, y);
    y += 18;
    if (y > 700) {
      doc.addPage();
      y = 60;
    }
  }

  y += 10;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 15;

  // Totals
  const totals = [
    ["Subtotal", po.subtotal],
    ["Tax", po.tax],
    ["Discount", po.discount],
    ["Shipping", po.shippingCost],
    ["Total Amount", po.totalPurchaseAmount],
  ];
  for (const [label, value] of totals) {
    doc.fontSize(10).font("Helvetica-Bold").text(label, 400, y);
    doc.fontSize(10).font("Helvetica").text(`Tk ${money(value)}`, 500, y, { align: "right" });
    y += 16;
  }

  y += 20;
  doc.fontSize(10).font("Helvetica-Bold").text("Expected Delivery Date:", 50, y);
  doc.fontSize(10).font("Helvetica").text(po.expectedDeliveryDate ? new Date(po.expectedDeliveryDate).toLocaleDateString("en-BD") : "Not specified", 250, y);
  y += 25;

  doc.fontSize(10).font("Helvetica-Bold").text("Prepared By:", 50, y);
  doc.fontSize(10).font("Helvetica").text(po.createdByName || po.createdBy?.name || "Unknown", 200, y);
  y += 15;
  doc.fontSize(10).font("Helvetica-Bold").text("Approved By:", 50, y);
  doc.fontSize(10).font("Helvetica").text(po.approvedByName || po.approvedBy?.name || "Not yet approved", 200, y);

  await new Promise((resolve) => doc.end(resolve));
  return Buffer.concat(chunks);
};
