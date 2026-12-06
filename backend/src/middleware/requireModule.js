/**
 * requireModule(key)
 * ------------------------------------------------------------------
 * Refuses API calls for a module the company has switched off
 * (companies.enabled_modules, see utils/companyModules.js). Mounted in
 * app.js in front of each module's router, so it runs before the
 * router's own auth middleware: it reads the workspace from the
 * X-Workspace-Id header and only ever blocks, it never grants anything.
 * Membership and permissions are still checked by the router itself.
 *
 * Without a workspace header the check happens later, in
 * resolveWorkspace (checkRequiredModules), once the workspace is known.
 * If the company can't be read, the request goes through and the
 * router's own checks decide.
 */

const ApiError = require("../utils/ApiError");
const { MODULES, isModuleEnabled } = require("../utils/companyModules");
const companySettingsService = require("../services/companySettingsService");

async function blockedModule(workspaceId, keys) {
  const company = await companySettingsService.findCompanyForWorkspace(String(workspaceId));
  const off = company && keys.find((key) => !isModuleEnabled(company, key));
  if (!off) return null;
  const label = MODULES.find((m) => m.key === off)?.label || off;
  return new ApiError(403, `The ${label} module is turned off for this company`);
}

// options.except: paths (relative to the mount point) that stay open
// even when the module is off, e.g. "/me" for the employee's own record.
function requireModule(key, { except = [] } = {}) {
  return async (req, res, next) => {
    if (req.method === "OPTIONS") return next();
    if (except.includes(req.path)) return next();
    // Mark the request: resolveWorkspace checks again once it knows the
    // workspace, which covers requests sent without the header (they
    // fall back to the user's first workspace there).
    req.requiredModules = [...(req.requiredModules || []), key];
    const workspaceId = req.headers["x-workspace-id"];
    if (!workspaceId) return next();
    try {
      const blocked = await blockedModule(workspaceId, [key]);
      if (blocked) return next(blocked);
    } catch (err) {
      // Never take the app down over a settings read; the router's own
      // checks still apply.
      console.warn(`[requireModule] could not read company modules: ${err.message}`);
    }
    return next();
  };
}

/**
 * Called by resolveWorkspace once req.workspace is known. Returns an
 * ApiError when a module this request needs is off, otherwise null.
 */
async function checkRequiredModules(req) {
  if (!req.requiredModules?.length || !req.workspace?.id) return null;
  try {
    return await blockedModule(req.workspace.id, req.requiredModules);
  } catch (err) {
    console.warn(`[requireModule] could not read company modules: ${err.message}`);
    return null;
  }
}

module.exports = { requireModule, checkRequiredModules };
