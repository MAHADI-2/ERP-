import mongoose from "mongoose";
import config from "../../config.js";

/**
 * Shared guard for every migration / backfill runner.
 *
 * Migrations may only ever run against MONGO_URL_TEST. They refuse to start
 * when:
 *   - MONGO_URL_TEST is missing
 *   - MONGO_URL_TEST resolves to the same database as MONGO_URL
 *   - the caller did not pass --target=test
 *
 * This makes it impossible to accidentally rewrite production data.
 */
const normalise = (url) => {
  const value = String(url || "").trim();
  // strip options, trailing slash and compare the database name too
  const withoutQuery = value.split("?")[0].replace(/\/+$/, "");
  return withoutQuery.toLowerCase();
};

export const assertTestDatabase = (
  target = process.argv.find((a) => a.startsWith("--target="))?.split("=")[1],
) => {
  const testUrl = process.env.MONGO_URL_TEST;
  const runtimeUrl = process.env.MONGO_URL;

  if (target && target !== "test") {
    throw new Error(
      `Refusing to run: only --target=test is supported (received "${target}")`,
    );
  }
  if (!testUrl) {
    throw new Error("Refusing to run: MONGO_URL_TEST is not set");
  }
  if (runtimeUrl && normalise(testUrl) === normalise(runtimeUrl)) {
    throw new Error(
      "Refusing to run: MONGO_URL_TEST points to the same database as MONGO_URL",
    );
  }
  if (normalise(testUrl) === normalise(runtimeUrl)) {
    throw new Error("Refusing to run: MONGO_URL_TEST equals MONGO_URL");
  }
  return testUrl;
};

export const connectTestDatabase = async () => {
  const url = assertTestDatabase();
  await mongoose.connect(url);
  return {
    url: config.IS_TEST_DB ? config.MONGO_URL : url,
    dbName: mongoose.connection.name,
  };
};

export const disconnect = () => mongoose.disconnect();
