import test from "node:test";
import assert from "node:assert/strict";
import { adminPathToStaffPath } from "../fontend/vite/src/utils/adminRouteRedirect.js";

test("legacy admin roots route to the staff dashboard", () => {
  assert.equal(adminPathToStaffPath("/admin"), "/staff/dashboard");
  assert.equal(adminPathToStaffPath("/admin/"), "/staff/dashboard");
  assert.equal(adminPathToStaffPath("/admin/dashboard"), "/staff/dashboard");
});

test("legacy admin pages keep their matching staff paths", () => {
  const legacyPaths = [
    "/admin/orders",
    "/admin/regions/division/123",
    "/admin/dashboard/orders/delivered",
    "/admin/currencies",
  ];

  for (const legacyPath of legacyPaths) {
    const staffPath = adminPathToStaffPath(legacyPath);
    assert.ok(staffPath.startsWith("/staff/"), `${legacyPath} should route into the staff portal`);
    assert.ok(!staffPath.startsWith("/admin"), `${legacyPath} must not redirect back to admin`);
  }
});
