import dotenv from "dotenv";

dotenv.config();

const rawMongoUrl = process.env.MONGO_URL || process.env.MONGO_URI;

/**
 * Test-database guard.
 * When TESTS_USE_MONGO_URL_TEST=true (set by test/helpers/testDb.js) the
 * runtime database URL is switched to MONGO_URL_TEST so the test suite can
 * never write to the database configured in MONGO_URL.
 */
const TEST_DB_MODE = process.env.TESTS_USE_MONGO_URL_TEST === "true";
const testMongoUrl = process.env.MONGO_URL_TEST;

if (TEST_DB_MODE) {
  if (!testMongoUrl) {
    throw new Error("MONGO_URL_TEST is required when TESTS_USE_MONGO_URL_TEST=true");
  }
  const normalise = (u) => String(u || "").split("?")[0].replace(/\/$/, "");
  if (normalise(testMongoUrl) === normalise(rawMongoUrl)) {
    throw new Error("MONGO_URL_TEST must point to a different database than MONGO_URL");
  }
}

const config = {
  port: process.env.PORT || 5000,
  MONGO_URL: TEST_DB_MODE ? testMongoUrl : rawMongoUrl,
  MONGO_URL_TEST: testMongoUrl,
  IS_TEST_DB: TEST_DB_MODE,
  SECRET_PASS: process.env.SECRET_PASS || process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",

  CLIENT_URL: process.env.CLIENT_URL,
  SERVER_URL: process.env.SERVER_URL,

  RESEND_API_KEY: process.env.RESEND_API_KEY,
  MAIL_FROM: process.env.MAIL_FROM,

  SSLCZ_STORE_ID: process.env.SSLCZ_STORE_ID || process.env.SSL_STORE_ID,
  SSLCZ_STORE_PASSWD: process.env.SSLCZ_STORE_PASSWD || process.env.SSL_STORE_PASSWORD || process.env.SSL_STORE_PASS,
  // Live/sandbox is ALWAYS taken from the environment, never hardcoded.
  SSLCZ_IS_LIVE: String(process.env.SSLCZ_IS_LIVE || "").toLowerCase() === "true",
  NODE_ENV: process.env.NODE_ENV || "development",
  IS_PRODUCTION: process.env.NODE_ENV === "production",
};

const KNOWN_WEAK_JWT_VALUES = [
  "1232", "1234", "12345", "123456", "password", "secret", "jwt-secret",
  "jwt_secret", "mysecret", "supersecret", "my-super-secret",
  "your-super-secret-jwt-key-min-32-chars-here",
  "change-me", "changeme", "default", "insecure", "weak",
  "development", "dev", "test", "testing",
];

const isWeakJwtSecret = (value) => {
  if (!value || value.length < 32) return true;
  const lower = value.toLowerCase();
  return KNOWN_WEAK_JWT_VALUES.some((w) => lower.includes(w.toLowerCase()) || lower === w.toLowerCase());
};

/**
 * Validates the JWT secret policy. [B11]
 * Production: >= 32 chars and not a known weak value.
 * Returns human-readable issues only - the secret itself is never returned or
 * logged.
 */
export const jwtSecretIssues = (value) => {
  const issues = [];
  if (!value) {
    issues.push("JWT_SECRET is required");
    return issues;
  }
  if (value.length < 32) issues.push("JWT_SECRET must be at least 32 characters long");
  if (isWeakJwtSecret(value)) issues.push("JWT_SECRET is a known weak value");
  return issues;
};

/**
 * Refuse to connect to the runtime database when running under the test-db
 * flag (also covers tests that import mongoose/config directly).
 */
export function assertNotRuntimeDb(url) {
  if (!TEST_DB_MODE) return url;
  const normalise = (u) => String(u || "").split("?")[0].replace(/\/$/, "");
  if (normalise(url) === normalise(rawMongoUrl)) {
    throw new Error("Refusing to use MONGO_URL inside the test suite - use MONGO_URL_TEST");
  }
  return url;
}

export const isTestDbMode = TEST_DB_MODE;

/**
 * Test setup helper: enable MONGO_URL_TEST mode BEFORE any module that reads
 * config is imported. Must be called from test files at the very top.
 */
export function enableTestDbMode() {
  process.env.TESTS_USE_MONGO_URL_TEST = "true";
  if (!process.env.MONGO_URL_TEST) {
    throw new Error("MONGO_URL_TEST must be set in .env (local MongoDB replica set for tests)");
  }
}

function validateConfig() {
  const errors = [];

  if (!config.MONGO_URL) {
    errors.push("MONGO_URL is required");
  } else if (TEST_DB_MODE) {
    // Never allow the test runner to point at the production database.
    assertNotRuntimeDb(config.MONGO_URL);
  }

  errors.push(...jwtSecretIssues(config.SECRET_PASS));

  if (!config.CLIENT_URL) {
    errors.push("CLIENT_URL is required");
  }

  if (!config.SERVER_URL) {
    errors.push("SERVER_URL is required");
  }

  if (!process.env.CORS_ORIGINS) {
    errors.push("CORS_ORIGINS is required");
  }

  if (errors.length > 0) {
    console.error("Configuration validation failed:");
    // Never echo secret values - only the rule that was broken.
    errors.forEach((e) => console.error(`  - ${e}`));
    if (process.env.NODE_ENV === "production") {
      // Fail closed in production: a weak JWT secret or a missing critical
      // setting must stop the process instead of booting insecurely. [B11]
      process.exit(1);
    } else {
      console.warn("  Running in development with missing config - some features may not work");
    }
  }

  if (!config.SSLCZ_STORE_ID || !config.SSLCZ_STORE_PASSWD) {
    if (config.IS_PRODUCTION) {
      console.error("SSLCommerz credentials are missing - online payments are disabled in production");
    }
  }
}

validateConfig();

export default config;
