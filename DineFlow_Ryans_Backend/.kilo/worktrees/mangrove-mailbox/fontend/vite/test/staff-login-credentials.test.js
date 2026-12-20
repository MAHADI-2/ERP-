import test from "node:test";
import assert from "node:assert/strict";
import { staffLoginCredentials } from "../src/utils/staffLoginCredentials.js";

test("staff email login sends email and password without a phone value", () => {
  assert.deepEqual(staffLoginCredentials("  owner@example.com ", "local-password"), {
    email: "owner@example.com",
    password: "local-password",
  });
});

test("staff phone login sends phone and password without an email value", () => {
  assert.deepEqual(staffLoginCredentials("+8801700000000", "local-password"), {
    phone: "+8801700000000",
    password: "local-password",
  });
});
