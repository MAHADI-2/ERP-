import catchAsync from "../utils/catchAsync.js";
import * as s from "./poPdfService.js";

export const downloadPOPdf = catchAsync(async (req, res) => {
  const pdfBytes = await s.generatePOPdf(req.params.id);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="purchase-order-${req.params.id}.pdf"`);
  res.setHeader("Content-Length", pdfBytes.length);
  res.end(Buffer.from(pdfBytes));
});
