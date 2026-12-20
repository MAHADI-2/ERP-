import catchAsync from "../utils/catchAsync.js";
import * as s from "./pickingInstructionService.js";

export const listPickingInstructions = catchAsync(async (req, res) => {
  const result = await s.listPickingInstructions(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createPickingInstruction = catchAsync(async (req, res) => {
  const data = await s.createPickingInstruction(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getPickingInstruction = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getPickingInstruction(req.params.id, req.user) });
});
export const updatePickingInstruction = catchAsync(async (req, res) => {
  const data = await s.updatePickingInstruction(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const scanPickingInstruction = catchAsync(async (req, res) => {
  const data = await s.scanPickingInstruction(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deletePickingInstruction = catchAsync(async (req, res) => {
  await s.deletePickingInstruction(req.params.id, req.user, req);
  res.json({ status: "success", message: "Picking instruction deleted" });
});
