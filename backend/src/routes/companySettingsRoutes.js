/**
 * /api/company — the active workspace's company settings
 * ------------------------------------------------------------------
 * GET    any member: profile, company code, work policy, modules and
 *        dashboard card choices (the app needs these to render).
 * PATCH  the company's head admin only (companies.owner_user_id).
 *
 * See services/companySettingsService.js.
 */

const express = require("express");
const { authenticate } = require("../middleware/authMiddleware");
const { resolveWorkspace, requireWorkspace } = require("../middleware/resolveWorkspace");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const companySettingsService = require("../services/companySettingsService");

const router = express.Router();
router.use(authenticate, resolveWorkspace, requireWorkspace);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const data = await companySettingsService.getForWorkspace(req.workspace.id, req.user.id);
    return sendSuccess(res, { message: "Company settings fetched", data });
  })
);

router.patch(
  "/",
  asyncHandler(async (req, res) => {
    const data = await companySettingsService.updateForWorkspace(req.workspace.id, req.user.id, req.body || {});
    return sendSuccess(res, { message: "Company settings updated", data });
  })
);

module.exports = router;
