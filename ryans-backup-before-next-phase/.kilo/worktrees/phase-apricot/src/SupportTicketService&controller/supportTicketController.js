import catchAsync from "../utils/catchAsync.js";
import * as s from "./supportTicketService.js";

export const listSupportTickets = catchAsync(async (req, res) => {
  const result = await s.listSupportTickets(req.query);
  res.json({ status: "success", data: result });
});
export const createSupportTicket = catchAsync(async (req, res) => {
  const data = await s.createSupportTicket(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const getSupportTicket = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getSupportTicket(req.params.id) });
});
export const updateSupportTicket = catchAsync(async (req, res) => {
  const data = await s.updateSupportTicket(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const deleteSupportTicket = catchAsync(async (req, res) => {
  await s.deleteSupportTicket(req.params.id, req.user, req);
  res.json({ status: "success", message: "Support ticket deleted" });
});
export const assignSupportTicket = catchAsync(async (req, res) => {
  const data = await s.assignSupportTicket(req.params.id, req.body.assignedTo, req.user, req);
  res.json({ status: "success", data });
});

export const addInternalNote = catchAsync(async (req, res) => {
  const data = await s.addInternalNote(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});

export const addCustomerNote = catchAsync(async (req, res) => {
  const data = await s.addCustomerNote(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
