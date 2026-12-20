import test from "node:test";
import assert from "node:assert/strict";
import {
  formatStaffReportValue,
  getStaffReportGroups,
  getStaffReportScopeLabel,
} from "../src/page/staff/reportPageUtils.js";

test("staff report cards format online sales as money and omit internal fields", () => {
  const groups = getStaffReportGroups({
    orders: 0,
    todayOnline: 1234.5,
    scope: { warehouse: { $in: ["warehouse-id"] } },
    generatedAt: "2026-11-29T00:00:00.000Z",
  });

  assert.equal(groups[0].metrics[0].value, 0);
  assert.equal(formatStaffReportValue("todayOnline", groups[1].metrics[0].value), "BDT 1,234.50");
  assert.ok(groups.every((group) => !group.metrics.some(({ key }) => ["scope", "generatedAt"].includes(key))));
});

test("staff report scope is rendered as a readable label, not a query object", () => {
  assert.equal(
    getStaffReportScopeLabel({ warehouse: { $in: ["warehouse-1", "warehouse-2"] } }),
    "2 assigned warehouses",
  );
  assert.equal(getStaffReportScopeLabel({}), "All locations");
});
