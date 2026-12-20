import SystemSetting from "../model/SystemSetting.js";
import AppError from "./AppError.js";

// Canonical system-setting keys. Every business threshold, escalation window,
// feature flag and default must live here (or in SystemSetting) and never be
// hardcoded in request-handling logic. Values are the safe fallbacks used only
// when no SystemSetting row exists for the company.
export const DEFAULT_SETTINGS = {
  // ---- Team work-monitor SLAs (hours) ----
  "team.sla.order-processing-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 24,
    description: "Maximum hours an order-processing task may remain in its current state",
    isEditable: true,
  },
  "team.sla.pick-not-started-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 4,
    description: "Maximum hours an order-picking task may wait before work starts",
    isEditable: true,
  },
  "team.sla.packed-not-dispatched-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 24,
    description: "Maximum hours a packed task may wait before dispatch",
    isEditable: true,
  },
  "team.sla.purchase-request-pending-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 48,
    description: "Maximum hours a purchase-request review task may wait for approval",
    isEditable: true,
  },
  "team.sla.ticket-open-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 24,
    description: "Maximum hours a support-ticket task may remain open",
    isEditable: true,
  },
  "team.sla.return-inspection-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 48,
    description: "Maximum hours a return-inspection task may wait",
    isEditable: true,
  },
  "team.sla.grn-pending-hours": {
    category: "team-sla",
    type: "number",
    defaultValue: 24,
    description: "Maximum hours a goods-received-note task may wait",
    isEditable: true,
  },
  // ---- Approval thresholds ----
  "approval.purchase.L1_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 100000,
    description: "Branch manager can approve purchase requests up to this amount (base currency)",
    isEditable: true,
  },
  "approval.purchase.L2_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 500000,
    description: "Business owner approval required above L1_MAX up to this amount",
    isEditable: true,
  },
  "purchase.validation.MAX_QUANTITY": {
    category: "purchase",
    type: "number",
    defaultValue: 100000,
    description: "Maximum quantity allowed on a purchase request or purchase order line",
    isEditable: true,
  },
  "purchase.validation.MAX_UNIT_COST": {
    category: "purchase",
    type: "number",
    defaultValue: 1000000000,
    description: "Maximum unit cost allowed on a purchase request or purchase order line",
    isEditable: true,
  },
  "purchase.validation.MAX_TOTAL": {
    category: "purchase",
    type: "number",
    defaultValue: 1000000000,
    description: "Maximum calculated purchase request or purchase order total",
    isEditable: true,
  },
  "approval.refund.L1_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 50000,
    description: "Branch manager can approve refunds up to this amount",
    isEditable: true,
  },
  "approval.refund.L2_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 200000,
    description: "Accountant/owner approval required above L1_MAX up to this amount",
    isEditable: true,
  },
  "approval.stock.L1_PERCENT": {
    category: "approval",
    type: "number",
    defaultValue: 10,
    description: "Warehouse manager can adjust stock up to this percent of current balance",
    isEditable: true,
  },
  "approval.stock.L2_PERCENT": {
    category: "approval",
    type: "number",
    defaultValue: 25,
    description: "Branch manager approval required above L1_PERCENT up to this percent",
    isEditable: true,
  },
  "approval.campaign.L1_DISCOUNT": {
    category: "approval",
    type: "number",
    defaultValue: 20,
    description: "Branch manager can approve campaigns up to this discount percent",
    isEditable: true,
  },
  "approval.expense.L1_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 25000,
    description: "Branch manager can approve expenses up to this amount",
    isEditable: true,
  },
  "approval.expense.L2_MAX": {
    category: "approval",
    type: "number",
    defaultValue: 100000,
    description: "Legacy threshold retained for compatibility; expense approvals use L1_MAX",
    isEditable: true,
  },
  // ---- Three-way matching tolerance (PO <-> GRN <-> Supplier Invoice) ----
  "matching.tolerance.quantityPercent": {
    category: "matching",
    type: "number",
    defaultValue: 5,
    description: "Allowed percent variance between ordered, received, accepted and invoiced quantities before requiring approval",
    isEditable: true,
  },
  "matching.tolerance.unitCostPercent": {
    category: "matching",
    type: "number",
    defaultValue: 2,
    description: "Allowed percent variance between PO unit cost and invoiced unit cost before requiring approval",
    isEditable: true,
  },
  "matching.tolerance.totalAmountPercent": {
    category: "matching",
    type: "number",
    defaultValue: 5,
    description: "Allowed percent variance between PO total and invoiced total before requiring approval",
    isEditable: true,
  },
  "matching.requireApprovalOnMismatch": {
    category: "matching",
    type: "boolean",
    defaultValue: true,
    description: "Require accountant approval when three-way matching detects a variance beyond tolerance",
    isEditable: true,
  },
  // ---- Escalation windows (hours) ----
  "escalation.purchase.HOURS": {
    category: "escalation",
    type: "number",
    defaultValue: 24,
    description: "Hours before a pending purchase request escalates to the next approver",
    isEditable: true,
  },
  "escalation.refund.HOURS": {
    category: "escalation",
    type: "number",
    defaultValue: 24,
    description: "Hours before a pending refund escalates to the next approver",
    isEditable: true,
  },
  "escalation.stock.HOURS": {
    category: "escalation",
    type: "number",
    defaultValue: 24,
    description: "Hours before a pending stock adjustment escalates",
    isEditable: true,
  },
  "escalation.campaign.HOURS": {
    category: "escalation",
    type: "number",
    defaultValue: 24,
    description: "Hours before a pending campaign escalates",
    isEditable: true,
  },
  // ---- Feature flags ----
  "feature.international.enabled": {
    category: "feature",
    type: "boolean",
    defaultValue: true,
    description: "Enable international (non-Bangladesh) orders",
    isEditable: true,
  },
  "feature.cod.enabled": {
    category: "feature",
    type: "boolean",
    defaultValue: true,
    description: "Enable cash-on-delivery payment method",
    isEditable: true,
  },
  "feature.emi.enabled": {
    category: "feature",
    type: "boolean",
    defaultValue: false,
    description: "Enable EMI payment method",
    isEditable: true,
  },
  // ---- Order / payment ----
  "order.autoCancelMinutes": {
    category: "order",
    type: "number",
    defaultValue: 30,
    description: "Minutes after which an unpaid online order is auto-cancelled and stock released",
    isEditable: true,
  },
  "order.returnWindowDays": {
    category: "order",
    type: "number",
    defaultValue: 7,
    description: "Default return window in days from delivery",
    isEditable: true,
  },
  // ---- Shipping ----
  "shipping.insideDhaka": {
    category: "shipping",
    type: "number",
    defaultValue: 60,
    description: "Default shipping fee inside Dhaka (base currency)",
    isEditable: true,
  },
  "shipping.outsideDhaka": {
    category: "shipping",
    type: "number",
    defaultValue: 120,
    description: "Default shipping fee outside Dhaka (base currency)",
    isEditable: true,
  },
  "shipping.freeAbove": {
    category: "shipping",
    type: "number",
    defaultValue: 50000,
    description: "Free shipping threshold (base currency)",
    isEditable: true,
  },
  // ---- Stock / Inventory ----
  "stock.policy": {
    category: "stock",
    type: "string",
    defaultValue: "on_order",
    description: "When to reserve stock: on_order (at order placement) or on_payment (at payment receipt)",
    isEditable: true,
  },
  "stock.allowNegative": {
    category: "stock",
    type: "boolean",
    defaultValue: false,
    description: "Allow stock to go negative (override safety check)",
    isEditable: true,
  },
  "stock.lowStockThreshold": {
    category: "stock",
    type: "number",
    defaultValue: 5,
    description: "Default low stock alert threshold (units)",
    isEditable: true,
  },
  // ---- Currency / FX ----
  "order.defaultCurrency": {
    category: "currency",
    type: "string",
    defaultValue: "BDT",
    description: "Default display currency for orders",
    isEditable: true,
  },
  // ---- Security / Password policy ----
  "security.password.minLength": {
    category: "security",
    type: "number",
    defaultValue: 8,
    description: "Minimum password length for customer and employee accounts",
    isEditable: true,
  },
  "security.password.requireUppercase": {
    category: "security",
    type: "boolean",
    defaultValue: true,
    description: "Require at least one uppercase letter in passwords",
    isEditable: true,
  },
  "security.password.requireLowercase": {
    category: "security",
    type: "boolean",
    defaultValue: true,
    description: "Require at least one lowercase letter in passwords",
    isEditable: true,
  },
  "security.password.requireDigit": {
    category: "security",
    type: "boolean",
    defaultValue: true,
    description: "Require at least one digit in passwords",
    isEditable: true,
  },
  "security.password.requireSymbol": {
    category: "security",
    type: "boolean",
    defaultValue: false,
    description: "Require at least one symbol in passwords",
    isEditable: true,
  },
  "security.session.jwtExpiresIn": {
    category: "security",
    type: "string",
    defaultValue: "7d",
    description: "JWT access token expiry (e.g. 7d, 24h)",
    isEditable: true,
  },
  "security.session.refreshRotation": {
    category: "security",
    type: "boolean",
    defaultValue: true,
    description: "Rotate refresh tokens on each use (refresh token reuse detection)",
    isEditable: true,
  },
  "security.rateLimit.enabled": {
    category: "security",
    type: "boolean",
    defaultValue: true,
    description: "Enable express-rate-limit on API routes",
    isEditable: true,
  },
  // ---- Audit / Operations ----
  "audit.log.retentionDays": {
    category: "audit",
    type: "number",
    defaultValue: 365,
    description: "Days to retain audit log entries before cleanup",
    isEditable: true,
  },
  "audit.log.immutable": {
    category: "audit",
    type: "boolean",
    defaultValue: true,
    description: "Audit log entries are append-only; edit/delete routes must not exist",
    isEditable: false,
  },
};

// Coerce a stored Mixed value to the declared type.
const coerce = (type, value) => {
  if (value === null || value === undefined) return value;
  switch (type) {
    case "number":
      const n = Number(value);
      return Number.isFinite(n) ? n : value;
    case "boolean":
      if (typeof value === "boolean") return value;
      if (typeof value === "string") return value.toLowerCase() === "true";
      return Boolean(value);
    case "json":
      if (typeof value === "object") return value;
      try { return JSON.parse(value); } catch { return value; }
    default:
      return String(value);
  }
};

export const getSettingKeyDefaults = () => Object.entries(DEFAULT_SETTINGS);

/**
 * Ensure every canonical default setting exists as a SystemSetting row for the
 * company. Missing keys are inserted with their default value; existing rows
 * are never overwritten. Returns the count of newly created rows.
 */
export const ensureDefaultSettings = async (companyId, session = null) => {
  let created = 0;
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    const exists = await SystemSetting.findOne({ company: companyId, key })
      .session(session || null)
      .lean();
    if (!exists) {
      await SystemSetting.create([{
        company: companyId,
        key,
        value: def.defaultValue,
        type: def.type,
        category: def.category,
        description: def.description,
        isEditable: def.isEditable,
        isActive: true,
      }], { session });
      created += 1;
    }
  }
  return created;
};

/**
 * Read a typed system setting for a company. Returns the stored value coerced
 * to its declared type, or `fallback` when no row exists. Never throws for a
 * missing setting.
 */
export const getSettingValue = async (companyId, key, fallback = null, session = null) => {
  const doc =
    await SystemSetting.findOne({ company: companyId, key, isActive: true })
      .session(session || null)
      .lean();
  if (!doc) return fallback;
  return coerce(doc.type, doc.value);
};

/**
 * Read a typed system setting and throw when missing. Use for settings that
 * must be configured before a workflow can run.
 */
export const getSettingRequired = async (companyId, key, session = null) => {
  const doc =
    await SystemSetting.findOne({ company: companyId, key, isActive: true })
      .session(session || null)
      .lean();
  if (!doc) throw new AppError(`Required system setting not configured: ${key}`, 409);
  return coerce(doc.type, doc.value);
};

export default {
  DEFAULT_SETTINGS,
  getSettingKeyDefaults,
  ensureDefaultSettings,
  getSettingValue,
  getSettingRequired,
};
