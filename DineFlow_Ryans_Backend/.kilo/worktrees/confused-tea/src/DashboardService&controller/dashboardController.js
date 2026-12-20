import catchAsync from "../utils/catchAsync.js";
import AppError from "../utils/AppError.js";
import * as s from "./dashboardService.js";

const redactFinancialMetrics = (data) => {
  const financialKeys = new Set([
    "financial",
    "revenue", "totalRevenue", "periodRevenue", "periodDiscounts", "periodRefunds",
    "todayRevenue", "todaySales", "stockValue",
    "netSales", "gross", "grossSales", "discounts", "refunds", "cogs", "grossProfit",
    "netProfit", "operatingExpenses", "collectedPayments", "pendingCODCollection",
    "pendingCODCount", "codSales", "onlineSales", "averageOrderValue", "costMissingCount",
    "costWarning", "purchaseCost", "valueAtCost", "valueAtRetail", "inventoryValueCost",
    "inventoryValueAtCost", "inventoryValueAtRetail", "stockCostMissingCount", "totalOutstanding",
  ]);
  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, nestedValue] of Object.entries(value)) {
      if (financialKeys.has(key)) delete value[key];
      else visit(nestedValue);
    }
    if (
      typeof value.label === "string" &&
      /sales|revenue|profit|collection|pending cod|cash|stock value/i.test(value.label)
    ) {
      delete value.value;
      value.unavailable = true;
    }
  };
  visit(data);
  return data;
};

const respondWithDashboard = (req, res, data) => {
  if (!req.userPermissions?.has("finance.view")) redactFinancialMetrics(data);
  res.json({ status: "success", data });
};

const requireFinancePermission = (req) => {
  if (!req.userPermissions?.has("finance.view")) {
    throw new AppError("Insufficient permissions. Required: finance.view", 403);
  }
};

export const getDashboard = catchAsync(async (req, res) =>
  respondWithDashboard(req, res, await s.getDashboard(req.query, req.user))
);

export const getStaffDashboard = catchAsync(async (req, res) =>
  respondWithDashboard(req, res, await s.getStaffDashboard(req.user, req.query))
);

export const getStaffReports = catchAsync(async (req, res) =>
  respondWithDashboard(req, res, await s.getStaffReports(req.query, req.user))
);

export const getPeriodCloseStatus = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getPeriodCloseStatus(req.user) }));

export const getPaymentVerificationList = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getPaymentVerificationList(req.query, req.user) }));

export const getCustomerVisits = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getCustomerVisits(req.query, req.user) }));

export const getSalesTargets = catchAsync(async (req, res) => res.json({ status: "success", data: await s.getSalesTargets(req.query, req.user) }));

export const getComprehensiveDashboard = catchAsync(async (req, res) =>
  respondWithDashboard(req, res, await s.getComprehensiveDashboard(req.query, req.user))
);

export const getAdminStats = catchAsync(async (req, res) =>
  respondWithDashboard(req, res, await s.getAdminStats(req.user))
);

export const getRevenueReport = catchAsync(async (req, res) => {
  requireFinancePermission(req);
  const data = await s.getRevenueReport(req.query.range, req.query.from, req.query.to, req.user);
  res.json({ status: "success", data });
});

export const getFinancialReport = catchAsync(async (req, res) => {
  requireFinancePermission(req);
  const data = await s.getFinancialReport(req.query.from, req.query.to, req.user, req.query.range);
  res.json({ status: "success", data });
});

export const getRegionalAnalytics = catchAsync(async (req, res) => {
  const data = await s.getRegionalAnalytics(req.query, req.user, req.query.range, req.query.from, req.query.to);
  respondWithDashboard(req, res, data);
});

export const getRegionalInventory = catchAsync(async (req, res) => {
  const data = await s.getRegionalInventory(req.query, req.user);
  res.json({ status: "success", data });
});

export const getRegionalTeam = catchAsync(async (req, res) => {
  const data = await s.getRegionalTeam(req.query, req.user);
  res.json({ status: "success", data });
});

export const getOrdersByMetric = catchAsync(async (req, res) => {
  const data = await s.getOrdersByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getInventoryByMetric = catchAsync(async (req, res) => {
  const data = await s.getInventoryByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getCustomersByMetric = catchAsync(async (req, res) => {
  const data = await s.getCustomersByMetric(req.params.metric, req.query, req.user);
  res.json({ status: "success", data });
});

export const getTimeseries = catchAsync(async (req, res) => {
  const data = await s.getTimeseries(req.query.range, req.query, req.user);
  res.json({ status: "success", data });
});

export const getRegionalDashboard = catchAsync(async (req, res) => {
  const data = await s.getRegionalDashboard(req.params.regionType, req.params.regionId, req.user, req.query.range, req.query.from, req.query.to);
  res.json({ status: "success", data });
});
