import test from "node:test";
import assert from "node:assert/strict";
import { allowedManagerRolesFor } from "../src/utils/employeeHierarchy.js";

test("official reporting hierarchy decisions are enforced", () => {
  assert.deepEqual(allowedManagerRolesFor("business-owner"), ["admin"]);
  assert.deepEqual(allowedManagerRolesFor("branch-manager"), ["business-owner"]);
  assert.deepEqual(allowedManagerRolesFor("operations-manager"), ["branch-manager"]);
  assert.deepEqual(allowedManagerRolesFor("warehouse-manager"), ["branch-manager"]);
  assert.deepEqual(allowedManagerRolesFor("warehouse-operator"), ["warehouse-manager"]);
  assert.deepEqual(allowedManagerRolesFor("sales-representative"), ["branch-manager"]);
});
