import test from "node:test";
import assert from "node:assert/strict";
import { getWorkspaceUserKey } from "../src/utils/workspaceIdentity.js";

test("workspace identity is stable when profile fields change for the same user", () => {
  const before = getWorkspaceUserKey({ _id: "employee-1", name: "Old name", phone: "100" });
  const after = getWorkspaceUserKey({ _id: "employee-1", name: "New name", phone: "200" });

  assert.equal(after, before);
  assert.notEqual(getWorkspaceUserKey({ _id: "employee-2" }), before);
  assert.equal(getWorkspaceUserKey(null), null);
});
