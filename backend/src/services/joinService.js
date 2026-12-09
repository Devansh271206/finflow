/**
 * Join Service — how new people get into an existing company
 * ------------------------------------------------------------------
 * See docs/new-joinee-flow.md. Two ways in:
 *   - email invite (invitationService): joins at once with HR's role;
 *   - company code (here): a join request HR approves or rejects.
 * Either way the new member gets an employee record, and HR decides who
 * fills in their details: the joinee ('joiner') or HR ('hr'). That is
 * tracked on memberships.details_by / details_completed_at (migration 029).
 */

const ApiError = require("../utils/ApiError");
const { supabaseAdmin } = require("../config/supabase");
const membershipRepository = require("../repositories/membershipRepository");
const departmentRepository = require("../repositories/departmentRepository");
const employeeRepository = require("../repositories/employeeRepository");
const employeeService = require("./employeeService");
const companySettingsService = require("./companySettingsService");

const DETAILS_BY = ["joiner", "hr"];
const MISSING_TABLE = ["42P01", "PGRST205", "PGRST204", "42703"];

function migrationNeeded(error) {
  if (error && (MISSING_TABLE.includes(error.code) || /join_requests|details_by/.test(error.message || ""))) {
    return new ApiError(503, "Joining by company code needs database migration 029.");
  }
  return null;
}

function cleanText(value, max) {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : null;
}

// ── Who fills in details ──────────────────────────────────────────────

/** The company's default ('joiner' unless the head admin chose 'hr'). */
async function defaultDetailsBy(workspaceId) {
  try {
    const company = await companySettingsService.findCompanyForWorkspace(workspaceId);
    return company?.settings?.joiner_details === "hr" ? "hr" : "joiner";
  } catch {
    return "joiner";
  }
}

async function resolveDetailsBy(workspaceId, requested) {
  if (requested === undefined || requested === null || requested === "") return defaultDetailsBy(workspaceId);
  if (!DETAILS_BY.includes(requested)) throw new ApiError(422, "details_by must be 'joiner' or 'hr'");
  return requested;
}

// ── Employee record for a new member ──────────────────────────────────

/**
 * Make sure this user has an employee record in the workspace (used on
 * invite accept, request approval and GET /employees/me).
 *  - A record HR already made with the same email (and no login yet) is
 *    linked to this user instead of making a second one.
 *  - Department: the one given, else "General" (created if missing).
 *    Never just the first department in the list.
 *  - Designation: "Founder" for the company's head admin, else "Member"
 *    for HR to change.
 */
async function ensureEmployeeForMember(workspaceId, { userId, email, fullName, departmentId }) {
  const existing = await employeeRepository.findByUserIdInWorkspace(userId, workspaceId);
  if (existing) return existing;

  const normalisedEmail = String(email || "").trim().toLowerCase();
  if (normalisedEmail) {
    const byEmail = await employeeRepository.findByEmailInWorkspace(workspaceId, normalisedEmail);
    if (byEmail && !byEmail.user_id) {
      return employeeRepository.update(byEmail.id, { user_id: userId });
    }
    // Taken by someone else's record: still make one, just without the email.
    if (byEmail) email = null;
  }

  let department = departmentId
    ? await departmentRepository.findByIdInWorkspace(departmentId, workspaceId)
    : null;
  if (!department) {
    const departments = await departmentRepository.listByWorkspace(workspaceId);
    department = departments.find((d) => String(d.name || "").trim().toLowerCase() === "general");
  }
  if (!department) {
    department = await departmentRepository.create({ workspace_id: workspaceId, name: "General" });
  }

  let isHeadAdmin = false;
  try {
    const company = await companySettingsService.findCompanyForWorkspace(workspaceId);
    isHeadAdmin = Boolean(company && company.owner_user_id === userId);
  } catch {
    isHeadAdmin = false;
  }

  const name = cleanText(fullName, 120) || String(email || normalisedEmail).split("@")[0] || "User";
  const employeeCode = `EMP-${name.replace(/[^A-Za-z]/g, "").substring(0, 4).toUpperCase() || "USER"}${userId
    .substring(0, 4)
    .toUpperCase()}`;

  return employeeService.createEmployee(workspaceId, {
    employeeCode,
    fullName: name,
    email: email || null,
    designation: isHeadAdmin ? "Founder" : "Member",
    departmentId: department.id,
    userId,
    dateOfJoining: new Date().toISOString().split("T")[0],
    employmentStatus: "active",
    employmentType: "full_time",
  });
}

/** Profile row for a new member; keeps an existing name, never overwrites it. */
async function ensureProfile({ userId, email, fullName }) {
  const { data } = await supabaseAdmin.from("profiles").select("id, full_name").eq("id", userId).maybeSingle();
  if (data) {
    if (!data.full_name && fullName) {
      await supabaseAdmin.from("profiles").update({ full_name: fullName }).eq("id", userId);
    }
    return;
  }
  await supabaseAdmin.from("profiles").insert({
    id: userId,
    email,
    full_name: fullName || String(email || "").split("@")[0],
    currency: "₹",
    theme: "dark",
  });
}

/** Name the person typed at signup (auth user metadata), if any. */
function nameFromUser(user) {
  return cleanText(user?.user_metadata?.full_name || user?.user_metadata?.name, 120);
}

/**
 * Turn a signed-in person into a member: profile, membership (with who
 * fills details), employee record. Used by invites and approvals.
 */
async function addMember({ workspaceId, user, roleId, departmentId, detailsBy }) {
  const fullName = user.fullName || null;
  await ensureProfile({ userId: user.id, email: user.email, fullName });

  const row = {
    workspace_id: workspaceId,
    user_id: user.id,
    role_id: roleId,
    department_id: departmentId || null,
    status: "active",
    details_by: detailsBy,
  };
  let membership;
  try {
    membership = await membershipRepository.create(row);
  } catch (err) {
    // Before migration 029 there is no details_by column: join anyway.
    if (!migrationNeeded(err)) throw err;
    delete row.details_by;
    membership = await membershipRepository.create(row);
  }

  try {
    await ensureEmployeeForMember(workspaceId, {
      userId: user.id,
      email: user.email,
      fullName,
      departmentId,
    });
  } catch (err) {
    // The member is in; GET /employees/me creates the record later if this failed.
    console.warn(`[joinService] could not create employee record: ${err.message}`);
  }
  return membership;
}

// ── Company code: the joinee's side ───────────────────────────────────

async function findJoinableCompany(code) {
  const normalised = companySettingsService.normaliseCode(code);
  if (!normalised || normalised.length < 3) throw new ApiError(400, "Enter your company code.");
  const company = await companySettingsService.findCompanyByCode(normalised);
  if (!company || company.deleted_at || company.status === "suspended") {
    throw new ApiError(404, "No company has that code. Check it with your HR or admin.");
  }
  const { data: workspace, error } = await supabaseAdmin
    .from("workspaces")
    .select("id, name")
    .eq("company_id", company.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!workspace) throw new ApiError(404, "That company isn't set up for joining yet.");
  return { company, workspace };
}

/** GET /api/join/lookup?code= — just enough to confirm it's the right company. */
async function lookupCompany(code) {
  const { company } = await findJoinableCompany(code);
  return { name: company.name, company_code: company.company_code };
}

/** POST /api/join/requests — ask to join; returns the (new or existing) pending request. */
async function requestToJoin(user, { code, fullName, message }) {
  const { company, workspace } = await findJoinableCompany(code);

  const member = await membershipRepository.findActiveMembership(user.id, workspace.id);
  if (member) throw new ApiError(400, `You're already a member of ${company.name}.`);

  const existing = await supabaseAdmin
    .from("join_requests")
    .select("id, status, created_at")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .maybeSingle();
  const missing = migrationNeeded(existing.error);
  if (missing) throw missing;
  if (existing.error) throw existing.error;
  if (existing.data) return { ...existing.data, company: { name: company.name } };

  const name = cleanText(fullName, 120) || nameFromUser(user);
  await ensureProfile({ userId: user.id, email: user.email, fullName: name });

  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .insert({
      workspace_id: workspace.id,
      user_id: user.id,
      email: String(user.email || "").toLowerCase(),
      full_name: name,
      message: cleanText(message, 500),
    })
    .select("id, status, created_at")
    .single();
  if (error) throw migrationNeeded(error) || error;
  return { ...data, company: { name: company.name } };
}

/** GET /api/join/requests/mine — the joinee's own requests, newest first. */
async function listMyRequests(userId) {
  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .select("id, status, created_at, decided_at, workspaces:workspace_id ( name, companies:company_id ( name ) )")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) {
    if (migrationNeeded(error)) return [];
    throw error;
  }
  return (data || []).map((r) => ({
    id: r.id,
    status: r.status,
    created_at: r.created_at,
    decided_at: r.decided_at,
    company: { name: r.workspaces?.companies?.name || r.workspaces?.name || null },
  }));
}

async function cancelMyRequest(userId, requestId) {
  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .update({ status: "cancelled", decided_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) throw migrationNeeded(error) || error;
  if (!data) throw new ApiError(404, "No pending request to cancel.");
  return { id: data.id, status: "cancelled" };
}

// ── Company code: HR's side ───────────────────────────────────────────

async function listRequests(workspaceId, status = "pending") {
  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .select("id, email, full_name, message, status, created_at, decided_at")
    .eq("workspace_id", workspaceId)
    .eq("status", status)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) {
    if (migrationNeeded(error)) return [];
    throw error;
  }
  return data || [];
}

async function findPendingRequest(workspaceId, requestId) {
  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .select("*")
    .eq("id", requestId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw migrationNeeded(error) || error;
  if (!data) throw new ApiError(404, "Join request not found.");
  if (data.status !== "pending") throw new ApiError(400, `This request was already ${data.status}.`);
  return data;
}

async function approveRequest(workspaceId, requestId, actorId, { roleId, departmentId, detailsBy }) {
  const request = await findPendingRequest(workspaceId, requestId);
  // Same role/department checks as invites.
  const { validateInviteTargets } = require("./invitationService");
  await validateInviteTargets({ workspaceId, roleId, departmentId });
  const who = await resolveDetailsBy(workspaceId, detailsBy);

  const already = await membershipRepository.findActiveMembership(request.user_id, workspaceId);
  if (!already) {
    await addMember({
      workspaceId,
      user: { id: request.user_id, email: request.email, fullName: request.full_name },
      roleId,
      departmentId,
      detailsBy: who,
    });
  }

  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .update({
      status: "approved",
      role_id: roleId,
      department_id: departmentId || null,
      details_by: who,
      decided_by: actorId,
      decided_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .select("id, status, email, full_name")
    .single();
  if (error) throw error;
  return data;
}

async function rejectRequest(workspaceId, requestId, actorId) {
  await findPendingRequest(workspaceId, requestId);
  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .update({ status: "rejected", decided_by: actorId, decided_at: new Date().toISOString() })
    .eq("id", requestId)
    .select("id, status, email, full_name")
    .single();
  if (error) throw error;
  return data;
}

// ── Details step ──────────────────────────────────────────────────────

const SELF_FIELDS = {
  full_name: 120,
  phone: 30,
  address: 300,
  emergency_contact_name: 120,
  emergency_contact_phone: 30,
};

function cleanDetails(input, { hr = false } = {}) {
  const out = {};
  for (const [field, max] of Object.entries(SELF_FIELDS)) {
    if (input[field] !== undefined) out[field] = cleanText(input[field], max);
  }
  if (out.full_name === null) throw new ApiError(422, "Full name can't be empty.");
  if (!out.phone && !hr) throw new ApiError(422, "Add a phone number.");
  if (hr && input.designation !== undefined) {
    out.designation = cleanText(input.designation, 120);
    if (!out.designation) throw new ApiError(422, "Designation can't be empty.");
  }
  return out;
}

async function membershipRow(workspaceId, { membershipId, userId }) {
  let query = supabaseAdmin
    .from("memberships")
    .select("id, user_id, department_id, details_by, details_completed_at")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  query = membershipId ? query.eq("id", membershipId) : query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw migrationNeeded(error) || error;
  return data;
}

async function writeDetails(workspaceId, membership, fields, { email, departmentId }) {
  const employee = await ensureEmployeeForMember(workspaceId, {
    userId: membership.user_id,
    email,
    fullName: fields.full_name,
    departmentId: departmentId || membership.department_id,
  });
  const patch = { ...fields };
  if (departmentId) patch.department_id = departmentId;
  if (Object.keys(patch).length) {
    const { error } = await supabaseAdmin
      .from("employees")
      .update(patch)
      .eq("id", employee.id)
      .eq("workspace_id", workspaceId);
    if (error) throw error;
  }
  if (fields.full_name) {
    await supabaseAdmin.from("profiles").update({ full_name: fields.full_name }).eq("id", membership.user_id);
  }
  await supabaseAdmin
    .from("memberships")
    .update({ details_completed_at: new Date().toISOString() })
    .eq("id", membership.id);
  return { employee_id: employee.id, details_completed: true };
}

/** POST /api/join/me/details — the joinee fills in their own details. */
async function saveMyDetails(workspaceId, user, input) {
  const membership = await membershipRow(workspaceId, { userId: user.id });
  if (!membership) throw new ApiError(403, "You're not a member of this company.");
  return writeDetails(workspaceId, membership, cleanDetails(input), { email: user.email });
}

/** POST /api/join/members/:membershipId/details — HR fills them in. */
async function saveMemberDetails(workspaceId, membershipId, input) {
  const membership = await membershipRow(workspaceId, { membershipId });
  if (!membership) throw new ApiError(404, "Member not found.");
  const departmentId = cleanText(input.department_id, 64);
  if (departmentId) {
    const department = await departmentRepository.findByIdInWorkspace(departmentId, workspaceId);
    if (!department) throw new ApiError(404, "Department not found");
  }
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("email")
    .eq("id", membership.user_id)
    .maybeSingle();
  return writeDetails(workspaceId, membership, cleanDetails(input, { hr: true }), {
    email: profile?.email || null,
    departmentId,
  });
}

/** GET /api/join/me — what the signed-in member still has to do here. */
async function getMyStatus(workspaceId, userId) {
  if (!workspaceId) return { needs_details: false };
  try {
    const membership = await membershipRow(workspaceId, { userId });
    return {
      needs_details: Boolean(
        membership && membership.details_by === "joiner" && !membership.details_completed_at
      ),
    };
  } catch (err) {
    if (err.statusCode === 503) return { needs_details: false };
    throw err;
  }
}

/** GET /api/join/details-pending — members whose details aren't filled in yet (HR). */
async function listDetailsPending(workspaceId) {
  const { data, error } = await supabaseAdmin
    .from("memberships")
    .select("id, user_id, details_by, joined_at, department_id, roles:role_id ( name )")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .not("details_by", "is", null)
    .is("details_completed_at", null)
    .order("joined_at", { ascending: true });
  if (error) {
    if (migrationNeeded(error)) return [];
    throw error;
  }
  const ids = (data || []).map((m) => m.user_id);
  const profiles = ids.length
    ? (await supabaseAdmin.from("profiles").select("id, email, full_name").in("id", ids)).data || []
    : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return (data || []).map((m) => ({
    membership_id: m.id,
    user_id: m.user_id,
    email: byId.get(m.user_id)?.email || null,
    full_name: byId.get(m.user_id)?.full_name || null,
    role: m.roles?.name || null,
    department_id: m.department_id,
    details_by: m.details_by,
    joined_at: m.joined_at,
  }));
}

module.exports = {
  DETAILS_BY,
  resolveDetailsBy,
  ensureEmployeeForMember,
  ensureProfile,
  nameFromUser,
  addMember,
  lookupCompany,
  requestToJoin,
  listMyRequests,
  cancelMyRequest,
  listRequests,
  approveRequest,
  rejectRequest,
  cleanDetails,
  saveMyDetails,
  saveMemberDetails,
  getMyStatus,
  listDetailsPending,
};
