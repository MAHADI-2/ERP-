import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import SSLCommerzPayment from "sslcommerz-lts";
import config from "../config.js";
import Order from "../model/Order.js";
import User from "../model/User.js";
import PaymentTransaction from "../model/PaymentTransaction.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import AppError from "../utils/AppError.js";
import * as orderService from "../OrderService&controller/orderService.js";
import * as cartService from "../CartService&controller/cartService.js";
import { withTransaction } from "../utils/transaction.js";
import { auditLog } from "../utils/auditLogger.js";
import { getSettingValue, getSettingRequired } from "../utils/systemSettings.js";
import { postOperationalJournal } from "../utils/operationalJournalPosting.js";
import Warehouse from "../model/Warehouse.js";
import { computePaymentStatus } from "../OrderService&controller/orderService.js";

const clientUrl = () => (config.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
const serverUrl = () => (config.SERVER_URL || "http://localhost:5000").replace(/\/+$/, "");

const PAYMENT_STATES = {
  INITIATED: "pending",
  AUTHORIZED: "authorized",
  CAPTURED: "captured",
  FAILED: "failed",
  REFUNDED: "refunded",
};

const makeIdempotencyKey = () => `pay-${Date.now()}-${randomBytes(8).toString("hex")}`;

/**
 * Verify an inbound webhook signature (HMAC-SHA256) against a configured
 * company/webhook secret. Uses a constant-time comparison to avoid timing
 * leaks. Returns false when no secret is configured (signature not enforced)
 * or when the signature is missing/invalid.
 */
export const verifyWebhookSignature = (payload, secret, signature) => {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(JSON.stringify(payload)).digest("hex");
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return timingSafeEqual(sigBuf, expBuf);
};

let testGatewayOverride = null;

export const setPaymentGatewayForTests = (gateway) => {
  testGatewayOverride = gateway;
};

const getGateway = () => {
  if (testGatewayOverride) return testGatewayOverride;
  if (!config.SSLCZ_STORE_ID || !config.SSLCZ_STORE_PASSWD) {
    throw new AppError("SSLCommerz credentials are not configured", 500);
  }
  return new SSLCommerzPayment(config.SSLCZ_STORE_ID, config.SSLCZ_STORE_PASSWD, config.SSLCZ_IS_LIVE);
};

const makeTranId = () => `RYN-${Date.now()}-${randomBytes(6).toString("hex")}`;

const createGatewaySession = async (order, user, { idempotencyKey, method, originalAmount, exchangeRate } = {}) => {
  if (!["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod)) {
    throw new AppError("This order does not support online payment", 400);
  }

  const baseCurrency = order.currency || "BDT";
  const converted = Number(originalAmount) > 0 && Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0
    ? Math.round((Number(originalAmount) / Number(exchangeRate)) * 100) / 100
    : order.emi?.totalPayable || order.total;
  const rate = Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0 ? Number(exchangeRate) : 1;

  let payment;
  try {
    payment = await withTransaction(async (session) => {
    const key = String(idempotencyKey || "").trim() || makeIdempotencyKey();
    const keyedAttempt = await PaymentTransaction.findOne({ idempotencyKey: key }).session(session);
    if (keyedAttempt && String(keyedAttempt.order) !== String(order._id)) {
      throw new AppError("Payment idempotency key belongs to a different order", 409);
    }

    let attempt = keyedAttempt || await PaymentTransaction.findOne({
      order: order._id,
      status: { $in: [PAYMENT_STATES.INITIATED, PAYMENT_STATES.AUTHORIZED] },
    }).sort({ attemptNumber: 1 }).session(session);

    if (attempt && attempt.status !== PAYMENT_STATES.INITIATED) {
      throw new AppError("This order already has an active payment attempt", 409);
    }
    if (attempt?.tranId) {
      throw new AppError("This order already has an initialized payment attempt", 409);
    }
    if (attempt?.idempotencyKey && attempt.idempotencyKey !== key) {
      throw new AppError("This order already has a payment attempt with a different idempotency key", 409);
    }
    if (!attempt) {
      const lastAttempt = await PaymentTransaction.findOne({ order: order._id })
        .sort({ attemptNumber: -1 })
        .session(session);
      const attemptNumber = (lastAttempt?.attemptNumber || 0) + 1;
      const created = await PaymentTransaction.create([{
        order: order._id,
        user: order.user,
        attemptNumber,
        method: order.paymentMethod === "ONLINE" ? method || "SSLCOMMERZ" : order.paymentMethod,
        amount: converted,
        originalAmount: Number.isFinite(Number(originalAmount)) ? Number(originalAmount) : converted,
        convertedAmount: converted,
        exchangeRate: rate,
        currency: baseCurrency,
        status: PAYMENT_STATES.INITIATED,
        idempotencyKey: key,
      }], { session });
      attempt = created[0];
    } else if (!attempt.idempotencyKey) {
      attempt.idempotencyKey = key;
      await attempt.save({ session });
    }

    const tranId = makeTranId();
    const updatedAttempt = await PaymentTransaction.findOneAndUpdate(
      { _id: attempt._id, status: PAYMENT_STATES.INITIATED, tranId: { $exists: false } },
      { $set: { tranId } },
      { returnDocument: "after", session }
    );
    if (!updatedAttempt) throw new AppError("Payment attempt is already being initialized", 409);

    const currentOrder = await Order.findById(order._id).session(session);
    if (!currentOrder || currentOrder.paymentStatus === "paid" || ["cancelled", "delivered"].includes(currentOrder.orderStatus)) {
      throw new AppError("Order is no longer payable", 409);
    }
    currentOrder.tranId = tranId;
    await currentOrder.save({ session });
    return updatedAttempt;
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError("This order already has an active payment attempt", 409);
    }
    throw error;
  }

  if (!payment) throw new AppError("Payment attempt could not be created", 500);

  const address = order.shippingAddress;
  const callbackBase = `${serverUrl()}/api/payment`;
  const payload = {
    total_amount: payment.amount,
    currency: payment.currency || "BDT",
    tran_id: payment.tranId,
    success_url: `${callbackBase}/success/${encodeURIComponent(payment.tranId)}`,
    fail_url: `${callbackBase}/fail/${encodeURIComponent(payment.tranId)}`,
    cancel_url: `${callbackBase}/cancel/${encodeURIComponent(payment.tranId)}`,
    ipn_url: `${callbackBase}/ipn`,
    shipping_method: "Courier",
    product_name: order.items.map((item) => item.name).join(", ").slice(0, 250) || "Online order",
    product_category: "Electronics",
    product_profile: "general",
    cus_name: address.name || user.name,
    cus_email: address.email || user.email,
    cus_add1: address.address,
    cus_add2: address.division || address.area || "",
    cus_city: address.district || address.city,
    cus_country: "Bangladesh",
    cus_phone: address.phone,
    ship_name: address.name || user.name,
    ship_add1: address.address,
    ship_add2: address.division || address.area || "",
    ship_city: address.district || address.city,
    ship_country: "Bangladesh",
    ship_postcode: "1000",
  };

  try {
    const apiResponse = await getGateway().init(payload);
    if (!apiResponse?.GatewayPageURL) {
      throw new AppError(apiResponse?.failedreason || "Could not start SSLCommerz payment", 502);
    }
    // Gateway accepted the request: the payment attempt is now Authorized.
    await withTransaction(async (session) => {
      const updated = await PaymentTransaction.updateOne(
        { _id: payment._id, status: PAYMENT_STATES.INITIATED },
        { $set: { status: PAYMENT_STATES.AUTHORIZED } },
        { session },
      );
      if (updated.matchedCount !== 1) {
        const current = await PaymentTransaction.findById(payment._id).session(session);
        if (![PAYMENT_STATES.AUTHORIZED, PAYMENT_STATES.CAPTURED].includes(current?.status)) {
          throw new AppError("Payment attempt is no longer available for authorization", 409);
        }
      }
    });
    return { gatewayUrl: apiResponse.GatewayPageURL, tranId: payment.tranId };
  } catch (error) {
    await withTransaction(async (session) => {
      await PaymentTransaction.updateOne(
        { _id: payment._id, status: { $in: [PAYMENT_STATES.INITIATED, PAYMENT_STATES.AUTHORIZED] } },
        { $set: { status: PAYMENT_STATES.FAILED } },
        { session },
      );
    });
    throw error;
  }
};

const validateShippingAddress = (user, submittedAddress, body) => {
  const address = {
    name: user.name,
    email: String(user.email || "").trim().toLowerCase(),
    phone: user.phone,
    address: submittedAddress.address || body.cus_add1,
    division: submittedAddress.division || submittedAddress.area,
    district: submittedAddress.district || submittedAddress.city || body.cus_city,
    city: submittedAddress.district || submittedAddress.city || body.cus_city,
    area: submittedAddress.division || submittedAddress.area,
    addressType: submittedAddress.addressType,
  };
  if (!address.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.email) || address.email.endsWith(".local")) {
    throw new AppError("Enter a valid email address for payment", 400);
  }
  if (!address.phone || !address.address || !address.district || !address.division) {
    throw new AppError("Profile phone, division, district, and detailed address are required", 400);
  }
  if (!["Home", "Office"].includes(address.addressType)) {
    throw new AppError("Choose a home or office address type", 400);
  }
  return address;
};

export const startPayment = async (userId, body) => {
  const user = await User.findById(userId);
  if (!user) throw new AppError("User not found", 404);
  const shippingAddress = validateShippingAddress(user, body.shippingAddress || {}, body);
  const order = await orderService.createOrder(
    userId,
    { ...body, shippingAddress, paymentMethod: "SSLCOMMERZ" },
    undefined,
    { clearCartOnCreate: false }
  );
  return createGatewaySession(order, user, {
    idempotencyKey: body.paymentIdempotencyKey || body.idempotencyKey,
  });
};

export const initPayment = async (orderId, user) => {
  if (user?.isEmployee?.() === true) {
    throw new AppError("Sales representatives and employees cannot initiate customer payments", 403);
  }
  const order = await Order.findOne({ _id: orderId, user: user._id });
  if (!order) throw new AppError("Order not found", 404);
  if (order.paymentStatus === "paid") throw new AppError("Order already paid", 400);
  const activeAttempt = await PaymentTransaction.findOne({
    order: order._id,
    status: { $in: [PAYMENT_STATES.INITIATED, PAYMENT_STATES.AUTHORIZED] },
  }).sort({ attemptNumber: 1 });
  return createGatewaySession(order, user, {
    idempotencyKey: activeAttempt?.idempotencyKey,
  });
};

export const handleSuccess = async (tranId, body, { signature, webhookSecret } = {}) => {
  if (!tranId || body.tran_id !== tranId) throw new AppError("Invalid payment transaction", 400);
  if (!body.val_id) throw new AppError("Missing SSLCommerz validation ID", 400);

  // Webhook signature verification when a secret is configured. A present but
  // invalid signature always rejects the webhook (replay / tamper protection).
  if (webhookSecret) {
    if (!verifyWebhookSignature(body, webhookSecret, signature)) {
      throw new AppError("Invalid webhook signature", 401);
    }
  }

  const paymentAttempt = await PaymentTransaction.findOne({ tranId });
  if (!paymentAttempt) throw new AppError("Payment attempt not found", 404);

  const validation = await getGateway().validate({ val_id: body.val_id });
  const validatedAmount = Number(validation.amount);
  const gatewayCurrency = validation.currency_type || validation.currency;
  const currency = typeof gatewayCurrency === "string" ? gatewayCurrency.trim().toUpperCase() : "";
  const validStatus = validation.status === "VALID" || validation.status === "VALIDATED";
  if (
    !validStatus ||
    validation.tran_id !== tranId ||
    !currency ||
    !Number.isFinite(validatedAmount) ||
    Math.abs(validatedAmount - paymentAttempt.amount) > 0.01 ||
    currency !== paymentAttempt.currency.toUpperCase()
  ) {
    throw new AppError("SSLCommerz payment validation failed", 400);
  }

  // Exchange-rate snapshot captured at payment time (immutable).
  const originalAmount = validatedAmount;
  const convertedAmount = paymentAttempt.amount;
  const exchangeRate = convertedAmount > 0
    ? Math.round((originalAmount / convertedAmount) * 10000) / 10000
    : 1;

  const outcome = await withTransaction(async (session) => {
    // Atomically claim the payment: find and transition to CAPTURED in one operation.
    // This prevents concurrent callbacks from both capturing the same payment.
    const payment = await PaymentTransaction.findOneAndUpdate(
      { _id: paymentAttempt._id, status: { $in: [PAYMENT_STATES.INITIATED, PAYMENT_STATES.AUTHORIZED] } },
      {
        $set: {
          status: PAYMENT_STATES.CAPTURED,
          validatedAt: new Date(),
          valId: body.val_id,
          currency,
          originalAmount,
          convertedAmount,
          exchangeRate,
          signatureVerified: !!webhookSecret,
          webhookReceivedAt: new Date(),
          webhookPayload: body,
          gatewayResponse: validation,
          bankTranId: validation.bank_tran_id || validation.card_tran_id || null,
          cardType: validation.card_type || null,
          cardNo: validation.card_no || null,
          storeAmount: validation.store_amount || null,
          riskLevel: validation.risk_level || null,
          riskTitle: validation.risk_title || null,
        },
      },
      { session, new: false }
    );

    if (!payment) {
      // Another concurrent call already captured this payment (or it is not capturable).
      const existing = await PaymentTransaction.findOne({ _id: paymentAttempt._id }).session(session);
      if (!existing) throw new AppError("Payment attempt not found", 404);
      if (existing.status === PAYMENT_STATES.CAPTURED) {
        return { order: await Order.findById(existing.order).session(session), duplicate: true, alreadyCaptured: true };
      }
      if (existing.status === PAYMENT_STATES.REFUNDED) {
        return { order: await Order.findById(existing.order).session(session), duplicate: true, refunded: true };
      }
      throw new AppError("Payment attempt is no longer capturable", 409);
    }

    const order = await Order.findById(payment.order).session(session);
    if (!order) throw new AppError("Order not found for payment attempt", 404);
    if (order.paymentStatus === "paid") {
      payment.status = PAYMENT_STATES.DUPLICATE;
      payment.validatedAt = new Date();
      payment.valId = body.val_id;
      payment.gatewayResponse = validation;
      await payment.save({ session });
      return { order, duplicate: true };
    }
    if (["cancelled", "delivered"].includes(order.orderStatus)) {
      payment.status = PAYMENT_STATES.DUPLICATE;
      payment.validatedAt = new Date();
      payment.valId = body.val_id;
      payment.gatewayResponse = validation;
      await payment.save({ session });
      return { order, duplicate: true };
    }

    const wasPending = order.orderStatus === "pending";
    const newPaidAmount = (order.paidAmount || 0) + payment.amount;
    if (newPaidAmount > order.total) {
      throw new AppError(`Payment of BDT ${payment.amount} would exceed order total of BDT ${order.total}`, 400);
    }
    order.paidAmount = newPaidAmount;
    order.paymentStatus = computePaymentStatus(order.paidAmount, order.total);
    if (wasPending && order.paymentStatus === "paid") order.orderStatus = "processing";
    order.tranId = tranId;
    if (wasPending) {
      await OrderStatusHistory.create([{
        order: order._id,
        status: "processing",
        note: "Payment received (SSLCommerz)",
      }], { session });
    }
    await order.save({ session });

    // Keep old orders created before mandatory order-time reservation safe.
    const stockPolicy = order.company
      ? await getSettingValue(order.company, "stock.policy", "on_order", session)
      : "on_order";
    if (stockPolicy === "on_payment") {
      await orderService.reserveOrderStock(session, order, order.warehouse);
    }

    await FinancialTransaction.updateOne(
      { idempotencyKey: `online-collection:${payment._id}` },
      {
        $setOnInsert: {
          type: "payment_collection",
          amount: payment.amount,
          currency: payment.currency,
          paymentMethod: "sslcommerz",
          sourceType: "sslcommerz_payment",
          sourceId: payment._id,
          order: order._id,
          payment: payment._id,
          warehouse: order.warehouse,
          occurredAt: new Date(),
          description: `SSLCommerz collection for ${order.orderNumber}`,
        },
      },
      { upsert: true, session }
    );

    // Payment confirmed after the order was already delivered (e.g. shipped
    // before payment cleared): recognise the sale now - once.
    await FinancialTransaction.updateOne(
      { idempotencyKey: `sale:${order._id}` },
      {
        $setOnInsert: {
          type: "sale",
          amount: order.total,
          currency: "BDT",
          sourceType: "order_payment",
          sourceId: order._id,
          order: order._id,
          warehouse: order.warehouse,
          occurredAt: new Date(),
          description: `Paid order ${order.orderNumber}`,
        },
      },
      { upsert: true, session }
    );
    const journalCompany = order.company || (await Warehouse.findById(order.warehouse).select("company").session(session))?.company;
    if (journalCompany) {
      const journalActor = await User.findById(order.user).select("_id name").session(session);
      await postOperationalJournal({
        company: journalCompany,
        currency: payment.currency || order.currency || "BDT",
        entryNumber: `AUTO-PAYMENT-${payment._id}`,
        description: `Captured payment for ${order.orderNumber}`,
        sourceType: "PaymentTransaction",
        sourceId: payment._id,
        sourceEvent: "captured",
        actor: journalActor || { _id: order.user, name: "System" },
        session,
        lines: [
          { account: "cash", debit: payment.amount, description: "Payment capture" },
          { account: "salesRevenue", credit: payment.amount, description: "Payment capture revenue" },
        ],
      });
    }
    return { order, duplicate: false };
  });

  if (outcome.duplicate) {
    if (outcome.refunded) throw new AppError("Payment attempt was already refunded", 409);
    if (outcome.alreadyCaptured && outcome.order) {
      await cartService.clear({ userId: outcome.order.user });
      return outcome.order;
    }
    throw new AppError("Another payment already completed or this order is no longer payable; reconcile this payment attempt", 409);
  }
  await cartService.clear({ userId: outcome.order.user });
  return outcome.order;
};

export const handleFailure = async (tranId, cancelled = false) => withTransaction(async (session) => {
  const payment = await PaymentTransaction.findOneAndUpdate(
    { tranId, status: "pending" },
    { $set: { status: cancelled ? "cancelled" : "failed" } },
    { returnDocument: "after", session }
  );
  if (!payment) {
    const existing = await PaymentTransaction.findOne({ tranId }).session(session);
    if (!existing) throw new AppError("Payment attempt not found", 404);
    return Order.findById(existing.order).session(session);
  }

  const order = await Order.findById(payment.order).session(session);
  if (order) {
    await orderService.releaseOrderReservation(order._id, {
      paymentStatus: cancelled ? "cancelled" : "failed",
      note: cancelled ? "Payment cancelled by user" : "Payment failed",
    }, session);
  }
  return order;
});

export const handleIpn = async (body, { signature, webhookSecret } = {}) => {
  if (!body.tran_id) throw new AppError("Missing transaction ID", 400);
  return handleSuccess(body.tran_id, body, { signature, webhookSecret });
};

/**
 * Create (or return the existing idempotent) payment attempt for an order.
 * Supports SSLCOMMERZ, BKASH, NAGAD, CARD and INTERNATIONAL. The attempt is
 * created in the "Initiated" (pending) state; the gateway/adapter then moves
 * it to Authorized and finally Captured.
 */
export const createPaymentAttempt = async ({
  orderId,
  userId,
  method = "SSLCOMMERZ",
  idempotencyKey,
  originalAmount,
  exchangeRate,
  actor,
  req = null,
}) => {
  const order = await Order.findById(orderId);
  if (!order) throw new AppError("Order not found", 404);
  if (order.paymentStatus === "paid") throw new AppError("Order already paid", 400);
  const allowed = ["SSLCOMMERZ", "BKASH", "NAGAD", "CARD", "INTERNATIONAL"];
  if (!allowed.includes(method)) throw new AppError(`Unsupported payment method: ${method}`, 400);

  try {
    return await withTransaction(async (session) => {
    const key = String(idempotencyKey || "").trim() || makeIdempotencyKey();
    const existing = await PaymentTransaction.findOne({ idempotencyKey: key }).session(session);
    if (existing) {
      if (String(existing.order) !== String(order._id)) {
        throw new AppError("Payment idempotency key belongs to a different order", 409);
      }
      return existing;
    }

    const active = await PaymentTransaction.findOne({
      order: order._id,
      status: { $in: [PAYMENT_STATES.INITIATED, PAYMENT_STATES.AUTHORIZED] },
    }).session(session);
    if (active) {
      if (active.status === PAYMENT_STATES.INITIATED && !active.idempotencyKey && !active.tranId) {
        active.idempotencyKey = key;
        await active.save({ session });
        return active;
      }
      throw new AppError("This order already has an active payment attempt", 409);
    }

    const baseCurrency = order.currency || "BDT";
    const converted = Number.isFinite(Number(originalAmount)) && Number(originalAmount) > 0
      ? Math.round((Number(originalAmount) / (Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0 ? Number(exchangeRate) : 1)) * 100) / 100
      : order.total;
    const rate = Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0 ? Number(exchangeRate) : 1;

    const lastAttempt = await PaymentTransaction.findOne({ order: order._id }).sort({ attemptNumber: -1 }).session(session);
    const attemptNumber = (lastAttempt?.attemptNumber || 0) + 1;
    const created = await PaymentTransaction.create([{
      order: order._id,
      user: userId || order.user,
      attemptNumber,
      method,
      amount: converted,
      originalAmount: Number.isFinite(Number(originalAmount)) ? Number(originalAmount) : converted,
      convertedAmount: converted,
      exchangeRate: rate,
      currency: baseCurrency,
      status: PAYMENT_STATES.INITIATED,
      idempotencyKey: key,
    }], { session });

    try {
      await auditLog({
        user: actor,
        action: "payment.initiate",
        entity: "PaymentTransaction",
        entityId: created[0]._id,
        changes: { orderNumber: order.orderNumber, method, amount: converted, currency: baseCurrency },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return created[0];
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError("This order already has an active payment attempt", 409);
    }
    throw error;
  }
};

/**
 * Move an initiated/authorized attempt to the Authorized state (gateway accepted
 * the authorization). Idempotent.
 */
export const authorizePayment = async (paymentId, actor, req = null) => {
  return withTransaction(async (session) => {
    const payment = await PaymentTransaction.findById(paymentId).session(session);
    if (!payment) throw new AppError("Payment attempt not found", 404);
    if (payment.status === PAYMENT_STATES.AUTHORIZED) return payment;
    if (payment.status !== PAYMENT_STATES.INITIATED) {
      throw new AppError(`Payment is ${payment.status}, cannot authorize`, 409);
    }
    payment.status = PAYMENT_STATES.AUTHORIZED;
    await payment.save({ session });
    return payment;
  });
};

/**
 * Move an authorized attempt to the Captured state (funds received). Idempotent.
 * Stores the exchange-rate snapshot immutably.
 */
export const capturePayment = async (
  paymentId,
  { originalAmount, exchangeRate, gatewayResponse },
  actor,
  req = null,
) => {
  return withTransaction(async (session) => {
    const payment = await PaymentTransaction.findById(paymentId).session(session);
    if (!payment) throw new AppError("Payment attempt not found", 404);
    if (payment.status === PAYMENT_STATES.CAPTURED) return payment;
    if (payment.status !== PAYMENT_STATES.AUTHORIZED) {
      throw new AppError(`Payment is ${payment.status}, cannot capture`, 409);
    }

    const rate = Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0 ? Number(exchangeRate) : 1;
    const orig = Number.isFinite(Number(originalAmount)) ? Number(originalAmount) : payment.amount;
    const converted = rate > 0 ? Math.round((orig / rate) * 100) / 100 : payment.amount;

    payment.status = PAYMENT_STATES.CAPTURED;
    payment.originalAmount = orig;
    payment.convertedAmount = converted;
    payment.exchangeRate = rate;
    if (gatewayResponse) payment.gatewayResponse = gatewayResponse;
    payment.signatureVerified = true;
    payment.webhookReceivedAt = new Date();
    await payment.save({ session });

    try {
      await auditLog({
        user: actor,
        action: "payment.capture",
        entity: "PaymentTransaction",
        entityId: payment._id,
        changes: { status: PAYMENT_STATES.CAPTURED, originalAmount: orig, convertedAmount: converted, exchangeRate: rate },
        req,
      });
    } catch {
      /* non-fatal */
    }
    return payment;
  });
};

export const getClientUrl = () => clientUrl();

// Auto-expire stale pending orders (online payment not completed within timeout)
// Runs every 5 minutes; safe for multiple instances via atomic updateOne
let autoExpireTimer = null;

const getAutoExpireMinutes = async () => {
  const SystemSetting = (await import("../model/SystemSetting.js")).default;
  const timeoutDoc = await SystemSetting.findOne({ key: "order.autoCancelMinutes" }).lean();
  const fallbackDoc = await SystemSetting.findOne({ key: "orderAutoCancelMinutes" }).lean();
  const minutes = Number(timeoutDoc?.value ?? fallbackDoc?.value);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 30;
};

/**
 * Cancels pending online-payment orders whose payment never completed and
 * releases their reserved stock.  [B1 / auto-expiry]
 *
 * Safe for multiple instances: each order is claimed atomically inside
 * releaseOrderReservation(); a second worker gets skipped=true and does
 * nothing. Orders that reached paid/COD/delivered are never touched.
 */
const runAutoExpireCycle = async () => {
  const timeoutMinutes = await getAutoExpireMinutes();
  const cutoff = new Date(Date.now() - timeoutMinutes * 60 * 1000);
  const orders = await Order.find({
    orderStatus: "pending",
    paymentStatus: { $in: ["pending", "failed"] },
    paymentMethod: { $in: ["ONLINE", "SSLCOMMERZ", "EMI"] },
    stockFinalized: { $ne: true },
    createdAt: { $lt: cutoff },
  }).select("_id").lean();

  let expired = 0;
  for (const order of orders) {
    const result = await orderService.releaseOrderReservation(order._id, {
      paymentStatus: "failed",
      note: `Payment not completed within ${timeoutMinutes} minutes - order expired`,
      source: "auto-expiry",
    });
    if (result && result.released) expired += 1;
  }
  return expired;
};

export const expirePendingOrder = async (orderId, minutes) => {
  const timeoutMinutes = Number(minutes) > 0 ? Number(minutes) : await getAutoExpireMinutes();
  return orderService.releaseOrderReservation(orderId, {
    paymentStatus: "failed",
    note: `Payment not completed within ${timeoutMinutes} minutes - order expired`,
    source: "auto-expiry",
  });
};

export const runAutoExpireNow = () => runAutoExpireCycle();

export const startAutoExpireJob = () => {
  if (autoExpireTimer) return;
  autoExpireTimer = setInterval(async () => {
    try {
      await runAutoExpireCycle();
    } catch (err) {
      console.error("Auto-expire job error:", err.message);
    }
  }, 5 * 60 * 1000);
};

// Run the auto-expire cycle once on boot (safe to call multiple times; each order is claimed atomically)
export const runAutoExpireOnce = async () => {
  try {
    const count = await runAutoExpireCycle();
    if (count > 0) console.log(`Auto-expire on boot: cancelled ${count} pending online orders`);
  } catch (err) {
    console.error("Auto-expire on boot error:", err.message);
  }
};

export const stopAutoExpireJob = () => {
  if (autoExpireTimer) {
    clearInterval(autoExpireTimer);
    autoExpireTimer = null;
  }
};
