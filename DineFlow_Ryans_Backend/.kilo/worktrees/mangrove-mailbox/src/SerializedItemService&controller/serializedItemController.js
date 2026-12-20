import * as s from "./serializedItemService.js";
import catchAsync from "../utils/catchAsync.js";

export const registerSerializedItems = catchAsync(async (req, res) => res.status(201).json({
  status: "success",
  data: await s.registerSerializedItems(req.body, req.user),
}));

export const lookupSerializedItem = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.lookupSerializedItem(req.user, req.params.value),
}));

export const listSerializedItems = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.listSerializedItems(req.user, req.query),
}));
