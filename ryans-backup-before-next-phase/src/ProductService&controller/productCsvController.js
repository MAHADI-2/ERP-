import catchAsync from "../utils/catchAsync.js";
import * as s from "./productCsvService.js";

export const exportProductsCsv = catchAsync(async (req, res) => {
  const csv = await s.exportProductsCsv(req.query);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="products-export-${Date.now()}.csv"`);
  res.send(csv);
});

export const importProductsCsv = catchAsync(async (req, res) => {
  if (!req.file) throw new Error("No CSV file uploaded");
  const csvContent = req.file.buffer.toString("utf-8");
  const data = await s.importProductsCsv(csvContent, req.user, req);
  res.status(201).json({ status: "success", data });
});
