import express from "express";
import path from "node:path";
import cors from "cors";
import morgan from "morgan";
import RateLimit from 'express-rate-limit';
import helmet from 'helmet';
import router, { paymentRouter } from "./api.js";
import * as paymentController from "./PaymentService&controller/paymentService.js";
import { startAutomaticAbsenceJob } from "./EmployeeService&controller/hrService.js";

const app = express();
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");

// Trust proxy for accurate IP-based rate limiting behind reverse proxies
app.set("trust proxy", 1);

// -----------------------------
// Security middleware (applied before routes)
// -----------------------------

// Parse JSON and url-encoded bodies with size limits
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Secure HTTP headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
    },
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
}));

// Morgan request logging
app.use(morgan("dev"));

// -----------------------------
// CORS
// -----------------------------
const NORMALISE_ORIGIN = (value) => {
  if (!value) return "";
  try {
    return new URL(value).origin;
  } catch {
    return String(value).replace(/\/+$/, "");
  }
};

const normalizeOrigin = NORMALISE_ORIGIN;

const configuredOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || "http://localhost:5173,http://localhost:3000")
  .split(",")
  .map((value) => normalizeOrigin(value.trim()))
  .filter(Boolean);
const allowedOrigins = new Set([
  ...configuredOrigins,
  normalizeOrigin("http://localhost:5173"),
  normalizeOrigin("http://localhost:3000")
]);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const normalized = normalizeOrigin(origin);
    // Allow configured origins and SSLCommerz webhook callbacks
    let isSslCommerzOrigin = false;
    try {
      const hostname = new URL(origin).hostname.toLowerCase();
      isSslCommerzOrigin = hostname === "sslcommerz.com" || hostname.endsWith(".sslcommerz.com");
    } catch {
      isSslCommerzOrigin = false;
    }
    if (allowedOrigins.has(normalized) || isSslCommerzOrigin) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "token"],
  credentials: true,
  optionsSuccessStatus: 204,
}));

// -----------------------------
// Rate limiting
// -----------------------------

// NOTE: in tests we disable rate limiting so workflows with many
// register/login calls are not throttled (no fake results, just config).
const RATE_LIMIT_DISABLED = process.env.DISABLE_RATE_LIMIT === "true";

/**
 * Identifies staff (admin/employee) requests from the JWT payload so they get
 * a much higher read budget. The token signature is NOT verified here - this
 * only decides a rate-limit bucket; AUTH still verifies the token for every
 * protected route.
 */
const STAFF_ROLES = new Set(["admin", "business-owner", "branch-manager", "operations-manager", "product-manager", "procurement-manager", "warehouse-manager", "warehouse-operator", "marketing-manager", "sales-representative", "customer-support-agent", "delivery-coordinator", "accountant"]);
const isStaffRequest = (req) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return false;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return STAFF_ROLES.has(payload?.role) || (Array.isArray(payload?.roles) && payload.roles.some((role) => STAFF_ROLES.has(role)));
  } catch {
    return false;
  }
};

// Authenticated staff GET budget: the admin dashboard loads many resources.
// Staff reads are cheap list/report queries, so 3000/15min is safe while
// still bounding abuse (anonymous traffic keeps the 100/15min budget).
const STAFF_GET_LIMIT = Number(process.env.RATE_LIMIT_STAFF_MAX) || 3000;
const staffReadLimiter = RATE_LIMIT_DISABLED
  ? (_req, _res, next) => next()
  : RateLimit({
  windowMs: 15 * 60 * 1000,
  max: STAFF_GET_LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !(req.method === "GET" || req.method === "HEAD") || !isStaffRequest(req),
  message: { status: "fail", message: "Too many requests, please try again later." },
});

// Stricter auth limiter: 20 requests per 15 minutes per IP
const authLimiter = RATE_LIMIT_DISABLED
  ? (_req, _res, next) => next()
  : RateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many authentication attempts, please try again later." },
});

// Stricter payment limiter: 30 requests per 15 minutes per IP
const paymentLimiter = RATE_LIMIT_DISABLED
  ? (_req, _res, next) => next()
  : RateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: "fail", message: "Too many payment requests, please try again later." },
});

// Order matters: the staff read budget runs first and *skips* staff GETs, so
// they never hit the anonymous limiter. Anonymous traffic still gets 100/15min.
app.use("/api/v1", staffReadLimiter);

// Apply the general limiter to the remaining API routes. Authenticated staff
// GET requests are already skipped by the limiter logic below.
const staffAwareApiLimiter = RATE_LIMIT_DISABLED
  ? (_req, _res, next) => next()
  : RateLimit({
      windowMs: 15 * 60 * 1000,
      max: Number(process.env.RATE_LIMIT_STAFF_MAX) || 3000,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => (req.method === "GET" || req.method === "HEAD") && isStaffRequest(req),
      message: { status: "fail", message: "Too many requests, please try again later." },
    });
app.use("/api/v1", staffAwareApiLimiter);

// Strict auth limiter on the credential endpoints only. GET /auth/me and the
// normal authenticated profile reads must not consume the login budget.
const AUTH_LIMITED_PATHS = [
  "/api/v1/auth/register",
  "/api/v1/auth/login",
  "/api/v1/auth/login-otp",
  "/api/v1/auth/verify-login-otp",
  "/api/v1/auth/verify-otp",
  "/api/v1/auth/resend-otp",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
];
for (const authPath of AUTH_LIMITED_PATHS) app.use(authPath, authLimiter);

// Payment callbacks (webhooks) keep the strict budget but are never skipped.
app.use("/api/v1/payment/", paymentLimiter);
app.use("/api/v1/payments/", paymentLimiter);

// -----------------------------
// Routes
// -----------------------------
app.use("/uploads", express.static(uploadDirectory, { dotfiles: "deny", index: false }));

app.get("/", (req, res) =>
  res.json({ status: "success", message: "Ryans Full Backend API running" })
);

app.use("/api/v1", router);
app.use("/api/payment", paymentRouter);

// -----------------------------
// Global 404
// -----------------------------
app.use((req, res) =>
  res.status(404).json({ status: "fail", message: "Route not found" })
);

// -----------------------------
// Global error handler
// -----------------------------
app.use((err, req, res, next) => {
  let code = err.statusCode || 500;
  let message = err.message || "Server error";

  if (err.name === "ValidationError") {
    code = 400;
    message = Object.values(err.errors).map((e) => e.message).join(", ");
  }

  if (err.code === 11000) {
    code = 409;
    message = `Duplicate value for: ${Object.keys(err.keyValue || {}).join(", ")}`;
  }

  if (err.name === "CastError") {
    code = 400;
    message = `Invalid ${err.path}`;
  }

  // Never leak stack traces or internal errors to client in production
  if (code === 500) {
    console.error(err);
    if (process.env.NODE_ENV === "production") {
      message = "Internal server error";
    }
  }

  res.status(code).json({ status: "fail", message });
});

// Background jobs must never start as an import side effect of the express app:
// it breaks tests (no DB) and boots the job in every worker. Start them from the
// server entry point (src/index.js) after the database connection is ready.
export const startBackgroundJobs = () => {
  paymentController.startAutoExpireJob();
  startAutomaticAbsenceJob();
  paymentController.runAutoExpireOnce().catch((err) =>
    console.error("Auto-expire on boot error:", err.message)
  );
};

export default app;
