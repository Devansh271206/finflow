/**
 * Fetch every row of a Supabase query, page by page.
 * ------------------------------------------------------------------
 * PostgREST returns at most `max_rows` rows per request (1000 by
 * default on Supabase) and silently drops the rest. Totals computed in
 * JS from a single unpaged query are therefore wrong once a workspace
 * passes that size. This helper requests consecutive ranges until a
 * short page comes back.
 *
 * `buildQuery` must return a NEW query builder on every call (builders
 * are single-use) and must apply a deterministic .order(); include a
 * unique column such as "id" as the last sort key so rows cannot shift
 * between pages.
 *
 *   const rows = await fetchAllRows(() =>
 *     supabaseAdmin.from("transactions").select("id, amount")
 *       .eq("workspace_id", workspaceId)
 *       .order("id", { ascending: true })
 *   );
 */

const PAGE_SIZE = 1000;
const MAX_PAGES = 500; // safety stop at 500k rows

async function fetchAllRows(buildQuery, { pageSize = PAGE_SIZE } = {}) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
  throw new Error(`fetchAllRows: stopped after ${MAX_PAGES * pageSize} rows`);
}

module.exports = { fetchAllRows };
