import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExpenseListParams,
  buildExpensePayload,
  canCreateExpense,
  getEmployeeBranchId,
} from "../src/page/staff/expenseForm.js";

test("expense owner list includes approved records reflected in the dashboard", () => {
  const params = buildExpenseListParams("business-owner");
  assert.equal(params.get("limit"), "200");
  assert.equal(params.has("status"), false);
  assert.equal(buildExpenseListParams("branch-manager").has("status"), false);
});

test("expense form passes the assigned branch ID to the API payload", () => {
  assert.equal(getEmployeeBranchId({ branch: { _id: "branch-1" } }), "branch-1");
  assert.equal(getEmployeeBranchId({ branch: "branch-2" }), "branch-2");
  assert.deepEqual(buildExpensePayload({
    category: "  Utilities ",
    amount: "250",
    date: "2026-11-29",
    description: "  Internet ",
    reference: " INV-1 ",
  }, "branch-1"), {
    category: "Utilities",
    amount: 250,
    date: "2026-11-29",
    description: "Internet",
    reference: "INV-1",
    branch: "branch-1",
  });
});

test("owners and super admins cannot create expenses regardless of permissions", () => {
  for (const role of ["BUSINESS_OWNER", "SUPER_ADMIN", "admin"]) {
    assert.equal(canCreateExpense(role, ["expense.manage"]), false);
  }
  assert.equal(canCreateExpense("branch-manager", ["expense.manage"]), true);
  assert.equal(canCreateExpense("branch-manager", []), false);
});
