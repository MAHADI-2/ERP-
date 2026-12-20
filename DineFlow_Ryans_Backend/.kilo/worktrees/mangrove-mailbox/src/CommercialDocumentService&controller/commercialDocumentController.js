import * as s from "./commercialDocumentService.js";
import catchAsync from "../utils/catchAsync.js";

export const createDocument = catchAsync(async (req, res) => res.status(201).json({
  status: "success",
  data: await s.createDocument(req.body, req.user, req),
}));

export const listDocuments = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.listDocuments(req.user, req.query),
}));

export const getDocument = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.getDocument(req.user, req.params.id),
}));

export const updateDocumentStatus = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.updateDocumentStatus(req.user, req.params.id, req.body.status, req),
}));

export const reviseDocument = catchAsync(async (req, res) => res.json({
  status: "success",
  data: await s.reviseDocument(req.user, req.params.id, req.body),
}));
