import AppError from "../utils/AppError.js";
import PosSession from "../model/PosSession.js";
import Order from "../model/Order.js";
import PaymentTransaction from "../model/PaymentTransaction.js";

const companyFor = (actor) => actor.company;

export const openSession = async (body, actor) => {
  const company = companyFor(actor);
  if (!company) throw new AppError("Company scope is required", 403);
  if (!body.warehouse || !body.registerId) throw new AppError("warehouse and registerId are required", 400);
  const active = await PosSession.findOne({ company, registerId: body.registerId, status: "open" });
  if (active) throw new AppError("Register already has an open session", 409);
  return PosSession.create({
    company,
    branch: body.branch || actor.branch || undefined,
    warehouse: body.warehouse,
    registerId: body.registerId,
    cashier: actor._id,
    openingFloat: Number(body.openingFloat || 0),
    idempotencyKey: body.idempotencyKey || undefined,
  });
};

export const closeSession = async (body, actor) => {
  const session = await PosSession.findOne({ _id: body.sessionId, company: companyFor(actor), status: "open" });
  if (!session) throw new AppError("Open POS session not found", 404);
  const actorRole = String(actor.role || "").toLowerCase();
  if (String(session.cashier) !== String(actor._id) && !["admin", "super-admin"].includes(actorRole)) {
    throw new AppError("Only the assigned cashier or an administrator can close this session", 403);
  }
  const cashOrders = await Order.find({
    posSession: String(session._id),
    salesChannel: "pos",
    paymentMethod: "COD",
    paymentStatus: "paid",
  }).select("total");
  const cashSales = cashOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const expected = Number(session.openingFloat || 0) + cashSales;
  const counts = Array.isArray(body.closingCounts) ? body.closingCounts : [];
  const actual = counts.reduce((sum, line) => sum + Number(line.denomination || 0) * Number(line.quantity || 0), 0);
  session.status = "closed";
  session.closedAt = new Date();
  session.closedBy = actor._id;
  session.closingExpected = expected;
  session.closingActual = actual;
  session.closingDifference = actual - expected;
  session.closingCounts = counts;
  session.reconciliationNote = body.note || "";
  await session.save();
  return session;
};

export const getSession = async (actor, id) => {
  const session = await PosSession.findOne({ _id: id, company: companyFor(actor) });
  if (!session) throw new AppError("POS session not found", 404);
  return session;
};

export const sessionSummary = async (actor, id) => {
  const session = await getSession(actor, id);
  const orders = await Order.find({ posSession: String(session._id), salesChannel: "pos" }).select("total paymentMethod paymentStatus");
  const captured = await PaymentTransaction.find({ order: { $in: orders.map((order) => order._id) }, status: "captured" }).select("amount method");
  return {
    session,
    orderCount: orders.length,
    salesTotal: orders.reduce((sum, order) => sum + Number(order.total || 0), 0),
    capturedTotal: captured.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
  };
};
