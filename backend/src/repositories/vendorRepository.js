/**
 * Vendor Repository
 * ------------------------------------------------------------------
 * Thin data-access layer wrapping Supabase client calls for
 * `vendors`. Mirrors the shape of departmentRepository.js /
 * workspaceRepository.js (PRD §10.1 — services/controllers never
 * touch Supabase query syntax directly).
 *
 * Table: vendors (migrations/008_vendor_management.sql)
 * Columns: id, workspace_id, name, contact_name, contact_email,
 *          contact_phone, tax_id, is_active, is_subscription,
 *          billing_cycle, auto_renew, license_count, license_used,
 *          last_used_at, functional_tag, owner_department_id,
 *          next_billing_date, status, created_at, updated_at
 * Constraint: unique (workspace_id, name)
 *
 * No hard-delete function is exposed here on purpose, same rationale
 * as departmentRepository — a vendor referenced by transaction
 * history must never be hard-deleted. Deactivation goes through
 * update().
 */

const { supabaseAdmin } = require("../config/supabase");
const { fetchAllRows } = require("../utils/fetchAllRows");

const SELECT_COLUMNS =
  "id, workspace_id, name, contact_name, contact_email, contact_phone, tax_id, is_active, is_subscription, billing_cycle, auto_renew, license_count, license_used, last_used_at, functional_tag, owner_department_id, next_billing_date, status, created_at, updated_at";

/**
 * List vendors for a workspace. By default returns both active and
 * inactive rows (frontend is responsible for badge/filter display) so
 * Admin/Finance can still see and reactivate a deactivated vendor.
 * `subscriptionsOnly` backs the Subscriptions filtered view (PRD
 * §15.7: "not a separate table") — vendorController.getSubscriptions
 * already calls this with { subscriptionsOnly: true }.
 */
async function listByWorkspace(workspaceId, { activeOnly = false, subscriptionsOnly = false } = {}) {
  let query = supabaseAdmin
    .from("vendors")
    .select(SELECT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true });

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  if (subscriptionsOnly) {
    query = query.eq("is_subscription", true);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function findById(id) {
  const { data, error } = await supabaseAdmin
    .from("vendors")
    .select(SELECT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Scoped lookup — confirms a vendor belongs to the given workspace
 * before the controller acts on it (defense-in-depth alongside RLS).
 */
async function findByIdInWorkspace(id, workspaceId) {
  const { data, error } = await supabaseAdmin
    .from("vendors")
    .select(SELECT_COLUMNS)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function findByNameInWorkspace(workspaceId, name) {
  const { data, error } = await supabaseAdmin
    .from("vendors")
    .select(SELECT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .ilike("name", name)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function create(payload) {
  const { data, error } = await supabaseAdmin
    .from("vendors")
    .insert(payload)
    .select(SELECT_COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * Partial update — used for both field edits and soft-delete/
 * reactivate (`is_active`). Never accepts workspace_id in payload;
 * callers must not allow a vendor to be reassigned across workspaces.
 */
async function update(id, payload) {
  const { data, error } = await supabaseAdmin
    .from("vendors")
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(SELECT_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Renewal Risk KPI (PRD §15's KPI table): active, subscription vendors
 * whose next_billing_date falls within `withinDays` days and whose
 * status is not yet 'reviewed'. Called by vendorController's
 * /api/vendors/analytics endpoint and roleDashboardService's
 * Admin/Finance dashboards.
 */
async function findRenewalRisks(workspaceId, withinDays = 30) {
  const today = new Date();
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + withinDays);

  const todayStr = today.toISOString().slice(0, 10);
  const horizonStr = horizon.toISOString().slice(0, 10);

  const { data, error } = await supabaseAdmin
    .from("vendors")
    .select(SELECT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .eq("is_subscription", true)
    .neq("status", "reviewed")
    .gte("next_billing_date", todayStr)
    .lte("next_billing_date", horizonStr)
    .order("next_billing_date", { ascending: true });

  if (error) throw error;
  return data;
}

/**
 * Total expense-transaction spend grouped by vendor, for the Vendor
 * Concentration KPI (top-5 vendors' share of total vendor spend) and
 * the Finance dashboard's vendor spend breakdown. Aggregated in JS
 * (Supabase's JS client has no server-side SUM/GROUP BY) — same
 * tradeoff budgetRepository.computeSpendForBudgets already makes.
 * Returns [{ vendorId, vendorName, total }].
 */
async function getSpendByVendor(workspaceId) {
  const data = await fetchAllRows(() =>
    supabaseAdmin
      .from("transactions")
      .select("id, vendor_id, amount, vendors(name)")
      .eq("workspace_id", workspaceId)
      .eq("type", "expense")
      .not("vendor_id", "is", null)
      .order("id", { ascending: true })
  );

  const totals = new Map();
  for (const row of data) {
    const existing = totals.get(row.vendor_id) || {
      vendorId: row.vendor_id,
      vendorName: row.vendors?.name || null,
      total: 0,
    };
    existing.total += Number(row.amount || 0);
    totals.set(row.vendor_id, existing);
  }

  return Array.from(totals.values());
}

module.exports = {
  listByWorkspace,
  findById,
  findByIdInWorkspace,
  findByNameInWorkspace,
  create,
  update,
  findRenewalRisks,
  getSpendByVendor,
  SELECT_COLUMNS,
};