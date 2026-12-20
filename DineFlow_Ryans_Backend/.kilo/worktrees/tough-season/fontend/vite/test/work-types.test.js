import test from "node:test";
import assert from "node:assert/strict";
import { WORK_TYPES, workTypeLabel } from "../src/utils/workTypes.js";

test("work type options retain existing choices and include warehouse tasks", () => {
  const labels = WORK_TYPES.map(({ label }) => label);
  const addedTypes = [
    "Inventory Management",
    "Stock Receiving",
    "Stock Transfer",
    "Stock Reconciliation",
    "Stock Adjustment",
    "Warehouse Inspection",
    "Damaged Goods Report",
    "Expiry Management",
    "Purchase Receiving",
    "Order Fulfillment",
    "Warehouse Audit",
    "Low Stock Monitoring",
    "Return Stock Processing",
    "Warehouse Staff Management",
    "Daily Stock Report",
    "Emergency Stock Request",
    "Warehouse Maintenance",
    "Stock Counting",
  ];

  assert.equal(new Set(WORK_TYPES.map(({ value }) => value)).size, WORK_TYPES.length);
  assert.deepEqual(labels.slice(0, 5), ["General work", "Order processing", "Order picking", "Order packing", "GRN receiving"]);
  assert.ok(labels.includes("Support ticket"));
  for (const label of addedTypes) assert.ok(labels.includes(label), `Missing work type: ${label}`);
  assert.equal(workTypeLabel("stock-counting"), "Stock Counting");
});
