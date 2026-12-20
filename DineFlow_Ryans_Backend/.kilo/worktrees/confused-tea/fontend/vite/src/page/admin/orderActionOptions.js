const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "picking",
  "packed",
  "ready-for-dispatch",
  "shipped",
  "out-for-delivery",
  "failed-delivery",
  "delivered",
  "cancelled",
  "returned",
  "refunded",
];

const OPERATIONAL_STATUSES = ["processing", "packed", "shipped", "delivered"];
const BRANCH_MANAGER_STATUSES = ["processing", "shipped", "delivered"];
const OPERATIONAL_ROLES = new Set(["operations-manager", "warehouse-operator"]);
const REFUND_ROLES = new Set(["business-owner", "accountant"]);

const formatLabel = (status) => status === "refunded"
  ? "Refund"
  : status.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export const getOrderActionOptions = (role) => {
  const normalizedRole = String(role || "").trim().toLowerCase().replace(/_/g, "-");
  let statuses;

  if (normalizedRole === "branch-manager") {
    statuses = BRANCH_MANAGER_STATUSES;
  } else if (OPERATIONAL_ROLES.has(normalizedRole)) {
    statuses = OPERATIONAL_STATUSES;
  } else if (REFUND_ROLES.has(normalizedRole)) {
    statuses = ORDER_STATUSES;
  } else if (normalizedRole === "admin" || normalizedRole === "super-admin") {
    statuses = ORDER_STATUSES.filter((status) => !["cancelled", "refunded"].includes(status));
  } else {
    return [];
  }

  return statuses.map((value) => ({ value, label: formatLabel(value) }));
};
