import catchAsync from "../utils/catchAsync.js";
import * as s from "./directiveService.js";

export const listDirectives = catchAsync(async (req, res) => {
  const result = await s.listDirectives(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createDirective = catchAsync(async (req, res) => {
  const data = await s.createDirective(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const markDirectiveRead = catchAsync(async (req, res) => {
  const data = await s.markDirectiveRead(req.params.id, req.user);
  res.json({ status: "success", data });
});
export const deleteDirective = catchAsync(async (req, res) => {
  await s.deleteDirective(req.params.id, req.user, req);
  res.json({ status: "success", message: "Directive deleted" });
});
