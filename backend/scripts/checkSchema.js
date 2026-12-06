/**
 * Schema & RLS check (read-only)
 * ------------------------------------------------------------------
 * Compares the live Supabase database against what this backend
 * expects, without reading or printing any row data or secrets:
 *
 *  1. Tables: every table the backend queries (`.from("...")` in
 *     src/) must exist.
 *  2. Columns: every column the migrations in migrations/ create or
 *     add must exist on its table.
 *  3. Anon exposure: for each table, counts how many rows the PUBLIC
 *     anon key can see (HEAD request, count only). A non-zero count
 *     means Row Level Security is off or a policy lets anyone read
 *     the table; the anon key ships inside the frontend bundle.
 *  4. Storage: the upload bucket exists.
 *
 * Usage:  npm run check:schema   (from backend/, reads backend/.env)
 * Exit code 1 when anything is missing or exposed.
 */

const fs = require("fs");
const path = require("path");

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "finflow-uploads";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in backend/.env");
  process.exit(1);
}

const SRC_DIR = path.resolve(__dirname, "../src");
const MIGRATIONS_DIR = path.resolve(__dirname, "../migrations");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
  );
}

/** Tables the backend code queries. */
function tablesUsedByCode() {
  const tables = new Set();
  for (const file of walk(SRC_DIR).filter((f) => f.endsWith(".js"))) {
    const src = fs.readFileSync(file, "utf8");
    for (const match of src.matchAll(/\.from\(\s*["'`]([a-z_][a-z0-9_]*)["'`]\s*\)/g)) {
      tables.add(match[1]);
    }
  }
  return tables;
}

const SQL_KEYWORDS = new Set([
  "constraint", "primary", "unique", "foreign", "check", "exclude", "like", "references",
]);

/** Columns each table should have, according to migrations/*.sql. */
function columnsFromMigrations() {
  const expected = new Map(); // table -> Map(column -> migration file)
  const add = (table, column, file) => {
    table = table.replace(/^public\./, "").replace(/"/g, "").toLowerCase();
    column = column.replace(/"/g, "").toLowerCase();
    if (SQL_KEYWORDS.has(column)) return;
    if (!expected.has(table)) expected.set(table, new Map());
    if (!expected.get(table).has(column)) expected.get(table).set(column, file);
  };

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    // Strip line comments so commented-out SQL is ignored.
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8").replace(/--[^\n]*/g, "");

    // CREATE TABLE [IF NOT EXISTS] name ( ... );
    for (const match of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*\(/gi)) {
      let depth = 1;
      let i = match.index + match[0].length;
      const start = i;
      while (i < sql.length && depth > 0) {
        if (sql[i] === "(") depth += 1;
        else if (sql[i] === ")") depth -= 1;
        i += 1;
      }
      const body = sql.slice(start, i - 1);
      // Split on top-level commas only.
      let level = 0;
      let current = "";
      const parts = [];
      for (const ch of body) {
        if (ch === "(") level += 1;
        if (ch === ")") level -= 1;
        if (ch === "," && level === 0) {
          parts.push(current);
          current = "";
        } else {
          current += ch;
        }
      }
      parts.push(current);
      for (const part of parts) {
        const col = part.trim().match(/^("?[a-z_][a-z0-9_]*"?)\s+/i);
        if (col) add(match[1], col[1], file);
      }
    }

    // ALTER TABLE [IF EXISTS] name ADD COLUMN [IF NOT EXISTS] col ..., ADD COLUMN ...
    for (const match of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)([^;]*);/gi)) {
      for (const col of match[2].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?("?[a-z_][a-z0-9_]*"?)/gi)) {
        add(match[1], col[1], file);
      }
      // A later migration may drop a column on purpose (e.g. 022 drops
      // invitations.token in favour of token_hash).
      for (const col of match[2].matchAll(/drop\s+column\s+(?:if\s+exists\s+)?("?[a-z_][a-z0-9_]*"?)/gi)) {
        const table = match[1].replace(/^public\./, "").replace(/"/g, "").toLowerCase();
        expected.get(table)?.delete(col[1].replace(/"/g, "").toLowerCase());
      }
    }
  }
  return expected;
}

async function rest(pathname, key, init = {}) {
  return fetch(`${SUPABASE_URL.replace(/\/+$/, "")}${pathname}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...(init.headers || {}) },
  });
}

/** Live tables -> Set(columns), from PostgREST's OpenAPI description. */
async function liveSchema() {
  const res = await rest("/rest/v1/", SUPABASE_SERVICE_ROLE_KEY, {
    headers: { Accept: "application/openapi+json" },
  });
  if (!res.ok) throw new Error(`Could not read schema: HTTP ${res.status}`);
  const spec = await res.json();
  const defs = spec.definitions || spec.components?.schemas || {};
  const live = new Map();
  for (const [table, def] of Object.entries(defs)) {
    live.set(table, new Set(Object.keys(def.properties || {})));
  }
  return live;
}

/** Rows visible to the public anon key (count only, no data). */
async function anonVisibleCount(table) {
  const res = await rest(`/rest/v1/${table}?select=*`, SUPABASE_ANON_KEY, {
    method: "HEAD",
    headers: { Prefer: "count=exact", Range: "0-0" },
  });
  if (!res.ok && res.status !== 206) return { error: `HTTP ${res.status}` };
  const range = res.headers.get("content-range") || "";
  const total = Number(range.split("/")[1]);
  return { count: Number.isFinite(total) ? total : null };
}

async function main() {
  const problems = [];
  const live = await liveSchema();
  const codeTables = tablesUsedByCode();
  const expected = columnsFromMigrations();

  console.log(`Live database: ${live.size} tables/views exposed through the API\n`);

  // 1. Tables used by code
  const missingTables = [...codeTables].filter((t) => !live.has(t)).sort();
  console.log(`1. Tables the backend queries: ${codeTables.size}, missing: ${missingTables.length}`);
  for (const table of missingTables) {
    console.log(`   MISSING TABLE  ${table}`);
    problems.push(`missing table ${table}`);
  }

  // 2. Columns from migrations
  const missingColumns = [];
  for (const [table, columns] of [...expected].sort()) {
    if (!live.has(table)) {
      if (!missingTables.includes(table)) {
        missingColumns.push(`   MISSING TABLE  ${table}  (created in ${[...columns.values()][0]})`);
        problems.push(`missing table ${table}`);
      }
      continue;
    }
    for (const [column, file] of columns) {
      if (!live.get(table).has(column)) {
        missingColumns.push(`   MISSING COLUMN ${table}.${column}  (from ${file})`);
        problems.push(`missing column ${table}.${column}`);
      }
    }
  }
  console.log(`\n2. Columns defined in migrations/: missing ${missingColumns.length}`);
  missingColumns.forEach((line) => console.log(line));

  // 3. Anon exposure
  console.log("\n3. Rows readable with the PUBLIC anon key (should all be 0):");
  if (!SUPABASE_ANON_KEY) {
    console.log("   skipped: SUPABASE_ANON_KEY not set");
  } else {
    const tables = [...codeTables].filter((t) => live.has(t)).sort();
    let exposed = 0;
    for (const table of tables) {
      const { count, error } = await anonVisibleCount(table);
      if (error) continue; // permission denied for anon = not exposed
      if (count > 0) {
        exposed += 1;
        console.log(`   EXPOSED        ${table}: ${count} row(s) readable by anyone with the anon key`);
        problems.push(`anon can read ${table}`);
      }
    }
    if (!exposed) console.log("   none exposed");
  }

  // 4. Storage bucket
  const bucketRes = await rest(`/storage/v1/bucket/${encodeURIComponent(BUCKET)}`, SUPABASE_SERVICE_ROLE_KEY);
  console.log(`\n4. Storage bucket "${BUCKET}": ${bucketRes.ok ? "exists" : `NOT FOUND (HTTP ${bucketRes.status})`}`);
  if (!bucketRes.ok) problems.push(`missing storage bucket ${BUCKET}`);

  // 5. Permissions: every key the code checks exists, and Admin holds all
  //    role-grantable ones (salary.read_department is a per-member grant).
  const { PERMISSIONS } = require("../src/utils/permissionRegistry");
  const PER_MEMBERSHIP_ONLY = new Set(["salary.read_department"]);
  const permRes = await rest("/rest/v1/permissions?select=id,key", SUPABASE_SERVICE_ROLE_KEY);
  const roleRes = await rest("/rest/v1/roles?select=id,key", SUPABASE_SERVICE_ROLE_KEY);
  if (permRes.ok && roleRes.ok) {
    const perms = await permRes.json();
    const roles = await roleRes.json();
    const keyById = new Map(perms.map((p) => [p.id, p.key]));
    const existing = new Set(perms.map((p) => p.key));
    const codeKeys = Object.values(PERMISSIONS);
    const missingKeys = codeKeys.filter((k) => !existing.has(k));
    console.log(`\n5. Permission keys used in code: ${codeKeys.length}, missing from permissions table: ${missingKeys.length}`);
    missingKeys.forEach((k) => {
      console.log(`   MISSING PERMISSION ${k}`);
      problems.push(`missing permission ${k}`);
    });
    const admin = roles.find((r) => r.key === "admin");
    if (admin) {
      const rpRes = await rest(`/rest/v1/role_permissions?select=permission_id&role_id=eq.${admin.id}`, SUPABASE_SERVICE_ROLE_KEY);
      const held = new Set((await rpRes.json()).map((r) => keyById.get(r.permission_id)));
      const adminMissing = codeKeys.filter((k) => !PER_MEMBERSHIP_ONLY.has(k) && !held.has(k));
      console.log(`   Admin role lacks: ${adminMissing.length ? adminMissing.join(", ") : "nothing"}`);
      adminMissing.forEach((k) => problems.push(`admin lacks ${k}`));
    }
  } else {
    console.log("\n5. Permissions: could not read the permissions/roles tables");
  }

  console.log(`\n${problems.length ? `FAILED: ${problems.length} problem(s)` : "OK: schema matches the backend"}`);
  process.exit(problems.length ? 1 : 0);
}

main().catch((err) => {
  console.error("Schema check failed to run:", err.message);
  process.exit(2);
});
