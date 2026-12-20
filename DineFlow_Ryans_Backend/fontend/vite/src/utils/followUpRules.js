// Follow-up business rules shared by staff pages.
//
// IMPORTANT: the persisted `orderStatus` from the backend is the single source
// of truth for whether a delivery address can still be corrected. The frontend
// never derives the lock state from a button click, a color, or local state.

export const FOLLOW_UP_ROLES = ["admin", "sales-representative", "branch-manager", "operations-manager"];

// Statuses in which the product has NOT yet been loaded into the delivery
// vehicle from the showroom. "shipped" means the courier has picked the order
// up, i.e. the product is on the vehicle; from that point the address is locked.
export const DELIVERY_ADDRESS_EDITABLE_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "picking",
  "packed",
  "ready-for-dispatch",
];

export const VEHICLE_LOCK_MESSAGE =
  "Delivery address cannot be changed because the product has already been loaded into the delivery vehicle.";

export const DELIVERY_ADDRESS_FIELDS = [
  "name", "email", "phone", "address", "division", "district", "city", "area", "addressType",
];

export const isFollowUpRole = (role) =>
  FOLLOW_UP_ROLES.includes(String(role || "").trim().toLowerCase().replace(/[_\s]+/g, "-"));

export const isDeliveryAddressLocked = (orderStatus) =>
  !DELIVERY_ADDRESS_EDITABLE_STATUSES.includes(String(orderStatus || "").trim().toLowerCase());

export const pickDeliveryAddress = (address) => {
  const patch = {};
  if (!address || typeof address !== "object") return patch;
  for (const field of DELIVERY_ADDRESS_FIELDS) {
    if (address[field] !== undefined) patch[field] = address[field];
  }
  return patch;
};

export const statusColor = (status) => {
  const map = {
    pending: { bg: "bg-blue-50", text: "text-blue-600", border: "border-blue-100" },
    confirmed: { bg: "bg-indigo-50", text: "text-indigo-600", border: "border-indigo-100" },
    processing: { bg: "bg-blue-50", text: "text-blue-600", border: "border-blue-100" },
    picking: { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-100" },
    packed: { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-100" },
    "ready-for-dispatch": { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-100" },
    shipped: { bg: "bg-emerald-50", text: "text-emerald-600", border: "border-emerald-100" },
    "out-for-delivery": { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-100" },
    delivered: { bg: "bg-emerald-100", text: "text-emerald-800", border: "border-emerald-200" },
    "failed-delivery": { bg: "bg-rose-50", text: "text-rose-600", border: "border-rose-100" },
    cancelled: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
    returned: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
    refunded: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
  };
  return map[String(status || "").trim().toLowerCase()] || { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" };
};
