import SupportTicket from "../model/SupportTicket.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import SystemSetting from "../model/SystemSetting.js";

const SLA_DEFAULT_RESPONSE_MINUTES = 60;
const SLA_DEFAULT_RESOLUTION_MINUTES = 1440;

const ticketSeq = async () => {
  const count = await SupportTicket.countDocuments();
  return "TKT-" + String(count + 1).padStart(6, "0");
};

const getSlaConfig = async (session = null) => {
  let q = SystemSetting.findOne({ key: "sla.responseMinutes", isActive: { $ne: false } }).lean();
  if (session) q = q.session(session);
  let resp = await q;
  const responseMinutes = resp && Number.isFinite(Number(resp.value)) ? Number(resp.value) : SLA_DEFAULT_RESPONSE_MINUTES;

  q = SystemSetting.findOne({ key: "sla.resolutionMinutes", isActive: { $ne: false } }).lean();
  if (session) q = q.session(session);
  let resol = await q;
  const resolutionMinutes = resol && Number.isFinite(Number(resol.value)) ? Number(resol.value) : SLA_DEFAULT_RESOLUTION_MINUTES;

  return { responseMinutes, resolutionMinutes };
};

const computeSla = (createdAt, { responseMinutes, resolutionMinutes }) => {
  const now = new Date();
  const respondedMs = now - new Date(createdAt);
  const resolvedMs = now - new Date(createdAt);
  return {
    responseMinutes: Math.floor(respondedMs / 60000),
    resolutionMinutes: Math.floor(resolvedMs / 60000),
    responseBreached: Math.floor(respondedMs / 60000) > responseMinutes,
    resolutionBreached: Math.floor(resolvedMs / 60000) > resolutionMinutes,
  };
};

export const listSupportTickets = async (q = {}) => {
  const filter = {};
  if (q.customer) filter.customer = q.customer;
  if (q.status) filter.status = q.status;
  if (q.category) filter.category = q.category;
  if (q.priority) filter.priority = q.priority;
  if (q.assignedTo) filter.assignedTo = q.assignedTo;
  if (q.search) {
    filter.$or = [
      { ticketNumber: { $regex: q.search, $options: "i" } },
      { subject: { $regex: q.search, $options: "i" } },
      { description: { $regex: q.search, $options: "i" } },
    ];
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    SupportTicket.find(filter).populate("customer", "name email phone").populate("order", "orderNumber").populate("assignedTo", "name role employeeId").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    SupportTicket.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createSupportTicket = async (body, actor, req = null) => {
  const { customer, subject, description, category, priority, order } = body;
  if (!customer || !subject || !description) throw new AppError("Customer, subject, and description are required", 400);
  const sla = await getSlaConfig();
  const ticket = await SupportTicket.create({
    ticketNumber: await ticketSeq(),
    customer, customerName: body.customerName || "", customerEmail: body.customerEmail || "", customerPhone: body.customerPhone || "",
    order, orderNumber: body.orderNumber || "",
    subject, description,
    category: category || "general",
    priority: priority || "medium",
    status: "open",
    tags: body.tags || [],
    slaResponseMinutes: sla.responseMinutes,
    slaResolutionMinutes: sla.resolutionMinutes,
  });
  try { await auditLog({ user: actor, action: "support-ticket.create", entity: "SupportTicket", entityId: ticket._id, changes: { ticketNumber: ticket.ticketNumber, subject }, req }); } catch { /* ignore */ }
  return ticket;
};

export const getSupportTicket = async (id) => {
  const ticket = await SupportTicket.findById(id).populate("customer", "name email phone").populate("order", "orderNumber").populate("assignedTo", "name role employeeId");
  if (!ticket) throw new AppError("Support ticket not found", 404);
  return ticket;
};

export const updateSupportTicket = async (id, body, actor, req = null) => {
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);

  const now = new Date();
  // First response SLA: timestamp when the ticket first moves out of "open".
  if (body.status && body.status !== "open" && !ticket.firstResponseAt && ticket.status === "open") {
    body.firstResponseAt = now;
  }
  // Resolution SLA: timestamp when resolved/closed.
  if (body.status && ["resolved", "closed", "reopened"].includes(body.status)) {
    if (body.status === "reopened") {
      body.resolutionDate = undefined;
      body.slaBreached = false;
    } else {
      body.resolutionDate = now;
      body.slaResolvedAt = now;
      const sla = await getSlaConfig();
      const resolutionMinutes = Math.floor((now - new Date(ticket.createdAt)) / 60000);
      ticket.slaResolutionMinutes = sla.resolutionMinutes;
      ticket.slaBreached = resolutionMinutes > sla.resolutionMinutes;
    }
  }
  if (body.status && body.status === "resolved") {
    ticket.slaResolvedAt = now;
  }

  Object.assign(ticket, body);
  await ticket.save();
  try { await auditLog({ user: actor, action: "support-ticket.update", entity: "SupportTicket", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return ticket;
};

export const deleteSupportTicket = async (id, actor, req = null) => {
  const ticket = await SupportTicket.findByIdAndDelete(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);
  try { await auditLog({ user: actor, action: "support-ticket.delete", entity: "SupportTicket", entityId: id, changes: { ticketNumber: ticket.ticketNumber }, req }); } catch { /* ignore */ }
  return ticket;
};

export const assignSupportTicket = async (id, assignedTo, actor, req = null) => {
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);
  ticket.assignedTo = assignedTo;
  // First response SLA: assignment counts as first staff response.
  if (!ticket.firstResponseAt) {
    ticket.firstResponseAt = new Date();
    const sla = await getSlaConfig();
    const responseMinutes = Math.floor((ticket.firstResponseAt - new Date(ticket.createdAt)) / 60000);
    ticket.slaBreached = responseMinutes > sla.responseMinutes;
  }
  await ticket.save();
  try { await auditLog({ user: actor, action: "support-ticket.assign", entity: "SupportTicket", entityId: id, changes: { assignedTo }, req }); } catch { /* ignore */ }
  return ticket;
};

/** Add an INTERNAL note (staff-only, never visible to the customer). */
export const addInternalNote = async (id, { note }, actor, req = null) => {
  if (!note || !String(note).trim()) throw new AppError("Note text is required", 400);
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);
  ticket.internalNotes.push({ note: String(note).trim(), addedBy: actor._id, addedAt: new Date() });
  await ticket.save();
  try { await auditLog({ user: actor, action: "support-ticket.internal-note", entity: "SupportTicket", entityId: id, changes: { note }, req }); } catch { /* ignore */ }
  return ticket;
};

/** Add a CUSTOMER-VISIBLE note. */
export const addCustomerNote = async (id, { note }, actor, req = null) => {
  if (!note || !String(note).trim()) throw new AppError("Note text is required", 400);
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);
  ticket.customerNotes.push({ note: String(note).trim(), addedBy: actor._id, addedAt: new Date(), isVisibleToCustomer: true });
  ticket.lastResponseAt = new Date();
  if (!ticket.firstResponseAt) ticket.firstResponseAt = ticket.lastResponseAt;
  await ticket.save();
  try { await auditLog({ user: actor, action: "support-ticket.customer-note", entity: "SupportTicket", entityId: id, changes: { note }, req }); } catch { /* ignore */ }
  return ticket;
};
