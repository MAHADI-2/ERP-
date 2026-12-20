import SupportTicket from "../model/SupportTicket.js";
import Order from "../model/Order.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import SystemSetting from "../model/SystemSetting.js";
import User from "../model/User.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { sendSms } from "../SMSService&controller/smsService.js";
import { getWhatsAppChatUrl, normalizePhoneNumber, sendWhatsAppText } from "../utils/whatsapp.js";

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
  const { subject, description, category, priority, order } = body;
  const customer = actor?.isEmployee?.()
    ? body.customer
    : actor?._id;
  if (!customer || !subject || !description) throw new AppError("Customer, subject, and description are required", 400);
  if (!actor?.isEmployee?.() && body.customer && String(body.customer) !== String(actor?._id)) {
    throw new AppError("You can only create a ticket for your own account", 403);
  }
  if (actor?.isEmployee?.() && !req?.userPermissions?.has("ticket.manage")) {
    throw new AppError("You do not have permission to create tickets for customers", 403);
  }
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

export const initiateCustomerContact = async (ticketId, channel, actor, req = null) => {
  if (!["phone", "whatsapp", "sms"].includes(channel)) throw new AppError("Invalid contact channel.", 400);
  const ticket = await SupportTicket.findById(ticketId).populate("customer", "name phone");
  if (!ticket) throw new AppError("Support ticket not found", 404);
  const phone = normalizePhoneNumber(ticket.customerPhone || ticket.customer?.phone);
  if (!phone) throw new AppError("Customer phone number is not available.", 428);

  const message = `দ্বিতীয় নেটওয়ার্ক সাপোর্ট থেকে যোগাযোগ করছি। Ticket ${ticket.ticketNumber}: ${ticket.subject}`;
  if (channel === "phone") {
    return { channel, phone, contactUrl: `tel:${phone}`, sent: false };
  }
  if (channel === "whatsapp") {
    const chatUrl = getWhatsAppChatUrl(phone, message);
    const cloudResult = await sendWhatsAppText({ to: phone, message });
    return { channel, phone, contactUrl: chatUrl, sent: cloudResult.success, cloudResult };
  }

  const smsResult = await sendSms({
    to: phone,
    message,
    initiatedBy: actor._id,
    sourceType: "support-ticket",
    sourceId: ticket._id,
  });
  if (!smsResult.success) throw new AppError(smsResult.error || "SMS delivery failed.", 503);
  ticket.internalNotes.push({
    note: `Support agent sent an SMS callback request to ${phone}.`,
    addedBy: actor._id,
    addedAt: new Date(),
  });
  await ticket.save();
  return { channel, phone, sent: true, result: smsResult };
};

const customerTicketResponse = (ticket, customerId) => ({
  _id: ticket._id,
  ticketNumber: ticket.ticketNumber,
  subject: ticket.subject,
  category: ticket.category,
  priority: ticket.priority,
  status: ticket.status,
  assignedToName: ticket.assignedTo?.name || ticket.assignedToName || "",
  createdAt: ticket.createdAt,
  updatedAt: ticket.updatedAt,
  customerNotes: (ticket.customerNotes || [])
    .filter((entry) => entry.isVisibleToCustomer !== false)
    .map((entry) => ({
      note: entry.note,
      addedAt: entry.addedAt,
      from: String(entry.addedBy?._id || entry.addedBy) === String(customerId) ? "customer" : "support",
    })),
});

const loadCustomerTicket = async (id, customerId) => {
  const ticket = await SupportTicket.findOne({ _id: id, customer: customerId })
    .populate("assignedTo", "name")
    .populate("customerNotes.addedBy", "name");
  if (!ticket) throw new AppError("Support ticket not found", 404);
  return ticket;
};

export const listCustomerSupportTickets = async (actor) => {
  if (!actor || actor.isEmployee()) throw new AppError("Customer account required", 403);
  const tickets = await SupportTicket.find({ customer: actor._id })
    .sort({ updatedAt: -1 })
    .limit(10)
    .populate("assignedTo", "name")
    .populate("customerNotes.addedBy", "name");
  return tickets.map((ticket) => customerTicketResponse(ticket, actor._id));
};

export const getCustomerSupportTicket = async (id, actor) => {
  if (!actor || actor.isEmployee()) throw new AppError("Customer account required", 403);
  const ticket = await loadCustomerTicket(id, actor._id);
  return customerTicketResponse(ticket, actor._id);
};

export const createCustomerHandoff = async (body, actor, req = null) => {
  if (!actor || actor.isEmployee()) throw new AppError("Customer account required", 403);

  const openingMessage = String(body.message || "").trim().slice(0, 1000);
  const description = String(body.description || openingMessage).trim().slice(0, 4000);
  if (!openingMessage || !description) throw new AppError("A message is required to contact support", 400);

  let order = null;
  let orderNumber = "";
  if (body.orderNumber) {
    const customerOrder = await Order.findOne({
      orderNumber: String(body.orderNumber).trim(),
      user: actor._id,
    }).select("_id orderNumber");
    if (!customerOrder) throw new AppError("Order not found for this customer", 404);
    order = customerOrder._id;
    orderNumber = customerOrder.orderNumber;
  }

  const categories = ["return", "refund", "warranty", "delivery", "product", "billing", "general"];
  const category = categories.includes(body.category) ? body.category : "general";
  const ticket = await createSupportTicket({
    customer: actor._id,
    customerName: actor.name,
    customerEmail: actor.email,
    customerPhone: actor.phone,
    subject: String(body.subject || "Customer needs help").trim().slice(0, 120),
    description,
    category,
    priority: body.priority === "high" || body.priority === "urgent" ? body.priority : "medium",
    order,
    orderNumber,
  }, actor, req);
  ticket.customerNotes.push({
    note: openingMessage,
    addedBy: actor._id,
    addedAt: new Date(),
    isVisibleToCustomer: true,
  });
  await ticket.save();
  const supportTeam = await User.find({
    status: "active",
    isBlocked: false,
    $or: [
      { role: "customer-support-agent" },
      { roles: "customer-support-agent" },
      { role: "admin" },
      { roles: "admin" },
      { role: "operations-manager" },
      { roles: "operations-manager" },
      { role: "business-owner" },
      { roles: "business-owner" },
    ],
  }).select("_id");
  for (const member of supportTeam) {
    await createNotification({
      user: member._id,
      title: "নতুন Human Support অনুরোধ",
      message: `${ticket.customerName || actor.name} Human Support-এর সাথে কথা বলতে চান। Ticket: ${ticket.ticketNumber}`,
      type: "info",
      relatedId: ticket._id,
      relatedModel: "SupportTicket",
      url: "/staff/support-tickets",
    }, actor, req);
  }
  return customerTicketResponse(ticket, actor._id);
};

export const addCustomerSupportMessage = async (id, { message }, actor) => {
  if (!actor || actor.isEmployee()) throw new AppError("Customer account required", 403);
  const note = String(message || "").trim().slice(0, 1000);
  if (!note) throw new AppError("Message text is required", 400);

  const ticket = await loadCustomerTicket(id, actor._id);
  if (["resolved", "closed"].includes(ticket.status)) ticket.status = "reopened";
  else if (ticket.status === "waiting-customer") ticket.status = "in-progress";
  ticket.customerNotes.push({ note, addedBy: actor._id, addedAt: new Date(), isVisibleToCustomer: true });
  ticket.lastResponseAt = new Date();
  await ticket.save();
  return customerTicketResponse(ticket, actor._id);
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
  if (!actor?.isEmployee?.() || !req?.userPermissions?.has("ticket.view")) {
    throw new AppError("Only authorized support employees can reply to tickets", 403);
  }
  if (!note || !String(note).trim()) throw new AppError("Note text is required", 400);
  const ticket = await SupportTicket.findById(id);
  if (!ticket) throw new AppError("Support ticket not found", 404);
  if (["resolved", "closed"].includes(ticket.status)) throw new AppError("Reopen the ticket before replying", 400);
  const canManage = req.userPermissions.has("ticket.manage");
  if (ticket.assignedTo && String(ticket.assignedTo) !== String(actor._id) && !canManage) {
    throw new AppError("This ticket is assigned to another support employee", 403);
  }
  const now = new Date();
  ticket.customerNotes.push({ note: String(note).trim().slice(0, 1000), addedBy: actor._id, addedAt: now, isVisibleToCustomer: true });
  ticket.lastResponseAt = now;
  if (!ticket.assignedTo) {
    ticket.assignedTo = actor._id;
    ticket.assignedToName = actor.name;
  }
  if (!ticket.firstResponseAt) {
    ticket.firstResponseAt = now;
    ticket.slaRespondedAt = now;
    const sla = await getSlaConfig();
    ticket.slaBreached = Math.floor((now - new Date(ticket.createdAt)) / 60000) > sla.responseMinutes;
  }
  ticket.status = "waiting-customer";
  await ticket.save();
  try { await auditLog({ user: actor, action: "support-ticket.customer-note", entity: "SupportTicket", entityId: id, changes: { ticketNumber: ticket.ticketNumber }, req }); } catch { /* ignore */ }
  return ticket;
};
