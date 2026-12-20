import catchAsync from "../utils/catchAsync.js";
import * as s from "./warrantyService.js";

export const check = catchAsync(async (req, res) => res.json({ status: "success", data: await s.check(req.params.code) }));
export const mine = catchAsync(async (req, res) => res.json({ status: "success", data: await s.myWarranties(req.user._id) }));
export const submitClaim = catchAsync(async (req, res) => res.status(201).json({ status: "success", data: await s.submitClaim(req.user._id, req.params.id, req.body) }));
export const listAll = catchAsync(async (req, res) => res.json({ status: "success", data: await s.listAll(req.query) }));
export const setSerial = catchAsync(async (req, res) => res.json({ status: "success", data: await s.setSerial(req.params.id, req.body.serialNumber) }));
export const updateClaim = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateClaim(req.params.id, req.params.claimId, req.body, req) }));
export const getWarrantyAnalytics = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getWarrantyAnalytics() }));
