import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDrilldownResponse } from "../src/page/admin/drilldownUtils.js";

test("dashboard drilldown normalizes missing and malformed item lists", () => {
  assert.deepEqual(normalizeDrilldownResponse({ data: { items: null, total: 0 } }), {
    items: [],
    total: 0,
  });
  assert.deepEqual(normalizeDrilldownResponse(null), null);
  assert.deepEqual(normalizeDrilldownResponse([]), null);
});
