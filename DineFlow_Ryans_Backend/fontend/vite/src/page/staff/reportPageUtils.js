const reportDefinitions = [
  {
    title: "Orders",
    metrics: [
      { key: "orders", label: "Total orders" },
      { key: "pendingOrders", label: "Pending orders" },
      { key: "todayOrders", label: "Orders today" },
    ],
  },
  {
    title: "Sales",
    metrics: [
      { key: "todayRevenue", label: "Today revenue" },
      { key: "todayCOD", label: "Today COD" },
      { key: "todayOnline", label: "Today online" },
      { key: "periodRevenue", label: "Period revenue" },
      { key: "periodDiscounts", label: "Period discounts" },
      { key: "periodRefunds", label: "Period refunds" },
      { key: "netSales", label: "Net sales" },
      { key: "cogs", label: "Cost of goods sold" },
      { key: "grossProfit", label: "Gross profit" },
      { key: "operatingExpenses", label: "Operating expenses" },
      { key: "netProfit", label: "Net profit" },
      { key: "collectedPayments", label: "Collected payments" },
      { key: "pendingCODCollection", label: "Pending COD" },
    ],
  },
  {
    title: "Inventory",
    metrics: [
      { key: "totalPhysicalStock", label: "Physical stock" },
      { key: "totalReservedStock", label: "Reserved stock" },
      { key: "totalAvailableStock", label: "Available stock" },
      { key: "inventoryValueCost", label: "Inventory value at cost" },
      { key: "lowStockCount", label: "Low-stock products" },
      { key: "outOfStockCount", label: "Out-of-stock products" },
    ],
  },
];

const currencyMetrics = new Set([
  "todayRevenue",
  "todayCOD",
  "todayOnline",
  "periodRevenue",
  "periodDiscounts",
  "periodRefunds",
  "netSales",
  "cogs",
  "grossProfit",
  "operatingExpenses",
  "netProfit",
  "collectedPayments",
  "pendingCODCollection",
  "inventoryValueCost",
]);

export const getStaffReportGroups = (report) => reportDefinitions
  .map(({ title, metrics }) => ({
    title,
    metrics: metrics
      .filter(({ key }) => report?.[key] !== null
        && report?.[key] !== undefined
        && Number.isFinite(Number(report[key])))
      .map((metric) => ({ ...metric, value: Number(report[metric.key]) })),
  }))
  .filter(({ metrics }) => metrics.length > 0);

export const formatStaffReportValue = (key, value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  if (currencyMetrics.has(key)) {
    return `BDT ${number.toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return number.toLocaleString("en-BD");
};

export const getStaffReportScopeLabel = (scope) => {
  if (!scope || Object.keys(scope).length === 0) return "All locations";
  const warehouseIds = scope.warehouse?.$in;
  if (Array.isArray(warehouseIds)) {
    if (warehouseIds.length === 0) return "No assigned warehouses";
    return `${warehouseIds.length} assigned warehouse${warehouseIds.length === 1 ? "" : "s"}`;
  }
  return "Assigned region";
};
