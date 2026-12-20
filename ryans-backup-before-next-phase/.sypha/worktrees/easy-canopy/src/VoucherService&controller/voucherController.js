import catchAsync from "../utils/catchAsync.js";
import * as s from "./voucherService.js";

export const downloadVoucher = catchAsync(async (req, res) => {
  const pdfBytes = await s.generateVoucherPdf(req.params.id, req.user);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="voucher-${req.params.id}.pdf"`);
  res.setHeader("Content-Length", pdfBytes.length);
  res.end(Buffer.from(pdfBytes));
});
