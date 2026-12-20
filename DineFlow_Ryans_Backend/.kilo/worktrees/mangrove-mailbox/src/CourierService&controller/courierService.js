import CourierProvider from "../model/CourierProvider.js";
import Shipment from "../model/Shipment.js";
import Order from "../model/Order.js";
import Warehouse from "../model/Warehouse.js";
import FinancialTransaction from "../model/FinancialTransaction.js";
import { randomBytes } from "node:crypto";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import { withTransaction } from "../utils/transaction.js";
import { assertWarehouseAccess, employeeWarehouseFilter } from "../utils/employeeRegionAccess.js";
import * as orderService from "../OrderService&controller/orderService.js";

// ============================================================
// Courier Provider Adapter Architecture
// ============================================================

// Base adapter - all courier adapters extend this
class CourierAdapter {
  constructor(provider) {
    this.provider = provider;
  }

  async bookShipment(shipmentData) {
    throw new AppError(`Booking not implemented for courier: ${this.provider.name}`, 501);
  }

  async trackShipment(trackingNumber) {
    throw new AppError(`Tracking not supported for courier: ${this.provider.name}`, 501);
  }

  async updateStatus(trackingNumber, status) {
    throw new AppError(`Status update not supported for courier: ${this.provider.name}`, 501);
  }
}

// Manual adapter - no external API, honest manual workflow
class ManualAdapter extends CourierAdapter {
  async bookShipment(shipmentData) {
    return {
      courierReference: null,
      trackingNumber: shipmentData.trackingNumber || `MAN-${Date.now()}`,
      status: "booked",
      note: "Manual booking - no API integration configured",
    };
  }

  async trackShipment(trackingNumber) {
    return {
      trackingNumber,
      status: "unknown",
      note: "Manual courier - tracking not available via API",
    };
  }
}

// API adapter base - for Pathao, Steadfast, RedX, International, etc.
// Subclasses implement real provider API calls. Every adapter method throws an
// AppError when the provider is not configured or the call is not implemented -
// failures are never silently swallowed.
class ApiAdapter extends CourierAdapter {
  constructor(provider, config) {
    super(provider);
    this.config = config;
  }

  async bookShipment(shipmentData) {
    this._assertConfigured();
    throw new AppError(`API booking not implemented for courier: ${this.provider.name}`, 501);
  }

  async trackShipment(trackingNumber) {
    this._assertConfigured();
    throw new AppError(`API tracking not implemented for courier: ${this.provider.name}`, 501);
  }

  async updateStatus(trackingNumber, status) {
    this._assertConfigured();
    throw new AppError(`API status update not implemented for courier: ${this.provider.name}`, 501);
  }

  _assertConfigured() {
    const missing = (this.provider.requiredEnvVars || []).filter((v) => !process.env[v]);
    if (missing.length) {
      throw new AppError(`${this.provider.name} is not configured (missing env vars: ${missing.join(", ")})`, 503);
    }
  }
}

// Pathao adapter
class PathaoAdapter extends ApiAdapter {
  async bookShipment(shipmentData) {
    this._assertConfigured();
    // Real Pathao endpoint: POST /v1/shipment/create (key: PATHAO_API_KEY)
    throw new AppError("Pathao booking API not implemented", 501);
  }
  async trackShipment(trackingNumber) {
    this._assertConfigured();
    throw new AppError("Pathao tracking API not implemented", 501);
  }
  async updateStatus(trackingNumber, status) {
    this._assertConfigured();
    throw new AppError("Pathao status update not implemented", 501);
  }
}

// Steadfast adapter
class SteadfastAdapter extends ApiAdapter {
  async bookShipment(shipmentData) {
    this._assertConfigured();
    throw new AppError("Steadfast booking API not implemented", 501);
  }
  async trackShipment(trackingNumber) {
    this._assertConfigured();
    throw new AppError("Steadfast tracking API not implemented", 501);
  }
  async updateStatus(trackingNumber, status) {
    this._assertConfigured();
    throw new AppError("Steadfast status update not implemented", 501);
  }
}

// RedX adapter
class RedXAdapter extends ApiAdapter {
  async bookShipment(shipmentData) {
    this._assertConfigured();
    throw new AppError("RedX booking API not implemented", 501);
  }
  async trackShipment(trackingNumber) {
    this._assertConfigured();
    throw new AppError("RedX tracking API not implemented", 501);
  }
  async updateStatus(trackingNumber, status) {
    this._assertConfigured();
    throw new AppError("RedX status update not implemented", 501);
  }
}

// International (cross-border) adapter
class InternationalAdapter extends ApiAdapter {
  async bookShipment(shipmentData) {
    this._assertConfigured();
    throw new AppError("International booking API not implemented", 501);
  }
  async trackShipment(trackingNumber) {
    this._assertConfigured();
    throw new AppError("International tracking API not implemented", 501);
  }
  async updateStatus(trackingNumber, status) {
    this._assertConfigured();
    throw new AppError("International status update not implemented", 501);
  }
}

// Adapter registry - keyed by provider name (lowercase), with fallback to
// provider.type ("api" / "manual").
const adapterRegistry = new Map();
adapterRegistry.set("manual", (provider) => new ManualAdapter(provider));
adapterRegistry.set("pathao", (provider) => new PathaoAdapter(provider));
adapterRegistry.set("steadfast", (provider) => new SteadfastAdapter(provider));
adapterRegistry.set("redx", (provider) => new RedXAdapter(provider));
adapterRegistry.set("international", (provider) => new InternationalAdapter(provider));

export const registerAdapter = (type, factory) => {
  adapterRegistry.set(type, factory);
};

export const getAdapter = (provider) => {
  // Resolve by provider name first (Pathao / Steadfast / RedX / International),
  // then fall back to provider.type ("manual" / "api").
  const byName = adapterRegistry.get(String(provider.name || "").toLowerCase());
  if (byName) return byName(provider);
  const factory = adapterRegistry.get(provider.type);
  if (!factory) {
    throw new AppError(`No adapter registered for courier: ${provider.name} (type: ${provider.type})`, 501);
  }
  return factory(provider);
};

// Check which env vars are configured for a provider
export const checkProviderConfig = (provider) => {
  const missing = [];
  for (const envVar of provider.requiredEnvVars || []) {
    if (!process.env[envVar]) {
      missing.push(envVar);
    }
  }
  return {
    configured: missing.length === 0,
    missing,
    provider: provider.name,
  };
};

// ============================================================
// Courier Provider CRUD
// ============================================================

export const listCourierProviders = async (q = {}) => {
  const filter = {};
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  if (q.type) filter.type = q.type;
  if (q.search) {
    filter.$or = [
      { name: { $regex: q.search, $options: "i" } },
      { displayName: { $regex: q.search, $options: "i" } },
    ];
  }
  const providers = await CourierProvider.find(filter).sort({ name: 1 });
  // Attach runtime config status (never secrets)
  const enriched = providers.map((p) => {
    const obj = p.toObject ? p.toObject() : p;
    obj.isConfigured = checkProviderConfig(p).configured;
    return obj;
  });
  return { items: enriched, total: enriched.length };
};

export const getCourierProvider = async (id) => {
  const provider = await CourierProvider.findById(id);
  if (!provider) throw new AppError("Courier provider not found", 404);
  const obj = provider.toObject ? provider.toObject() : provider;
  obj.isConfigured = checkProviderConfig(provider).configured;
  obj.missingEnvVars = checkProviderConfig(provider).missing;
  return obj;
};

export const createCourierProvider = async (body, actor, req = null) => {
  const { name, type, requiredEnvVars, ...rest } = body;
  if (type === "api" && (!requiredEnvVars || requiredEnvVars.length === 0)) {
    throw new AppError("API courier providers must specify required environment variables", 400);
  }
  const existing = await CourierProvider.findOne({ name });
  if (existing) throw new AppError("Courier provider with this name already exists", 409);
  const provider = await CourierProvider.create({ ...body, requiredEnvVars: requiredEnvVars || [] });
  try {
    await auditLog({
      user: actor,
      action: "courier.create",
      entity: "CourierProvider",
      entityId: provider._id,
      changes: { name, type },
      req,
    });
  } catch (e) {
    /* audit log failure is non-fatal */
  }
  return provider;
};

export const updateCourierProvider = async (id, body, actor, req = null) => {
  const provider = await CourierProvider.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  if (!provider) throw new AppError("Courier provider not found", 404);
  try {
    await auditLog({
      user: actor,
      action: "courier.update",
      entity: "CourierProvider",
      entityId: id,
      changes: body,
      req,
    });
  } catch (e) {
    /* ignore */
  }
  return provider;
};

export const deleteCourierProvider = async (id, actor, req = null) => {
  const shipmentCount = await Shipment.countDocuments({ courierProvider: id });
  if (shipmentCount > 0) {
    throw new AppError("Cannot delete courier provider with existing shipments", 409);
  }
  const provider = await CourierProvider.findByIdAndDelete(id);
  if (!provider) throw new AppError("Courier provider not found", 404);
  try {
    await auditLog({
      user: actor,
      action: "courier.delete",
      entity: "CourierProvider",
      entityId: id,
      changes: { name: provider.name },
      req,
    });
  } catch (e) {
    /* ignore */
  }
  return provider;
};

// ============================================================
// Shipment Operations
// ============================================================

const shipmentNo = () => `SHIP-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;

export const listShipments = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.courierProvider) filter.courierProvider = q.courierProvider;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (q.search) {
    filter.$or = [
      { shipmentNumber: { $regex: q.search, $options: "i" } },
      { orderNumber: { $regex: q.search, $options: "i" } },
      { trackingNumber: { $regex: q.search, $options: "i" } },
      { courierReference: { $regex: q.search, $options: "i" } },
    ];
  }
  // Regional scoping for non-admin employees
  if (user && user.isEmployee() && user.role !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(user);
    if (warehouseIds.length === 0) {
      return { items: [], total: 0, page: 1, pages: 0 };
    }
    filter.warehouse = { $in: warehouseIds };
  }
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Shipment.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("order", "orderNumber paymentMethod total shippingAddress")
      .populate("courierProvider", "name type")
      .populate("warehouse", "name code")
      .populate("createdBy", "name role employeeId"),
    Shipment.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const listReadyShipmentOrders = async (user) => {
  const warehouseFilter = await employeeWarehouseFilter(user);
  const filter = {
    orderStatus: "packed",
    ...warehouseFilter,
    warehouse: {
      ...(warehouseFilter.warehouse || {}),
      $exists: true,
      $ne: null,
    },
  };
  const existingOrderIds = await Shipment.distinct("order");
  if (existingOrderIds.length) filter._id = { $nin: existingOrderIds };

  const [items, total] = await Promise.all([
    Order.find(filter)
      .select("orderNumber orderStatus paymentMethod total warehouse createdAt")
      .populate("warehouse", "name code")
      .sort({ createdAt: 1 })
      .limit(200)
      .lean(),
    Order.countDocuments(filter),
  ]);
  return { items, total, limit: 200 };
};

export const listCustomerContactFollowUps = async (user, q = {}) => {
  const warehouseFilter = await employeeWarehouseFilter(user);
  const view = String(q.view || "needs-action");
  let filter;
  if (view === "scheduled") {
    filter = { ...warehouseFilter, customerContactStatus: { $in: ["scheduled", "waiting-customer"] } };
  } else if (view === "resolved") {
    filter = { ...warehouseFilter, customerContactStatus: "resolved", "customerContactLogs.0": { $exists: true } };
  } else {
    filter = {
      ...warehouseFilter,
      $or: [
        { status: "failed-delivery", customerContactStatus: { $nin: ["resolved", "scheduled", "waiting-customer"] } },
        { customerContactStatus: "no-answer" },
      ],
    };
  }
  const [items, total] = await Promise.all([
    Shipment.find(filter)
      .populate({ path: "order", select: "orderNumber paymentMethod total user", populate: { path: "user", select: "name phone" } })
      .populate("warehouse", "name code")
      .populate("customerContactLogs.contactedBy", "name role")
      .sort(view === "scheduled" ? { "customerContactLogs.nextFollowUpAt": 1 } : { failedAt: -1, updatedAt: -1 })
      .limit(100)
      .lean(),
    Shipment.countDocuments(filter),
  ]);
  return { items, total };
};

export const recordCustomerContact = async (id, body, actor, req = null) => {
  const allowedOutcomes = ["resolved", "no-answer", "rescheduled", "waiting-customer"];
  const outcome = String(body?.outcome || "");
  const note = String(body?.note || "").trim();
  const nextFollowUpAt = body?.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null;
  if (!allowedOutcomes.includes(outcome)) {
    throw new AppError("Select a valid customer contact outcome", 400);
  }
  if (!note) throw new AppError("Add a short note about the customer contact", 400);
  if (outcome !== "resolved" && (!nextFollowUpAt || Number.isNaN(nextFollowUpAt.getTime()) || nextFollowUpAt <= new Date())) {
    throw new AppError("Choose a future follow-up date and time", 400);
  }

  const shipment = await Shipment.findById(id);
  if (!shipment) throw new AppError("Shipment not found", 404);
  if (!shipment.warehouse) throw new AppError("Shipment has no warehouse scope", 403);
  await assertWarehouseAccess(actor, shipment.warehouse);
  if (shipment.status !== "failed-delivery") {
    throw new AppError("Customer delivery follow-up is only available for failed deliveries", 409);
  }

  const contactStatus = outcome === "resolved"
    ? "resolved"
    : outcome === "waiting-customer"
      ? "waiting-customer"
      : "scheduled";
  shipment.customerContactStatus = contactStatus;
  shipment.customerContactLogs.push({
    outcome,
    note,
    nextFollowUpAt: outcome === "resolved" ? undefined : nextFollowUpAt,
    contactedAt: new Date(),
    contactedBy: actor._id,
    contactedByName: actor.name,
  });
  shipment.updatedBy = actor._id;
  shipment.updatedByName = actor.name;
  await shipment.save();

  await auditLog({
    user: actor,
    action: "shipment.customer-contact",
    entity: "Shipment",
    entityId: shipment._id,
    changes: { shipmentNumber: shipment.shipmentNumber, outcome, nextFollowUpAt },
    req,
  });
  return shipment;
};

export const getShipment = async (id, user = null) => {
  const shipment = await Shipment.findById(id)
    .populate("order", "orderNumber paymentMethod total shippingAddress user")
    .populate("courierProvider", "name type")
    .populate("warehouse", "name code address phone email")
    .populate("createdBy", "name role employeeId");
  if (!shipment) throw new AppError("Shipment not found", 404);

  // Regional access check for non-admin employees
  if (user && user.isEmployee() && user.role !== "admin") {
    await assertWarehouseAccess(user, shipment.warehouse._id);
  }

  return shipment;
};

export const createShipment = async (body, actor, req = null) => {
  const {
    orderId,
    courierProviderId,
    warehouseId,
    trackingNumber,
    shippingCharge,
    courierCost,
    codAmountExpected,
    notes,
    idempotencyKey,
  } = body;

  if (!orderId) throw new AppError("Order is required", 400);
  if (!warehouseId) throw new AppError("Warehouse is required", 400);

  return withTransaction(async (session) => {
    // Idempotency check
    if (idempotencyKey) {
      const existing = await Shipment.findOne({ idempotencyKey }).session(session);
      if (existing) return existing;
    }

    const order = await Order.findById(orderId).session(session);
    if (!order) throw new AppError("Order not found", 404);
    if (order.orderStatus === "delivered" || order.orderStatus === "cancelled") {
      throw new AppError(`Cannot create shipment for order that is ${order.orderStatus}`, 400);
    }

    const provider = courierProviderId
      ? await CourierProvider.findById(courierProviderId).session(session)
      : { name: "Manual", type: "manual", isActive: true };
    if (!provider || !provider.isActive) throw new AppError("Courier provider not found or inactive", 404);

    const warehouse = await Warehouse.findById(warehouseId).session(session);
    if (!warehouse || !warehouse.isActive) throw new AppError("Warehouse not found or inactive", 404);

    // Regional access check
    if (actor.role !== "admin") {
      await assertWarehouseAccess(actor, warehouseId, session);
    }

    // Check for existing shipment for this order
    const existingShipment = await Shipment.findOne({ order: orderId }).session(session);
    if (existingShipment) {
      throw new AppError("A shipment already exists for this order", 409);
    }

    const expectedCOD = codAmountExpected === undefined || codAmountExpected === null || codAmountExpected === ""
      ? Number(order.total) || 0
      : Number(codAmountExpected);
    if (!Number.isFinite(expectedCOD) || expectedCOD < 0) {
      throw new AppError("Invalid expected COD amount", 400);
    }

    // Use provider adapter to book (manual or API)
    const adapter = getAdapter(provider);
    const booking = await adapter.bookShipment({
      trackingNumber,
      orderNumber: order.orderNumber,
      shippingAddress: order.shippingAddress,
      codAmountExpected: expectedCOD,
    });

    const shipment = await Shipment.create([
      {
        shipmentNumber: shipmentNo(),
        order: order._id,
        orderNumber: order.orderNumber,
        courierProvider: provider._id || undefined,
        courierProviderName: provider.name,
        courierReference: booking.courierReference || null,
        trackingNumber: booking.trackingNumber || trackingNumber || null,
        warehouse: warehouse._id,
        status: booking.status || "booked",
        shippingCharge: Number(shippingCharge) || 0,
        courierCost: Number(courierCost) || 0,
        codAmountExpected: expectedCOD,
        codAmountCollected: 0,
        codSettlementStatus: "pending",
        deliveryAddress: {
          name: order.shippingAddress.name,
          phone: order.shippingAddress.phone,
          address: order.shippingAddress.address,
          division: order.shippingAddress.division,
          district: order.shippingAddress.district,
          city: order.shippingAddress.city,
          area: order.shippingAddress.area,
        },
        notes,
        createdBy: actor._id,
        createdByName: actor.name,
        idempotencyKey: idempotencyKey || undefined,
      },
    ], { session });

    await shipment[0].save({ session });

    try {
      await auditLog({
        user: actor,
        action: "shipment.create",
        entity: "Shipment",
        entityId: shipment[0]._id,
        changes: {
          shipmentNumber: shipment[0].shipmentNumber,
          orderNumber: order.orderNumber,
          courierProvider: provider.name,
          status: shipment[0].status,
        },
        req,
      });
    } catch (e) {
      /* ignore */
    }

    return shipment[0];
  });
};

export const createShipmentsBulk = async (body, actor, req = null) => {
  const rawOrderIds = body?.orderIds;
  if (!Array.isArray(rawOrderIds) || rawOrderIds.length === 0) {
    throw new AppError("Select at least one packed order", 400);
  }
  if (rawOrderIds.length > 200) {
    throw new AppError("Bulk shipment creation is limited to 200 orders", 400);
  }
  if (rawOrderIds.some((id) => typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) {
    throw new AppError("One or more selected order IDs are invalid", 400);
  }
  const orderIds = [...new Set(rawOrderIds.map((id) => id.toLowerCase()))];
  if (orderIds.length !== rawOrderIds.length) {
    throw new AppError("Duplicate orders are not allowed", 400);
  }

  const created = [];
  const failed = [];
  for (const orderId of orderIds) {
    let orderNumber = "";
    try {
      const order = await Order.findById(orderId)
        .select("orderNumber orderStatus paymentMethod total warehouse")
        .lean();
      if (!order) throw new AppError("Order not found", 404);
      orderNumber = order.orderNumber || "";
      if (order.orderStatus !== "packed") {
        throw new AppError("Order is no longer packed and ready to ship", 409);
      }
      if (!order.warehouse) {
        throw new AppError("Order has no warehouse assigned", 400);
      }

      const shipment = await createShipment({
        orderId,
        warehouseId: String(order.warehouse._id || order.warehouse),
        courierProviderId: body.courierProviderId || undefined,
        codAmountExpected: order.paymentMethod === "COD" ? Number(order.total) || 0 : 0,
      }, actor, req);
      created.push({
        orderId,
        orderNumber,
        shipmentNumber: shipment.shipmentNumber,
      });
    } catch (error) {
      failed.push({
        orderId,
        orderNumber,
        message: error.message || "Shipment creation failed",
        statusCode: error.statusCode || 500,
      });
    }
  }

  return { total: orderIds.length, created, failed };
};

export const updateShipmentStatus = async (id, { status, note, recordedBy }, actor, req = null) => {
  const syncItems = [];
  const shipment = await withTransaction(async (session) => {
    const shipment = await Shipment.findById(id).session(session);
    if (!shipment) throw new AppError("Shipment not found", 404);

    const validStatuses = ["booked", "picked-up", "in-transit", "out-for-delivery", "delivered", "failed-delivery", "cancelled", "returned"];
    if (!validStatuses.includes(status)) {
      throw new AppError(`Invalid shipment status: ${status}`, 400);
    }
    if (status === "failed-delivery" && !String(note || "").trim()) {
      throw new AppError("A reason is required for failed delivery", 400);
    }

    // Regional access check
    if (actor.role !== "admin") {
      await assertWarehouseAccess(actor, shipment.warehouse, session);
    }

    const previousStatus = shipment.status;
    shipment.status = status;
    shipment.updatedBy = actor._id;
    shipment.updatedByName = actor.name;

    // Track timestamps
    if (status === "delivered") {
      shipment.deliveredAt = new Date();
      shipment.customerContactStatus = "resolved";
    } else if (status === "failed-delivery") {
      shipment.failedAt = new Date();
      shipment.failureReason = String(note).trim();
      shipment.customerContactStatus = "needed";
    } else if (status === "picked-up" || status === "in-transit") {
      shipment.shippedAt = shipment.shippedAt || new Date();
    } else if (status === "cancelled" || status === "returned") {
      shipment.customerContactStatus = "resolved";
    }

    // Record delivery attempt
    if (status === "delivered" || status === "failed-delivery" || status === "returned") {
      shipment.deliveryAttempts.push({
        attemptedAt: new Date(),
        status: status === "returned" ? "returned" : status === "delivered" ? "delivered" : "failed",
        note,
        recordedBy: actor._id,
        recordedByName: actor.name,
      });
    }

    await shipment.save({ session });

    // Keep the order lifecycle in sync with the courier. The order status is
    // changed ONLY through orderService.updateStatus so stock finalisation,
    // deliveredAt and the status history behave exactly like the manual path.
    if (status === "delivered") {
      const order = await Order.findById(shipment.order).session(session);
      if (order && ["shipped", "out-for-delivery", "failed-delivery"].includes(order.orderStatus)) {
        syncItems.push({ orderId: order._id, status: "delivered", note: note || `Delivered via courier ${shipment.courierProviderName}` });
      }
    } else if (status === "failed-delivery") {
      const order = await Order.findById(shipment.order).session(session);
      if (order && ["shipped", "out-for-delivery"].includes(order.orderStatus)) {
        syncItems.push({ orderId: order._id, status: "failed-delivery", note: note || "Delivery attempt failed" });
      }
    } else if (status === "picked-up" || status === "in-transit") {
      const order = await Order.findById(shipment.order).session(session);
      if (order && ["packed", "ready-for-dispatch"].includes(order.orderStatus)) {
        syncItems.push({ orderId: order._id, status: "shipped", note: note || `Picked up by courier ${shipment.courierProviderName}` });
      }
    }

    return shipment;
  });

  // After commit: drive the order through its own lifecycle (stock finalise,
  // deliveredAt, history). Errors are surfaced to the caller.
  for (const item of syncItems) {
    await orderService.updateStatus(item.orderId, { status: item.status, note: item.note }, actor);
  }

  try {
    await auditLog({
      user: actor,
      action: "shipment.status.change",
      entity: "Shipment",
      entityId: shipment._id,
      changes: { shipmentNumber: shipment.shipmentNumber, to: status, note },
      req,
    });
  } catch (e) {
    /* ignore */
  }

  return shipment;
};

export const recordDeliveryAttempt = async (id, { attemptStatus, note, location }, actor, req = null) => {
  const shipment = await Shipment.findById(id);
  if (!shipment) throw new AppError("Shipment not found", 404);

  if (actor.role !== "admin") {
    await assertWarehouseAccess(actor, shipment.warehouse);
  }

  shipment.deliveryAttempts.push({
    attemptedAt: new Date(),
    status: attemptStatus,
    note,
    location,
    recordedBy: actor._id,
    recordedByName: actor.name,
  });

  if (attemptStatus === "failed") {
    shipment.status = "failed-delivery";
    shipment.failedAt = new Date();
    shipment.customerContactStatus = "needed";
  } else if (attemptStatus === "returned") {
    shipment.status = "returned";
    shipment.customerContactStatus = "resolved";
  } else if (attemptStatus === "delivered") {
    shipment.status = "delivered";
    shipment.deliveredAt = new Date();
    shipment.customerContactStatus = "resolved";
  }

  await shipment.save();

  try {
    await auditLog({
      user: actor,
      action: "shipment.delivery.attempt",
      entity: "Shipment",
      entityId: shipment._id,
      changes: { shipmentNumber: shipment.shipmentNumber, attemptStatus, note },
      req,
    });
  } catch (e) {
    /* ignore */
  }

  return shipment;
};

export const decideFailedDelivery = async (id, { decision, reason }, actor, req = null) => {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) throw new AppError("A reason is required for a failed-delivery decision", 400);
  if (!["retry", "return-to-origin", "cancel"].includes(decision)) {
    throw new AppError("Decision must be retry, return-to-origin, or cancel", 400);
  }
  const shipment = await Shipment.findById(id);
  if (!shipment) throw new AppError("Shipment not found", 404);
  if (shipment.status !== "failed-delivery") {
    throw new AppError("A failed-delivery decision can only be made for failed shipments", 409);
  }
  if (actor.role !== "admin") await assertWarehouseAccess(actor, shipment.warehouse);
  const order = await Order.findById(shipment.order);
  if (!order) throw new AppError("Shipment order not found", 409);
  if (decision !== "cancel" && order.orderStatus !== "failed-delivery") {
    throw new AppError("Shipment order is not in failed-delivery state", 409);
  }

  const nextStatus = decision === "retry"
    ? "out-for-delivery"
    : decision === "return-to-origin" ? "returned" : "cancelled";
  shipment.status = nextStatus;
  shipment.failureReason = cleanReason;
  shipment.updatedBy = actor._id;
  shipment.updatedByName = actor.name;
  if (decision === "retry") {
    shipment.deliveryAttempts.push({
      attemptedAt: new Date(),
      status: "attempted",
      note: cleanReason,
      recordedBy: actor._id,
      recordedByName: actor.name,
    });
  } else if (decision === "return-to-origin") {
    shipment.deliveryAttempts.push({
      attemptedAt: new Date(),
      status: "returned",
      note: cleanReason,
      recordedBy: actor._id,
      recordedByName: actor.name,
    });
  }
  await shipment.save();

  if (decision === "retry") await orderService.updateStatus(order._id, { status: "out-for-delivery", note: cleanReason }, actor);
  if (decision === "return-to-origin") await orderService.returnFailedOrderToOrigin(order._id, cleanReason, actor);

  await auditLog({
    user: actor,
    action: "shipment.failed_delivery.decision",
    entity: "Shipment",
    entityId: shipment._id,
    changes: { shipmentNumber: shipment.shipmentNumber, decision, reason: cleanReason, status: nextStatus },
    req,
  });
  return shipment;
};

export const recordCODCollection = async (id, { amountCollected, settlementStatus }, actor, req = null) => {
  return withTransaction(async (session) => {
    const shipment = await Shipment.findById(id).session(session);
    if (!shipment) throw new AppError("Shipment not found", 404);

    if (actor.role !== "admin") {
      await assertWarehouseAccess(actor, shipment.warehouse, session);
    }

    const collected = Number(amountCollected);
    if (!Number.isFinite(collected) || collected < 0) {
      throw new AppError("Invalid COD amount collected", 400);
    }

    shipment.codAmountCollected = collected;
    shipment.codSettlementStatus = settlementStatus || "pending";

    await shipment.save({ session });

    try {
      await auditLog({
        user: actor,
        action: "shipment.cod.collect",
        entity: "Shipment",
        entityId: shipment._id,
        changes: {
          shipmentNumber: shipment.shipmentNumber,
          amountCollected: collected,
          settlementStatus: shipment.codSettlementStatus,
        },
        req,
      });
    } catch (e) {
      /* ignore */
    }

    return shipment;
  });
};

export const settleCOD = async (id, { settlementAmount, settlementReference, settlementDate }, actor, req = null) => {
  return withTransaction(async (session) => {
    const shipment = await Shipment.findById(id).session(session);
    if (!shipment) throw new AppError("Shipment not found", 404);

    if (actor.role !== "admin") {
      await assertWarehouseAccess(actor, shipment.warehouse, session);
    }

    if (shipment.codAmountExpected <= 0) {
      throw new AppError("This shipment has no COD amount to settle", 400);
    }

    if (shipment.codSettlementStatus === "settled") {
      throw new AppError("COD payment already settled", 409);
    }

    const settledAmount = Number(settlementAmount);
    if (!Number.isFinite(settledAmount) || settledAmount < 0) {
      throw new AppError("Invalid settlement amount", 400);
    }

    const expected = shipment.codAmountExpected;
    const courierCost = shipment.courierCost || 0;
    const discrepancy = expected - settledAmount - courierCost;

    shipment.codAmountCollected = settledAmount;
    shipment.codSettlementStatus = settledAmount >= expected - courierCost ? "settled" : settledAmount > 0 ? "partial" : "failed";
    shipment.codSettlementDate = settlementDate ? new Date(settlementDate) : new Date();
    shipment.codSettlementReference = settlementReference || null;

    await shipment.save({ session });

    // Create financial transaction for collected COD amount (only once, idempotent)
    if (settledAmount > 0) {
      const existingTx = await FinancialTransaction.findOne({ idempotencyKey: `cod-settlement:${shipment._id}` }).session(session);
      if (!existingTx) {
        await FinancialTransaction.create([{
          type: "payment_collection",
          amount: settledAmount,
          currency: "BDT",
          sourceType: "cod_settlement",
          sourceId: shipment._id,
          order: shipment.order,
          payment: null,
          warehouse: shipment.warehouse,
          idempotencyKey: `cod-settlement:${shipment._id}`,
          description: `COD settlement for shipment ${shipment.shipmentNumber}`,
        }], { session });
      }
    }

    try {
      await auditLog({
        user: actor,
        action: "shipment.cod.settle",
        entity: "Shipment",
        entityId: shipment._id,
        changes: {
          shipmentNumber: shipment.shipmentNumber,
          settlementAmount,
          settlementReference,
          settlementDate: shipment.codSettlementDate,
          discrepancy,
          codSettlementStatus: shipment.codSettlementStatus,
        },
        req,
      });
    } catch (e) {
      /* ignore */
    }

    return shipment;
  });
};

export const cancelShipment = async (id, { reason }, actor, req = null) => {
  const shipment = await Shipment.findById(id);
  if (!shipment) throw new AppError("Shipment not found", 404);

  if (actor.role !== "admin") {
    await assertWarehouseAccess(actor, shipment.warehouse);
  }

  if (["delivered", "cancelled", "returned"].includes(shipment.status)) {
    throw new AppError(`Cannot cancel a shipment that is ${shipment.status}`, 400);
  }

  shipment.status = "cancelled";
  shipment.failureReason = reason || "Cancelled by user";
  await shipment.save();

  try {
    await auditLog({
      user: actor,
      action: "shipment.cancel",
      entity: "Shipment",
      entityId: shipment._id,
      changes: { shipmentNumber: shipment.shipmentNumber, reason },
      req,
    });
  } catch (e) {
    /* ignore */
  }

  return shipment;
};

export const getShipmentAnalytics = async (q = {}, user = null) => {
  const filter = {};
  if (q.courierProvider) filter.courierProvider = q.courierProvider;
  if (q.warehouse) filter.warehouse = q.warehouse;
  if (user && user.isEmployee() && user.role !== "admin") {
    const warehouseIds = await getAssignedWarehouseIds(user);
    filter.warehouse = { $in: warehouseIds };
  }

  const byStatus = await Shipment.aggregate([
    { $match: filter },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const codStats = await Shipment.aggregate([
    { $match: { ...filter, codAmountExpected: { $gt: 0 } } },
    {
      $group: {
        _id: null,
        totalExpected: { $sum: "$codAmountExpected" },
        totalCollected: { $sum: "$codAmountCollected" },
        count: { $sum: 1 },
      },
    },
  ]);

  const financial = await Shipment.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        totalShippingCharge: { $sum: "$shippingCharge" },
        totalCourierCost: { $sum: "$courierCost" },
        count: { $sum: 1 },
      },
    },
  ]);

  return {
    byStatus,
    cod: codStats[0] || { totalExpected: 0, totalCollected: 0, count: 0 },
    financial: financial[0] || { totalShippingCharge: 0, totalCourierCost: 0, count: 0 },
  };
};

// Helper: get assigned warehouse IDs for an employee
async function getAssignedWarehouseIds(user) {
  const { getAssignedWarehouseIds: getIds } = await import("../utils/employeeRegionAccess.js");
  return getIds(user);
}
