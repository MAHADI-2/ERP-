/**
 * Test database bootstrap.
 *
 * MUST be the first import in every integration test file. It switches the
 * runtime database to MONGO_URL_TEST *before* config.js (and therefore
 * mongoose connection code) is evaluated, so the test suite can never write
 * to the database configured in MONGO_URL.
 */
import dotenv from "dotenv";

dotenv.config();

process.env.TESTS_USE_MONGO_URL_TEST = "true";
process.env.DISABLE_RATE_LIMIT = "true";

if (!process.env.MONGO_URL_TEST) {
  throw new Error(
    "MONGO_URL_TEST is not set. Add it to .env (local MongoDB replica set for tests).",
  );
}

const normalise = (u) =>
  String(u || "")
    .split("?")[0]
    .replace(/\/$/, "");
if (
  normalise(process.env.MONGO_URL_TEST) === normalise(process.env.MONGO_URL) ||
  normalise(process.env.MONGO_URL_TEST) === normalise(process.env.MONGO_URI)
) {
  throw new Error(
    "MONGO_URL_TEST must point to a different database than MONGO_URL",
  );
}

export const TEST_MONGO_URL = process.env.MONGO_URL_TEST;
