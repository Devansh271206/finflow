/**
 * Platform Admin Repository
 * ------------------------------------------------------------------
 * Thin data-access layer for Platform Admin's organization management
 * and platform-wide stats. Reuses `companies` (this codebase's name
 * for "organization") rather than a new table — companyRepository.js
 * already owns basic CRUD; this repository owns the platform-admin-
 * specific reads (lifecycle actions, cross-org stats) that
 * companyRepository.js has no reason to know about.
 *
 * Employee/workspace counts are derived via workspace_id, not a
 * denormalized company_id on employees — employees are workspace-
 * scoped (see employeeRepository.js), and a company can have multiple
 * workspaces (see workspaceRepository.findByCompany), so "how many
 * employees does this org have" is a two-step lookup: company ->
 * workspace ids -> employee count where workspace_id IN (...).
 *
 * Explicitly NOT included (out of v1 scope per this sprint's
 * instructions — see platformAdminService.js header for the full
 * list): billing/subscription data, feature flags, health monitoring,
 * real audit-log storage (no audit_logs table exists in this schema
 * snapshot to read from).
 */

const { supabaseAdmin } = require("../config/supabase");

const ORG_SELECT_COLUMNS =
  "id, name, slug, logo, industry, currency, timezone, country, owner_user_id, status, created_at, updated_at, deleted_at";

// Company setup columns (migration 027). Selected when present; if the
// migration hasn't run yet, reads fall back to ORG_SELECT_COLUMNS.
const SETUP_COLUMNS = "company_code, settings, enabled_modules, dashboard_hidden_cards";
const UNDEFINED_COLUMN = "42703";

async function selectCompanies(build) {
  const first = await build(`${ORG_SELECT_COLUMNS}, ${SETUP_COLUMNS}`);
  if (!first.error || first.error.code !== UNDEFINED_COLUMN) return first;
  return build(ORG_SELECT_COLUMNS);
}

/** Map of user id -> { id, email, full_name } from profiles. */
async function profilesById(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from("profiles").select("id, email, full_name").in("id", ids);
  if (error) throw error;
  return new Map((data || []).map((p) => [p.id, p]));
}

async function countMembersForWorkspaces(workspaceIds) {
  if (!workspaceIds.length) return 0;
  const { count, error } = await supabaseAdmin
    .from("memberships")
    .select("id", { count: "exact", head: true })
    .in("workspace_id", workspaceIds)
    .eq("status", "active");
  if (error) throw error;
  return count || 0;
}

function headAdminOf(company, profiles) {
  const p = profiles.get(company.owner_user_id);
  if (!company.owner_user_id) return null;
  return { id: company.owner_user_id, email: p?.email || null, full_name: p?.full_name || null };
}

async function getWorkspaceIdsForCompany(companyId) {
  const { data, error } = await supabaseAdmin
    .from("workspaces")
    .select("id")
    .eq("company_id", companyId);
  if (error) throw error;
  return (data || []).map((w) => w.id);
}

async function countEmployeesForWorkspaces(workspaceIds) {
  if (!workspaceIds.length) return 0;
  const { count, error } = await supabaseAdmin
    .from("employees")
    .select("id", { count: "exact", head: true })
    .in("workspace_id", workspaceIds);
  if (error) throw error;
  return count || 0;
}

/**
 * List all organizations (excluding soft-deleted), optionally filtered
 * by status, with a per-org employee count and workspace count for the
 * Organizations list page. Not paginated in v1 — organization counts
 * for a single-instance FinFlow deployment are expected to be in the
 * dozens/low hundreds, not a scale that needs server-side pagination
 * yet; revisit if that assumption stops holding.
 */
async function listOrganizations({ status } = {}) {
  const { data: companies, error } = await selectCompanies((columns) => {
    let query = supabaseAdmin
      .from("companies")
      .select(columns)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    return query;
  });
  if (error) throw error;

  const profiles = await profilesById((companies || []).map((c) => c.owner_user_id));

  return Promise.all(
    (companies || []).map(async (company) => {
      const workspaceIds = await getWorkspaceIdsForCompany(company.id);
      const [employeeCount, memberCount] = await Promise.all([
        countEmployeesForWorkspaces(workspaceIds),
        countMembersForWorkspaces(workspaceIds),
      ]);
      return {
        ...company,
        head_admin: headAdminOf(company, profiles),
        workspaceCount: workspaceIds.length,
        employeeCount,
        memberCount,
      };
    })
  );
}

async function getOrganizationById(id) {
  const { data: company, error } = await selectCompanies((columns) =>
    supabaseAdmin.from("companies").select(columns).eq("id", id).is("deleted_at", null).maybeSingle()
  );
  if (error) throw error;
  if (!company) return null;

  const { data: workspaces, error: wsError } = await supabaseAdmin
    .from("workspaces")
    .select("id, name, created_at")
    .eq("company_id", id)
    .order("created_at", { ascending: true });
  if (wsError) throw wsError;
  const workspaceIds = (workspaces || []).map((w) => w.id);

  let memberships = [];
  if (workspaceIds.length) {
    const { data, error: mError } = await supabaseAdmin
      .from("memberships")
      .select("id, workspace_id, user_id, status, joined_at, roles:role_id ( key, name )")
      .in("workspace_id", workspaceIds)
      .order("joined_at", { ascending: true });
    if (mError) throw mError;
    memberships = data || [];
  }

  const [employeeCount, profiles] = await Promise.all([
    countEmployeesForWorkspaces(workspaceIds),
    profilesById([company.owner_user_id, ...memberships.map((m) => m.user_id)]),
  ]);

  const members = memberships.map((m) => ({
    id: m.id,
    workspace_id: m.workspace_id,
    user_id: m.user_id,
    email: profiles.get(m.user_id)?.email || null,
    full_name: profiles.get(m.user_id)?.full_name || null,
    role: m.roles?.name || m.roles?.key || null,
    status: m.status,
    joined_at: m.joined_at,
    is_head_admin: m.user_id === company.owner_user_id,
  }));

  return {
    ...company,
    head_admin: headAdminOf(company, profiles),
    workspaces: workspaces || [],
    members,
    workspaceCount: workspaceIds.length,
    memberCount: members.filter((m) => m.status === "active").length,
    employeeCount,
  };
}

async function setOrganizationStatus(id, status) {
  const { data, error } = await supabaseAdmin
    .from("companies")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null)
    .select(ORG_SELECT_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function softDeleteOrganization(id) {
  const { data, error } = await supabaseAdmin
    .from("companies")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null)
    .select(ORG_SELECT_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Platform-wide counters for the Platform Dashboard / Platform
 * Analytics pages. Kept as a handful of independent count queries
 * (not one giant joined query) so a slow/failing one doesn't take the
 * rest down — Promise.all still parallelizes them.
 */
async function getPlatformStats() {
  const [{ count: totalOrgs }, { count: activeOrgs }, { count: suspendedOrgs }, { count: totalEmployees }] =
    await Promise.all([
      supabaseAdmin.from("companies").select("id", { count: "exact", head: true }).is("deleted_at", null),
      supabaseAdmin
        .from("companies")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("status", "active"),
      supabaseAdmin
        .from("companies")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("status", "suspended"),
      supabaseAdmin.from("employees").select("id", { count: "exact", head: true }),
    ]);

  return {
    totalOrganizations: totalOrgs || 0,
    activeOrganizations: activeOrgs || 0,
    suspendedOrganizations: suspendedOrgs || 0,
    totalEmployees: totalEmployees || 0,
  };
}

/**
 * Organization signups per month for the last N months, for a simple
 * growth chart on Platform Analytics. Aggregated in JS rather than a
 * SQL date_trunc — supabase-js doesn't expose raw grouped aggregates
 * without a Postgres function, and this dataset (v1 org counts) is
 * small enough that fetching created_at values and grouping client-
 * side is not a meaningful cost.
 */
async function getOrganizationGrowth(months = 6) {
  const since = new Date();
  since.setMonth(since.getMonth() - (months - 1));
  since.setDate(1);

  const { data, error } = await supabaseAdmin
    .from("companies")
    .select("created_at")
    .is("deleted_at", null)
    .gte("created_at", since.toISOString());
  if (error) throw error;

  const buckets = new Map();
  (data || []).forEach((row) => {
    const d = new Date(row.created_at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    buckets.set(key, (buckets.get(key) || 0) + 1);
  });

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));
}

/** True when this user is a super admin (profiles.is_platform_admin). */
async function isPlatformAdmin(userId) {
  if (!userId) return false;
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.is_platform_admin);
}

module.exports = {
  isPlatformAdmin,
  listOrganizations,
  getOrganizationById,
  setOrganizationStatus,
  softDeleteOrganization,
  getPlatformStats,
  getOrganizationGrowth,
};
