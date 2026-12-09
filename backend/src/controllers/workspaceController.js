/**
 * Workspace Controller
 * ------------------------------------------------------------------
 * Table: workspaces
 * Columns: id, company_id, name, slug, status, created_at
 *
 * One workspace per company: it is created with the company at signup
 * (onboardingService); POST /api/workspaces no longer creates more.
 */

const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const ApiError = require("../utils/ApiError");
const workspaceRepository = require("../repositories/workspaceRepository");
const membershipRepository = require("../repositories/membershipRepository");

// @desc    List every workspace the authenticated user belongs to
//          (one per company; the frontend switches company with it)
// @route   GET /api/workspaces
// @access  Private
const getWorkspaces = asyncHandler(async (req, res) => {
  const memberships = await workspaceRepository.findByUser(req.user.id);
  return sendSuccess(res, { message: "Workspaces fetched", data: memberships });
});

// @desc    Retired: each company has exactly one workspace, created with
//          the company at signup (onboardingService). Extra workspaces
//          split a company's data (departments, employees, leave) into
//          separate copies, so they are no longer created.
// @route   POST /api/workspaces
// @access  Private
const createWorkspace = asyncHandler(async () => {
  throw new ApiError(
    409,
    "Each company has a single workspace. To set up another company, use the company signup."
  );
});

// @desc    Get a single workspace's settings
// @route   GET /api/workspaces/:id
// @access  Member
const getWorkspaceById = asyncHandler(async (req, res) => {
  const membership = await membershipRepository.findActiveMembership(
    req.user.id,
    req.params.id
  );
  if (!membership) {
    throw new ApiError(403, "You do not have access to this workspace");
  }

  const workspace = await workspaceRepository.findById(req.params.id);
  if (!workspace) throw new ApiError(404, "Workspace not found");

  return sendSuccess(res, { message: "Workspace fetched", data: workspace });
});

// @desc    Update workspace settings
// @route   PATCH /api/workspaces/:id
// @access  Admin (enforced via authorize(WORKSPACE_UPDATE) on the route)
const updateWorkspace = asyncHandler(async (req, res) => {
  const { name, status } = req.body;
  const updated = await workspaceRepository.update(req.params.id, {
    ...(name !== undefined && { name }),
    ...(status !== undefined && { status }),
  });
  if (!updated) throw new ApiError(404, "Workspace not found");

  return sendSuccess(res, { message: "Workspace updated", data: updated });
});

module.exports = { getWorkspaces, createWorkspace, getWorkspaceById, updateWorkspace };