import test from "node:test";
import assert from "node:assert/strict";
import { getEmployeeManagerOptions } from "../src/utils/employeeManagers.js";

const employee = (id, role, branch = "branch-a", company = "company-a", status = "active") => ({
  _id: id,
  role,
  branch,
  company,
  status,
  isBlocked: false,
});

test("Reports To options follow the 13-role hierarchy", () => {
  const branchManager = employee("bm", "branch-manager");
  const operationsManager = employee("ops", "operations-manager");
  const warehouseManager = employee("wm", "warehouse-manager");
  const candidates = [branchManager, operationsManager, warehouseManager];

  assert.deepEqual(
    getEmployeeManagerOptions({ employees: candidates, employeeRole: "product-manager", company: "company-a", branch: "branch-a" })
      .map((item) => item._id),
    ["bm"],
  );
  assert.deepEqual(
    getEmployeeManagerOptions({ employees: candidates, employeeRole: "delivery-coordinator", company: "company-a", branch: "branch-a" })
      .map((item) => item._id),
    ["bm", "ops"],
  );
  assert.deepEqual(
    getEmployeeManagerOptions({ employees: candidates, employeeRole: "warehouse-operator", company: "company-a", branch: "branch-a" })
      .map((item) => item._id),
    ["wm"],
  );
});

test("Reports To options exclude inactive, self, and cross-scope managers", () => {
  const target = employee("target", "product-manager");
  const candidates = [
    employee("bm-a", "branch-manager"),
    employee("bm-b", "branch-manager", "branch-b"),
    employee("bm-c", "branch-manager", "branch-a", "company-c"),
    employee("bm-inactive", "branch-manager", "branch-a", "company-a", "deactivated"),
    target,
  ];

  assert.deepEqual(
    getEmployeeManagerOptions({
      employees: candidates,
      employeeId: "target",
      employeeRole: target.role,
      company: target.company,
      branch: target.branch,
    }).map((item) => item._id),
    ["bm-a"],
  );
});
