import catchAsync from "../utils/catchAsync.js";
import * as s from "./orderService.js";
import * as payment from "../PaymentService&controller/paymentService.js";
import CustomerTask from "../model/CustomerTask.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import PosSession from "../model/PosSession.js";
import PaymentTransaction from "../model/PaymentTransaction.js";
import SerializedItem from "../model/SerializedItem.js";

const normalizePhone = (phone) => String(phone || "").replace(/\D/g, "").replace(/^880/, "");

const resolveStaffCustomer = async (req) => {
  const role = String(req.user?.role || "").toLowerCase();
  const employeeRole = req.user?.isEmployee?.() === true ||
    ["admin", "sales-representative", "branch-manager", "operations-manager"].includes(role);
  if (!employeeRole) return req.user?._id;

  const address = req.body?.shippingAddress;
  if (!address?.name || !address?.phone) return null;

  const phone = String(address.phone).trim();
  const email = String(address.email || "").trim().toLowerCase();
  const paymentMethod = String(req.body?.paymentMethod || "COD").toUpperCase();
  if (["ONLINE", "SSLCOMMERZ", "EMI"].includes(paymentMethod)) {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith(".local")) {
      throw new AppError("A valid customer email is required for online payment", 400);
    }
  }
  const phoneCandidates = await User.find({
    role: "user",
    phone: { $exists: true, $ne: "" },
  }).select("_id phone email");
  let customer = phoneCandidates.find((item) => normalizePhone(item.phone) === normalizePhone(phone));
  if (!customer && email) customer = await User.findOne({ email, role: "user" });
  if (customer) return customer._id;

  const customerEmail = email || `customer-${normalizePhone(phone) || Date.now()}@customer.local`;
  const generated = await User.findOne({ email: customerEmail, role: "user" });
  if (generated) return generated._id;

  customer = await User.create({
    name: String(address.name).trim(),
    email: customerEmail,
    phone,
    password: `Temp-${Date.now()}-${Math.random().toString(36).slice(2)}aA1`,
    role: "user",
    status: "active",
    isVerified: true,
    addresses: [{
      label: "Home",
      name: String(address.name).trim(),
      phone,
      address: String(address.address || "").trim(),
      division: address.division || "",
      district: address.district || "",
      city: String(address.city || "").trim(),
      area: address.area || "",
      isDefault: true,
    }],
  });
  return customer._id;
};

export const createPosSale = catchAsync(async (req, res) => {
  const session = await PosSession.findOne({
    _id: req.body.posSession,
    company: req.user.company,
    cashier: req.user._id,
    status: "open",
  });
  if (!session) throw new AppError("A valid open POS session is required", 409);
  const customerId = await resolveStaffCustomer(req);
  if (!customerId) throw new AppError("Customer name and phone are required", 400);
  const idempotencyKey = req.body.idempotencyKey || `pos:${session._id}:${req.body.saleReference || Date.now()}`;
  const order = await s.createOrder(customerId, {
    ...req.body,
    paymentMethod: "COD",
    salesChannel: "pos",
    posRegister: session.registerId,
    posSession: String(session._id),
    idempotencyKey,
  }, req);
  const serialNumbers = [...new Set((req.body.items || []).flatMap((item) => Array.isArray(item.serialNumbers) ? item.serialNumbers : []).map((value) => String(value).trim()).filter(Boolean))];
  if (serialNumbers.length > 0) {
    const serializedItems = await SerializedItem.find({
      company: req.user.company,
      warehouse: session.warehouse,
      serialNumber: { $in: serialNumbers },
    });
    if (serializedItems.length !== serialNumbers.length) throw new AppError("One or more serialized items are unavailable or not owned by this warehouse", 409);
    if (serializedItems.some((item) => item.status !== "available" && item.status !== "received")) throw new AppError("One or more serialized items are not available for sale", 409);
  }

  if (!["COD", "CASH"].includes(String(req.body.posPaymentMethod || "CASH").toUpperCase())) {
    const mappedMethod = String(req.body.posPaymentMethod).toUpperCase();
    if (!["CARD", "BKASH", "NAGAD"].includes(mappedMethod)) {
      throw new AppError("POS payment method must be cash, card, bKash or Nagad", 400);
    }
  }
  order.paymentStatus = "paid";
  order.paidAmount = order.total;
  await order.save();
  await PaymentTransaction.updateOne(
    { order: order._id },
    {
      $set: {
        status: "captured",
        method: ["CARD", "BKASH", "NAGAD"].includes(String(req.body.posPaymentMethod || "").toUpperCase())
          ? String(req.body.posPaymentMethod).toUpperCase()
          : "COD",
        amount: order.total,
      },
    },
  );
  for (const status of ["confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "out-for-delivery", "delivered"]) {
    await s.updateStatus(order._id, { status, note: "POS completed sale" }, req.user);
  }
  if (serialNumbers.length > 0) {
    await SerializedItem.updateMany(
      { company: req.user.company, warehouse: session.warehouse, serialNumber: { $in: serialNumbers }, status: { $in: ["received", "available"] } },
      { $set: { status: "sold", order: order._id, customer: customerId }, $push: { history: { action: "sold", referenceType: "POS Order", referenceId: order._id, performedBy: req.user._id } } },
    );
  }
  res.status(201).json({ status: "success", data: await s.getOrder(order._id, req.user) });
});

export const createOrder = catchAsync(async (req, res) => {
  const customerId = await resolveStaffCustomer(req);
  if (!customerId) {
    throw new AppError("Customer name and phone are required", 400);
  }
  const order = await s.createOrder(customerId, req.body, req);
  let paymentUrl = null;
  const role = String(req.user?.role || "").toLowerCase();
  const employeeCreated = req.user?.isEmployee?.() === true ||
    ["admin", "sales-representative", "branch-manager", "operations-manager"].includes(role);
  if (!employeeCreated && ["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod)) {
    paymentUrl = (await payment.initPayment(order._id, req.user)).gatewayUrl;
  }
  res.status(201).json({ status: "success", data: order, paymentUrl });
});
export const myOrders = catchAsync(async (req, res) => res.json({ status: "success", data: await s.myOrders(req.user._id) }));
export const getOrder = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getOrder(req.params.id, req.user) }));
export const getInvoice = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getInvoice(req.params.id, req.user) }));
export const getOrderHistory = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getOrderHistory(req.params.id, req.user) });
});
export const getOrderPayments = catchAsync(async (req, res) => {
  res.json({ status: "success", data: await s.getOrderPayments(req.params.id, req.user) });
});
export const cancelOrder = catchAsync(async (req, res) => {
  const { order, refund } = await s.cancelOrder(req.params.id, req.user, req.user, {
    reason: req.body?.reason,
    detail: req.body?.detail,
  });
  res.json({ status: "success", data: order, refund: refund || null });
});
export const payNow = catchAsync(async (req, res) => res.json({ status: "success", data: await payment.initPayment(req.params.id, req.user) }));

// COD payment collection (employee only)
export const collectCodPayment = catchAsync(async (req, res) => {
  const data = await s.collectCodPayment(req.params.id, req.user, req.body.amount);
  res.json({ status: "success", data });
});

// admin / employee
export const listAll = catchAsync(async (req, res) =>
  res.json({
    status: "success",
    ...(await s.listAll(req.query, req.user, req.userPermissions?.has("finance.view") === true)),
  })
);
export const updateStatus = catchAsync(async (req, res) => res.json({ status: "success", data: await s.updateStatus(req.params.id, req.body, req.user) }));
export const updateDeliveryAddress = catchAsync(async (req, res) =>
  res.json({ status: "success", data: await s.updateOrderDeliveryAddress(req.params.id, req.body, req.user, req) })
);
export const completeFollowUp = catchAsync(async (req, res) => {
  const order = await s.completeFollowUpForOrder(req.params.id, req.user, req);
  if (order.user) {
    const existing = await CustomerTask.findOne({ relatedOrder: order._id, type: "follow-up" });
    if (!existing) {
      await CustomerTask.create({
        customer: order.user,
        customerName: order.shippingAddress?.name || "",
        title: `Follow-up — ${order.orderNumber}`,
        description: req.body?.description || "",
        type: "follow-up",
        status: "completed",
        relatedOrder: order._id,
        relatedOrderNumber: order.orderNumber,
        outcome: "Follow-up completed",
        completedAt: new Date(),
        assignedTo: req.user._id,
        assignedToName: req.user.name,
      });
    }
  }
  res.json({ status: "success", data: order });
});
export const listFollowUpPending = catchAsync(async (req, res) =>
  res.json({ status: "success", ...(await s.listFollowUpPending(req.query, req.user)) })
);
