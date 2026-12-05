/**
 * Join Controller — HTTP layer over joinService (docs/new-joinee-flow.md).
 */

const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/apiResponse");
const joinService = require("../services/joinService");

function workspaceId(req) {
  if (!req.workspace?.id) throw new ApiError(400, "No active workspace resolved for this request");
  return req.workspace.id;
}

// ── Joinee ──
const lookupCompany = asyncHandler(async (req, res) => {
  const company = await joinService.lookupCompany(req.query.code);
  return sendSuccess(res, { message: "Company found", data: company });
});

const requestToJoin = asyncHandler(async (req, res) => {
  const request = await joinService.requestToJoin(req.user, {
    code: req.body.code,
    fullName: req.body.full_name,
    message: req.body.message,
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: `Request sent to ${request.company?.name || "the company"}. You'll get access once HR approves it.`,
    data: request,
  });
});

const listMyRequests = asyncHandler(async (req, res) => {
  const requests = await joinService.listMyRequests(req.user.id);
  return sendSuccess(res, { message: "OK", data: requests });
});

const cancelMyRequest = asyncHandler(async (req, res) => {
  const result = await joinService.cancelMyRequest(req.user.id, req.params.id);
  return sendSuccess(res, { message: "Request cancelled.", data: result });
});

const getMyStatus = asyncHandler(async (req, res) => {
  const status = await joinService.getMyStatus(req.workspace?.id || null, req.user.id);
  return sendSuccess(res, { message: "OK", data: status });
});

const saveMyDetails = asyncHandler(async (req, res) => {
  const result = await joinService.saveMyDetails(workspaceId(req), req.user, req.body || {});
  return sendSuccess(res, { message: "Details saved.", data: result });
});

// ── HR (team.invite) ──
const listRequests = asyncHandler(async (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const requests = await joinService.listRequests(workspaceId(req), status);
  return sendSuccess(res, { message: "OK", data: requests });
});

const approveRequest = asyncHandler(async (req, res) => {
  const result = await joinService.approveRequest(workspaceId(req), req.params.id, req.user.id, {
    roleId: req.body.role_id,
    departmentId: req.body.department_id || null,
    detailsBy: req.body.details_by,
  });
  return sendSuccess(res, { message: `${result.full_name || result.email} has joined.`, data: result });
});

const rejectRequest = asyncHandler(async (req, res) => {
  const result = await joinService.rejectRequest(workspaceId(req), req.params.id, req.user.id);
  return sendSuccess(res, { message: "Request rejected.", data: result });
});

const listDetailsPending = asyncHandler(async (req, res) => {
  const members = await joinService.listDetailsPending(workspaceId(req));
  return sendSuccess(res, { message: "OK", data: members });
});

const saveMemberDetails = asyncHandler(async (req, res) => {
  const result = await joinService.saveMemberDetails(workspaceId(req), req.params.membershipId, req.body || {});
  return sendSuccess(res, { message: "Details saved.", data: result });
});

module.exports = {
  lookupCompany,
  requestToJoin,
  listMyRequests,
  cancelMyRequest,
  getMyStatus,
  saveMyDetails,
  listRequests,
  approveRequest,
  rejectRequest,
  listDetailsPending,
  saveMemberDetails,
};
