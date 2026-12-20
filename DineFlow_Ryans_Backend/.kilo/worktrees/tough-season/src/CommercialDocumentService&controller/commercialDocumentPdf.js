import PDFDocument from "pdfkit";
import CommercialDocument from "../../src/model/CommercialDocument.js";
import AppError from "../../src/utils/AppError.js";
import catchAsync from "../../src/utils/catchAsync.js";

export const downloadCommercialDocumentPdf = catchAsync(async (req, res) => {
  const document = await CommercialDocument.findOne({ _id: req.params.id, company: req.user.company });
  if (!document) throw new AppError("Commercial document not found", 404);
  const pdf = new PDFDocument({ size: "A4", margin: 50 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${document.documentNumber}.pdf"`);
  pdf.pipe(res);
  pdf.fontSize(18).text(document.documentType === "quotation" ? "QUOTATION" : "DIRECT INVOICE", { align: "center" });
  pdf.moveDown();
  pdf.fontSize(11).text(`Document: ${document.documentNumber}`);
  pdf.text(`Status: ${document.status}`);
  pdf.text(`Customer: ${document.customerSnapshot?.name || ""}`);
  pdf.text(`Phone: ${document.customerSnapshot?.phone || ""}`);
  pdf.moveDown();
  for (const item of document.items) {
    pdf.text(`${item.name}  x${item.quantity}  @ ${item.unitPrice}  = ${item.lineTotal}`);
  }
  pdf.moveDown();
  pdf.text(`Subtotal: ${document.subtotal}`);
  pdf.text(`Discount: ${document.discount}`);
  pdf.text(`Tax: ${document.taxAmount}`);
  pdf.fontSize(13).text(`Total: ${document.total}`);
  pdf.end();
});
