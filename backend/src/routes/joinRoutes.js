const express = require("express");
const rateLimit = require("express-rate-limit");
const env = require("../config/env");
const { SupabaseRateLimitStore } = require("../utils/supabaseRateLimitStore");
const { body, param, query } = require("express-validator");
const { authenticate } = require("../middleware/authMiddleware");
const { resolveWorkspace } = require("../middleware/resolveWorkspace");
const { authorize } = require("../middleware/authorize");
const { PERMISSIONS } = require("../utils/permissionRegistry");
const validateRequest = require("../middleware/validateRequest");
const c = require("../controllers/joinController");

const router = express.Router();

// Company codes are short, so limit guessing: 20 lookups/requests per
// 15 minutes per IP.
const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  ...((env.isVercel || env.isProduction) && { store: new SupabaseRateLimitStore({ prefix: "join" }) }),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many tries. Please wait a few minutes and try again." },
});

const code = (where) =>
  where("code").trim().isLength({ min: 3, max: 40 }).matches(/^[A-Za-z0-9-]+$/).withMessage("Enter a valid company code");

// Public: confirm a code before signing up. Returns only the company name.
router.get("/lookup", codeLimiter, [code(query)], validateRequest, c.lookupCompany);

router.use(authenticate);

// ── The person joining (not a member yet: no workspace) ──
router.post(
  "/requests",
  codeLimiter,
  [code(body), body("full_name").optional().isString(), body("message").optional().isString()],
  validateRequest,
  c.requestToJoin
);
router.get("/requests/mine", c.listMyRequests);
router.delete("/requests/mine/:id", [param("id").isUUID()], validateRequest, c.cancelMyRequest);

// ── Inside a company ──
router.use(resolveWorkspace);
router.get("/me", c.getMyStatus);
router.post("/me/details", c.saveMyDetails);

// HR / admins: whoever can invite can approve.
router.get("/requests", authorize(PERMISSIONS.TEAM_INVITE), c.listRequests);
router.post(
  "/requests/:id/approve",
  [
    param("id").isUUID(),
    body("role_id").notEmpty().withMessage("Pick a role"),
    body("department_id").optional({ nullable: true }),
    body("details_by").optional({ nullable: true }).isIn(["joiner", "hr"]),
  ],
  validateRequest,
  authorize(PERMISSIONS.TEAM_INVITE),
  c.approveRequest
);
router.post("/requests/:id/reject", [param("id").isUUID()], validateRequest, authorize(PERMISSIONS.TEAM_INVITE), c.rejectRequest);
router.get("/details-pending", authorize(PERMISSIONS.TEAM_INVITE), c.listDetailsPending);
router.post(
  "/members/:membershipId/details",
  [param("membershipId").isUUID()],
  validateRequest,
  authorize(PERMISSIONS.TEAM_INVITE),
  c.saveMemberDetails
);

module.exports = router;
