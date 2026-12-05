/**
 * Express App
 * ------------------------------------------------------------------
 * Wires up global middleware (security, logging, parsing) and mounts
 * all feature routers under /api/*. Kept separate from server.js so
 * the app instance can be imported directly in tests without binding
 * to a port.
 */

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const env = require("./config/env");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const { SupabaseRateLimitStore } = require("./utils/supabaseRateLimitStore");

// Sprint 14: wire notificationService + activityService to
// eventBusService before any router (and therefore any request) can
// publish an event. Safe to call at module-load time — registration
// is idempotent (see registerSubscribers.js's own guard) and has no
// dependency on Express/the HTTP server existing yet.
const { registerSubscribers } = require("./events/registerSubscribers");
registerSubscribers();

// Routers
const authRoutes = require("./routes/authRoutes");
const transactionRoutes = require("./routes/transactionRoutes");
const budgetRoutes = require("./routes/budgetRoutes");
const goalRoutes = require("./routes/goalRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const roleDashboardRoutes = require("./routes/roleDashboardRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const profileRoutes = require("./routes/profileRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const notificationPreferenceRoutes = require("./routes/notificationPreferenceRoutes");
const activityRoutes = require("./routes/activityRoutes");
const companyRoutes = require("./routes/companyRoutes");
const workspaceRoutes = require("./routes/workspaceRoutes");
const roleRoutes = require("./routes/roleRoutes");
const departmentRoutes = require("./routes/departmentRoutes");
const teamRoutes = require("./routes/teamRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const essRoutes = require("./routes/essRoutes");
const salaryHistoryRoutes = require("./routes/salaryHistoryRoutes");
const employeeDocumentRoutes = require("./routes/employeeDocumentRoutes");
const payrollRoutes = require("./routes/payrollRoutes");
const payrollWorkspaceRoutes = require("./routes/payrollWorkspaceRoutes");
const employeeTimelineRoutes = require("./routes/employeeTimelineRoutes");
const vendorRoutes = require("./routes/vendorRoutes");
const attachmentRoutes = require("./routes/attachmentRoutes");

const membershipRoutes = require("./routes/membershipRoutes");
const membershipPermissionGrantRoutes = require("./routes/membershipPermissionGrantRoutes");
const invitationRoutes = require("./routes/invitationRoutes");

// Sprint 9: Leave Management
const leaveTypeRoutes = require("./routes/leaveTypeRoutes");
const leaveBalanceRoutes = require("./routes/leaveBalanceRoutes");
const leaveRequestRoutes = require("./routes/leaveRequestRoutes");

// Sprint 11: Enterprise Reporting & BI Platform
const reportRoutes = require("./routes/reportRoutes");

// Sprint 12: Platform Administration
const platformAdminRoutes = require("./routes/platformAdminRoutes");

// Sprint 13: Enterprise Onboarding & Calendar Experience
const holidayRoutes = require("./routes/holidayRoutes");
const calendarRoutes = require("./routes/calendarRoutes");
const companySettingsRoutes = require("./routes/companySettingsRoutes");
const { requireModule } = require("./middleware/requireModule");
const onboardingRoutes = require("./routes/onboardingRoutes");
const joinRoutes = require("./routes/joinRoutes");

const app = express();

// Auth endpoints (password reset, sign-up helpers) need a limit that
// holds across serverless instances, so on Vercel/production their
// counters live in Supabase (migrations/023_rate_limits.sql). Locally
// the default in-memory store is enough.
const useSharedRateLimits = env.isVercel || env.isProduction;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  ...(useSharedRateLimits && { store: new SupabaseRateLimitStore({ prefix: "auth" }) }),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

// A page in the app makes roughly 10-20 API calls, and several users can
// share one office IP, so 300 per 15 minutes throttled normal use.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

// ------------------------------------------------------------------
// Security & core middleware
// ------------------------------------------------------------------
app.disable("etag");
app.set("trust proxy", 1);
app.use(helmet());

const allowedOrigins = env.CORS_ORIGIN
  .split(",")
  .map((origin) => origin.trim());

if ((env.isProduction || env.isVercel) && allowedOrigins.includes("*")) {
  // eslint-disable-next-line no-console
  console.warn(
    "[WARN] CORS_ORIGIN is '*' (or unset): any website can call this API from a browser. " +
      "Set CORS_ORIGIN to the frontend URL, e.g. https://your-app.vercel.app"
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (curl, server-to-server) with no origin header
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS: Origin ${origin} not allowed`));
    },
    credentials: true,
    // Every API call sends Authorization/X-Workspace-Id, so browsers send
    // a preflight OPTIONS first. Let them cache it (Chrome caps at 2h)
    // instead of paying a second round trip on every request.
    maxAge: 7200,
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(apiLimiter);
app.use(morgan(env.isProduction ? "combined" : "dev"));

// ------------------------------------------------------------------
// Root + Health check
// ------------------------------------------------------------------
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "FinFlow API is running",
    data: {
      service: "finflow-backend",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    },
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "FinFlow API is healthy",
    data: { uptime: process.uptime(), timestamp: new Date().toISOString() },
  });
});

// ------------------------------------------------------------------
// API Routes
// ------------------------------------------------------------------
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/budgets", requireModule("budgets"), budgetRoutes);
app.use("/api/goals", requireModule("goals"), goalRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/dashboard", dashboardRoutes);
// Sprint 10: additive — adds GET /api/dashboard/role-summary alongside
// the existing GET /api/dashboard (dashboardRoutes) above. Same base
// path, no collision (dashboardRoutes only registers "/").
app.use("/api/dashboard", roleDashboardRoutes);
app.use("/api/analytics", requireModule("analytics"), analyticsRoutes);
app.use("/api/profile", profileRoutes);
// Mounted BEFORE the broader /api/notifications router below so
// /api/notifications/preferences/* is unambiguously routed here first
// — notificationRoutes.js's PUT /:id pattern is single-segment only
// and would not actually collide with /preferences/:eventType (two
// segments), but mounting the more specific path first removes any
// doubt rather than relying on that path-shape distinction.
app.use("/api/notifications/preferences", notificationPreferenceRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/activity", requireModule("activity"), activityRoutes);
app.use("/api/companies", companyRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/departments", departmentRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/employees", requireModule("employees", { except: ["/me"] }), employeeRoutes);
app.use("/api/ess", essRoutes);
app.use("/api/employees/:employeeId/salary-history", requireModule("payroll"), salaryHistoryRoutes);
app.use("/api/employees/:employeeId/documents", requireModule("employees"), employeeDocumentRoutes);
app.use("/api/employees/:employeeId/payroll", requireModule("payroll"), payrollRoutes);
app.use("/api/payroll", requireModule("payroll"), payrollWorkspaceRoutes);
app.use("/api/employees/:employeeId/timeline", requireModule("employees"), employeeTimelineRoutes);
app.use("/api/vendors", requireModule("vendors"), vendorRoutes);
app.use("/api/transactions/:transactionId/attachments", attachmentRoutes);
app.use("/api/memberships", membershipRoutes);   // <-- add this line (was require'd on line 33 but never mounted — every team-management endpoint was 404ing)
app.use("/api/memberships/:membershipId/permission-grants", membershipPermissionGrantRoutes);
app.use("/api/invitations", invitationRoutes);

// Sprint 9: Leave Management
app.use("/api/leave-types", requireModule("leave"), leaveTypeRoutes);
app.use("/api/leave-balances", requireModule("leave"), leaveBalanceRoutes);
app.use("/api/leave-requests", requireModule("leave"), leaveRequestRoutes);

// Sprint 11: Enterprise Reporting & BI Platform
app.use("/api/reports", reportRoutes);

// Sprint 12: Platform Administration
app.use("/api/platform", platformAdminRoutes);

// Sprint 13: Enterprise Onboarding & Calendar Experience
app.use("/api/holidays", requireModule("calendar"), holidayRoutes);
app.use("/api/calendar", requireModule("calendar"), calendarRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/company", companySettingsRoutes);
app.use("/api/join", joinRoutes);

// ------------------------------------------------------------------
// 404 + centralized error handling (must be registered last)
// ------------------------------------------------------------------
app.use(notFound);
app.use(errorHandler);

module.exports = app;