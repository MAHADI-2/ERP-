export const WORK_TYPES = [
  { value: "manual", label: "General work" },
  { value: "order-processing", label: "Order processing" },
  { value: "order-picking", label: "Order picking" },
  { value: "order-packing", label: "Order packing" },
  { value: "grn-receiving", label: "GRN receiving" },
  { value: "support-ticket-assignment", label: "Support ticket" },
  { value: "inventory-management", label: "Inventory Management" },
  { value: "stock-receiving", label: "Stock Receiving" },
  { value: "stock-transfer", label: "Stock Transfer" },
  { value: "stock-reconciliation", label: "Stock Reconciliation" },
  { value: "stock-adjustment", label: "Stock Adjustment" },
  { value: "warehouse-inspection", label: "Warehouse Inspection" },
  { value: "damaged-goods-report", label: "Damaged Goods Report" },
  { value: "expiry-management", label: "Expiry Management" },
  { value: "purchase-receiving", label: "Purchase Receiving" },
  { value: "order-fulfillment", label: "Order Fulfillment" },
  { value: "warehouse-audit", label: "Warehouse Audit" },
  { value: "low-stock-monitoring", label: "Low Stock Monitoring" },
  { value: "return-stock-processing", label: "Return Stock Processing" },
  { value: "warehouse-staff-management", label: "Warehouse Staff Management" },
  { value: "daily-stock-report", label: "Daily Stock Report" },
  { value: "emergency-stock-request", label: "Emergency Stock Request" },
  { value: "warehouse-maintenance", label: "Warehouse Maintenance" },
  { value: "stock-counting", label: "Stock Counting" },
  { value: "daily-report", label: "Daily Report" },
];

const WORK_TYPE_LABELS = new Map(WORK_TYPES.map(({ value, label }) => [value, label]));

export const workTypeLabel = (value) => WORK_TYPE_LABELS.get(value)
  || String(value || "").split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
