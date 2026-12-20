import test from "node:test";
import assert from "node:assert/strict";
import { getLoginContactError } from "../src/utils/authValidation.js";

test("login contact validation supports valid phone and email values", () => {
  assert.equal(getLoginContactError("mobile", "", "+880"), "Enter a valid phone number");
  assert.equal(getLoginContactError("mobile", "01712345678", "+880"), "");
  assert.equal(getLoginContactError("email", "not-an-email", "+880"), "Enter a valid email address");
  assert.equal(getLoginContactError("email", "owner@example.com", "+880"), "");
});
