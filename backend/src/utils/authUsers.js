/**
 * Find a Supabase Auth user id by email
 * ------------------------------------------------------------------
 * Uses the auth_user_id_by_email() database function
 * (migrations/025_auth_user_lookup.sql): one indexed lookup. If that
 * function is not installed yet, falls back to paging through
 * admin.listUsers (slow, but complete) and logs once.
 */

const { supabaseAdmin } = require("../config/supabase");

let warnedFallback = false;

async function scanAllUsers(normalised) {
  const PER_PAGE = 1000;
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw error;
    const users = data?.users || [];
    const match = users.find((u) => String(u.email || "").toLowerCase() === normalised);
    if (match) return match.id;
    if (users.length < PER_PAGE) return null;
  }
  return null;
}

async function findAuthUserIdByEmail(email) {
  const normalised = String(email || "").trim().toLowerCase();
  if (!normalised) return null;

  const { data, error } = await supabaseAdmin.rpc("auth_user_id_by_email", { p_email: normalised });
  if (!error) return data || null;

  if (!warnedFallback) {
    // eslint-disable-next-line no-console
    console.warn(
      `[authUsers] auth_user_id_by_email() unavailable (${error.message}); scanning users instead. ` +
        "Run migrations/025_auth_user_lookup.sql."
    );
    warnedFallback = true;
  }
  return scanAllUsers(normalised);
}

module.exports = { findAuthUserIdByEmail };
