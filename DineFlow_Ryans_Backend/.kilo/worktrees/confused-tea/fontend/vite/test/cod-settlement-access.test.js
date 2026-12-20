import test from "node:test";
import assert from "node:assert/strict";
import { canManageCodSettlements } from "../src/page/admin/codSettlementAccess.js";

test("COD view-only users do not receive settlement action access", () => {
  assert.equal(canManageCodSettlements(["cod.view"]), false);
  assert.equal(canManageCodSettlements([]), false);
  assert.equal(canManageCodSettlements(null), false);
});

test("COD settlement actions are available with cod.settle permission", () => {
  assert.equal(canManageCodSettlements(["cod.view", "cod.settle"]), true);
});
