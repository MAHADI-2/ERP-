import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const PDFDocument = require("pdfkit");
const OrderModule = await import("../model/Order.js");
const Order = OrderModule.default || OrderModule;

const money = (n) => Number(n || 0).toLocaleString("en-US");
const amount = (n) => `Tk ${money(n)}`;

export const generateVoucherPdf = async (orderId, user) => {
  const order = await Order.findById(orderId);
  if (!order) throw new Error("Order not found");
  if (String(order.user) !== String(user._id)) throw new Error("Not authorized to view this order");

  const doc = new PDFDocument({ size: "A4", margin: 50 });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));

  const headerY = 60;
  doc.fontSize(20).font("Helvetica-Bold").fillColor("#0a5a3e").text("RYAN'S E-COMMERCE", 50, headerY, { align: "center" });
  doc.fontSize(13).font("Helvetica-Bold").text("Order Voucher / Receipt", 50, headerY + 25, { align: "center" });

  let y = headerY + 60;
  const col1 = 50;
  const col2 = 300;

  const row = (label, value, x1 = col1, x2 = col2) => {
    doc.fontSize(10).font("Helvetica-Bold").text(label, x1, y);
    doc.fontSize(10).font("Helvetica").text(value, x2, y);
    y += 18;
  };

  row("Order No:", order.orderNumber);
  row("Order Date:", new Date(order.createdAt).toLocaleDateString("en-BD"));
  row("Order Status:", order.orderStatus);
  row("Payment Method:", order.paymentMethod);
  row("Payment Status:", order.paymentStatus);
  if (order.tranId) row("Transaction ID:", order.tranId);
  y += 10;

  doc.fontSize(10).font("Helvetica-Bold").text("Customer", col1, y); y += 14;
  doc.fontSize(10).font("Helvetica").text(order.shippingAddress.name || "", col1, y);
  doc.fontSize(10).font("Helvetica-Bold").text("Phone:", col2, y);
  doc.fontSize(10).font("Helvetica").text(order.shippingAddress.phone || "", col2 + 45, y);
  y += 14;
  doc.fontSize(10).font("Helvetica").text(order.shippingAddress.email || "", col1, y);
  y += 14;
  doc.fontSize(10).font("Helvetica").text(`${order.shippingAddress.address}, ${order.shippingAddress.district || order.shippingAddress.city}, ${order.shippingAddress.division || order.shippingAddress.area}`, col1, y);
  y += 20;

  doc.fontSize(10).font("Helvetica-Bold").text("Items", col1, y); y += 16;
  doc.fontSize(9).font("Helvetica-Bold").text("Product", col1, y);
  doc.text("Qty", 320, y);
  doc.text("Unit Price", 380, y);
  doc.text("Amount", 450, y);
  y += 12;
  doc.moveTo(col1, y).lineTo(550, y).stroke(); y += 6;
  for (const item of order.items) {
    doc.fontSize(9).font("Helvetica").text(item.name, col1, y, { width: 170, ellipsis: true });
    doc.text(item.qty, 320, y);
    doc.text(amount(item.price), 380, y);
    doc.text(amount(item.price * item.qty), 450, y);
    y += 18;
  }
  y += 10;

  const totals = [
    ["Subtotal", order.subtotal],
    ["Discount", order.discount],
    ["Delivery Charge", order.shippingFee],
    ["Total", order.total],
  ];
  for (const [label, value] of totals) {
    doc.fontSize(10).font(label === "Total" ? "Helvetica-Bold" : "Helvetica").text(label, col1, y);
    doc.fontSize(10).font(label === "Total" ? "Helvetica-Bold" : "Helvetica").text(amount(value), 450, y);
    y += 16;
  }
  y += 10;
  doc.moveTo(col1, y).lineTo(550, y).stroke(); y += 14;

  doc.fontSize(9).font("Helvetica").text(`Payment: ${order.paymentMethod} · ${order.paymentStatus}`, col1, y);
  y += 12;
  if (order.paymentMethod === "COD") {
    doc.text(`COD Collected: ${order.codPaymentCollected ? "Yes" : "Pending"}`, col1, y);
    y += 12;
  }
  y += 10;
  doc.fontSize(10).font("Helvetica-Bold").fillColor("#0a5a3e").text("Thank you for your business!", col1, y);

  const pdfBytesPromise = new Promise((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.end();
  const pdfBytes = await pdfBytesPromise;
  return pdfBytes;
};
