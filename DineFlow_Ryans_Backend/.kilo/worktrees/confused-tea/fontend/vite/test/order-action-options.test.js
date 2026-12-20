import test from "node:test";
import assert from "node:assert/strict";
import { getOrderActionOptions } from "../src/page/admin/orderActionOptions.js";

test("operational roles only receive the four permitted order statuses", () => {
  const expected = ["processing", "packed", "shipped", "delivered"];

  for (const role of ["operations_manager", "WAREHOUSE_OPERATOR"]) {
    const actions = getOrderActionOptions(role);
    assert.deepEqual(actions.map(({ value }) => value), expected);
    assert.ok(actions.every(({ label }) => label !== "Cancelled" && label !== "Refund"));
  }
});

test("branch managers only receive their permitted order statuses", () => {
  assert.deepEqual(
    getOrderActionOptions("BRANCH_MANAGER").map(({ value }) => value),
    ["processing", "shipped", "delivered"]
  );
});

test("only business owners and accountants receive the Refund action", () => {
  for (const role of ["business-owner", "accountant"]) {
    const values = getOrderActionOptions(role).map(({ value }) => value);
    assert.ok(values.includes("cancelled"));
    assert.ok(values.includes("refunded"));
    assert.ok(getOrderActionOptions(role).some(({ value, label }) => value === "refunded" && label === "Refund"));
  }
  for (const role of ["admin", "product-manager", "warehouse-operator"]) {
    const values = getOrderActionOptions(role).map(({ value }) => value);
    assert.ok(!values.includes("cancelled"));
    assert.ok(!values.includes("refunded"));
  }
});

test("roles without an order action policy are read-only", () => {
  assert.deepEqual(getOrderActionOptions("customer-support-agent"), []);
});
