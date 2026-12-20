import test from "node:test";
import assert from "node:assert/strict";
import { unwrapAuthSession } from "../src/utils/authSession.js";

test("auth session unwraps the API success envelope", () => {
  const session = {
    token: "session-token",
    user: { id: "owner-1", role: "business-owner" },
  };

  assert.deepEqual(
    unwrapAuthSession({ status: "success", data: session }),
    session,
  );
  assert.deepEqual(unwrapAuthSession(session), session);
});
