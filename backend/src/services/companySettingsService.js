/**
 * Company settings
 * ------------------------------------------------------------------
 * Everything the company's head admin can shape: profile (name, company
 * code, industry, region), work policy, which modules are on, and which
 * dashboard cards each role sees. Columns from migration 027.
 *
 * The head admin is companies.owner_user_id: the person who registered
 * the company. Only they can change these settings; every member can
 * read them (the app needs the module list and card choices to render).
 */

const crypto = require("crypto");
const { supabaseAdmin } = require("../config/supabase");
const ApiError = require("../utils/ApiError");
const { MODULES, normaliseModules, isModuleEnabled } = require("../utils/companyModules");

const DASHBOARD_ROLES = ["executive", "finance", "hr", "operations", "dept_lead", "employee"];
const WEEK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const CODE_PATTERN = /^[A-Z0-9](?:[A-Z0-9-]{1,18})[A-Z0-9]$/;
const CACHE_MS = 30 * 1000;

// workspaceId -> { company, at }. Read by requireModule on every request;
// cleared for a company as soon as its settings change.
const cache = new Map();

// The leave type the work policy's paid-leave days apply to (created at signup).
const PAID_LEAVE_TYPE = "Paid Leave";

function migrationMissing(error) {
  return /company_code|enabled_modules|dashboard_hidden_cards|settings/.test(error?.message || "") &&
    /column|schema cache/i.test(error?.message || "");
}

async function findCompanyById(companyId) {
  const { data, error } = await supabaseAdmin
    .from("companies")
    .select("*")
    .eq("id", companyId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function findCompanyForWorkspace(workspaceId, { fresh = false } = {}) {
  if (!workspaceId) return null;
  const hit = cache.get(workspaceId);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.company;

  const { data: workspace, error } = await supabaseAdmin
    .from("workspaces")
    .select("company_id")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error) throw error;
  const company = workspace?.company_id ? await findCompanyById(workspace.company_id) : null;
  cache.set(workspaceId, { company, at: Date.now() });
  return company;
}

function forgetCompany(companyId) {
  for (const [workspaceId, entry] of cache) {
    if (entry.company?.id === companyId) cache.delete(workspaceId);
  }
}

// ── Company code ─────────────────────────────────────────────────────

function normaliseCode(code) {
  return String(code || "").trim().toUpperCase();
}

function validateCode(code) {
  if (!CODE_PATTERN.test(code) || code.includes("--")) {
    throw new ApiError(
      422,
      "Company code must be 3–20 characters: letters, numbers and single hyphens, starting and ending with a letter or number"
    );
  }
}

async function findCompanyByCode(code) {
  // Codes only contain A-Z, 0-9 and "-", so ilike is an exact,
  // case-insensitive match here. Anything else (notably the ilike
  // wildcards % and _) can't be a code: refuse it rather than match.
  const normalised = normaliseCode(code);
  if (!/^[A-Z0-9-]{1,40}$/.test(normalised)) return null;
  const { data, error } = await supabaseAdmin
    .from("companies")
    .select("id, name, company_code, status, deleted_at")
    .ilike("company_code", normalised)
    .is("deleted_at", null)
    .limit(1);
  if (error) {
    if (migrationMissing(error)) return null;
    throw error;
  }
  return data?.[0] || null;
}

/** e.g. "Acme Corp" -> "ACME-4F2A1". Retries until unused. */
async function generateCompanyCode(name) {
  const prefix = (String(name || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() + "CO").slice(0, 4);
  for (let i = 0; i < 10; i += 1) {
    const code = `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 5)}`;
    if (!(await findCompanyByCode(code))) return code;
  }
  throw new ApiError(500, "Could not generate a unique company code");
}

// ── Validation of editable fields ────────────────────────────────────

function timeString(value, label) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))) {
    throw new ApiError(422, `${label} must be a time like 09:30`);
  }
  return value;
}

function cleanSettings(input = {}) {
  const out = {};
  if (input.company_size !== undefined) out.company_size = String(input.company_size || "").slice(0, 40);
  if (input.financial_year !== undefined) out.financial_year = String(input.financial_year || "").slice(0, 40);
  if (input.working_days !== undefined) {
    if (!Array.isArray(input.working_days)) throw new ApiError(422, "working_days must be a list of days");
    out.working_days = WEEK_DAYS.filter((d) => input.working_days.includes(d));
    if (!out.working_days.length) throw new ApiError(422, "Pick at least one working day");
  }
  if (input.office_hours !== undefined) {
    const { start, end } = input.office_hours || {};
    out.office_hours = { start: timeString(start, "Office start"), end: timeString(end, "Office end") };
    if (end <= start) throw new ApiError(422, "Office hours must end after they start");
  }
  if (input.leave_annual_days !== undefined) {
    const days = Number(input.leave_annual_days);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      throw new ApiError(422, "Annual leave days must be a whole number from 0 to 365");
    }
    out.leave_annual_days = days;
  }
  if (input.expense_approval_threshold !== undefined) {
    const amount = Number(input.expense_approval_threshold);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new ApiError(422, "Expense approval threshold must be zero or more");
    }
    out.expense_approval_threshold = amount;
  }
  if (input.joiner_details !== undefined) {
    // Who fills in a new joinee's employee details by default (docs/new-joinee-flow.md).
    if (!["joiner", "hr"].includes(input.joiner_details)) {
      throw new ApiError(422, "joiner_details must be 'joiner' or 'hr'");
    }
    out.joiner_details = input.joiner_details;
  }
  return out;
}

function cleanHiddenCards(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(422, "dashboard_hidden_cards must be an object of role -> card keys");
  }
  const out = {};
  for (const role of DASHBOARD_ROLES) {
    const keys = input[role];
    if (keys === undefined) continue;
    if (!Array.isArray(keys)) throw new ApiError(422, `Hidden cards for ${role} must be a list`);
    const hidden = [...new Set(keys.filter((k) => /^[a-z0-9_]{1,40}$/.test(String(k))))];
    if (hidden.length) out[role] = hidden; // nothing hidden = leave the role out
  }
  return out;
}

// ── Read / update ────────────────────────────────────────────────────

function toResponse(company, userId) {
  return {
    id: company.id,
    name: company.name,
    company_code: company.company_code || null,
    logo: company.logo || null,
    industry: company.industry || null,
    currency: company.currency || null,
    timezone: company.timezone || null,
    country: company.country || null,
    settings: company.settings || {},
    enabled_modules: MODULES.filter((m) => isModuleEnabled(company, m.key)).map((m) => m.key),
    dashboard_hidden_cards: company.dashboard_hidden_cards || {},
    head_admin_user_id: company.owner_user_id,
    is_head_admin: Boolean(userId) && company.owner_user_id === userId,
    modules: MODULES,
    setup_complete: company.company_code !== undefined, // false until migration 027 runs
  };
}

async function getForWorkspace(workspaceId, userId) {
  const company = await findCompanyForWorkspace(workspaceId, { fresh: true });
  if (!company) throw new ApiError(404, "No company found for this workspace");
  return toResponse(company, userId);
}

async function updateForWorkspace(workspaceId, userId, body = {}) {
  const company = await findCompanyForWorkspace(workspaceId, { fresh: true });
  if (!company) throw new ApiError(404, "No company found for this workspace");
  if (company.owner_user_id !== userId) {
    throw new ApiError(403, "Only the company's head admin can change company settings");
  }

  const patch = {};
  if (body.name !== undefined) {
    const name = String(body.name || "").trim();
    if (!name) throw new ApiError(422, "Company name cannot be empty");
    if (name.length > 120) throw new ApiError(422, "Company name is too long");
    patch.name = name;
  }
  for (const field of ["industry", "currency", "timezone", "country", "logo"]) {
    if (body[field] !== undefined) patch[field] = body[field] === null ? null : String(body[field]).trim().slice(0, 200);
  }
  if (body.company_code !== undefined) {
    const code = normaliseCode(body.company_code);
    validateCode(code);
    const taken = await findCompanyByCode(code);
    if (taken && taken.id !== company.id) throw new ApiError(409, "That company code is already in use");
    patch.company_code = code;
  }
  if (body.settings !== undefined) {
    patch.settings = { ...(company.settings || {}), ...cleanSettings(body.settings) };
  }
  if (body.enabled_modules !== undefined) {
    const chosen = normaliseModules(body.enabled_modules);
    if (chosen === null) throw new ApiError(422, "enabled_modules must be a list");
    // Everything on is stored as NULL, so modules added later start on too.
    patch.enabled_modules = chosen.length === MODULES.length ? null : chosen;
  }
  if (body.dashboard_hidden_cards !== undefined) {
    patch.dashboard_hidden_cards = cleanHiddenCards(body.dashboard_hidden_cards);
  }
  if (!Object.keys(patch).length) return toResponse(company, userId);

  const { data, error } = await supabaseAdmin
    .from("companies")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", company.id)
    .select("*")
    .single();
  if (error) {
    if (migrationMissing(error)) {
      throw new ApiError(503, "Company settings need database migration 027_company_setup.sql");
    }
    if (error.code === "23505") throw new ApiError(409, "That company code is already in use");
    throw error;
  }
  forgetCompany(company.id);

  const oldDays = company.settings?.leave_annual_days;
  const newDays = data.settings?.leave_annual_days;
  if (Number.isInteger(newDays) && newDays !== oldDays) {
    await applyAnnualLeaveDays(company.id, newDays);
  }
  return toResponse(data, userId);
}

/**
 * The work policy's "paid leave days per year" is the Paid Leave type's
 * yearly allowance. Changing it updates that leave type in the
 * company's workspace(s), and this year's balances that still hold the
 * old default. Balances HR adjusted by hand keep their value.
 */
async function applyAnnualLeaveDays(companyId, days) {
  const { data: workspaces, error: wsError } = await supabaseAdmin
    .from("workspaces")
    .select("id")
    .eq("company_id", companyId);
  if (wsError) throw wsError;

  for (const { id: workspaceId } of workspaces || []) {
    const { data: types, error: typeError } = await supabaseAdmin
      .from("leave_types")
      .select("id, default_annual_days")
      .eq("workspace_id", workspaceId)
      .eq("name", PAID_LEAVE_TYPE);
    if (typeError) throw typeError;

    for (const type of types || []) {
      const previous = Number(type.default_annual_days);
      const { error: updateError } = await supabaseAdmin
        .from("leave_types")
        .update({ default_annual_days: days, updated_at: new Date().toISOString() })
        .eq("id", type.id);
      if (updateError) throw updateError;

      const { error: balanceError } = await supabaseAdmin
        .from("leave_balances")
        .update({ allocated_days: days, updated_at: new Date().toISOString() })
        .eq("leave_type_id", type.id)
        .eq("policy_period", String(new Date().getFullYear()))
        .eq("allocated_days", previous);
      if (balanceError) throw balanceError;
    }
  }
}

module.exports = {
  DASHBOARD_ROLES,
  findCompanyForWorkspace,
  forgetCompany,
  generateCompanyCode,
  cleanSettings,
  getForWorkspace,
  updateForWorkspace,
  applyAnnualLeaveDays,
  normaliseCode,
  validateCode,
  findCompanyByCode,
};
