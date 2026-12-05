/**
 * Supabase JWT signing keys (JWKS), cached
 * ------------------------------------------------------------------
 * Projects using Supabase's asymmetric JWT signing keys issue ES256 (or
 * RS256) access tokens. SUPABASE_JWT_SECRET cannot verify those, so
 * without this every request fell back to a network call to Supabase
 * Auth. The public keys are published at
 * <SUPABASE_URL>/auth/v1/.well-known/jwks.json; this module fetches
 * them once, caches them, and refreshes when an unknown key id appears
 * (key rotation), at most once a minute.
 */

const crypto = require("crypto");

const CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_REFRESH_INTERVAL_MS = 60 * 1000;

let keysByKid = new Map();
let fetchedAt = 0;
let inFlight = null;

async function refresh() {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const res = await fetch(`${base}/auth/v1/.well-known/jwks.json`);
  if (!res.ok) throw new Error(`JWKS fetch failed: HTTP ${res.status}`);
  const { keys = [] } = await res.json();
  const next = new Map();
  for (const jwk of keys) {
    if (!jwk.kid) continue;
    try {
      next.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: "jwk" }));
    } catch {
      // skip keys Node cannot import
    }
  }
  keysByKid = next;
  fetchedAt = Date.now();
}

function refreshOnce() {
  if (!inFlight) {
    inFlight = refresh().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/** Public KeyObject for `kid`, or null when the project has no such key. */
async function getSigningKey(kid) {
  const age = Date.now() - fetchedAt;
  if (!fetchedAt || age > CACHE_TTL_MS || (!keysByKid.has(kid) && age > MIN_REFRESH_INTERVAL_MS)) {
    await refreshOnce();
  }
  return keysByKid.get(kid) || null;
}

module.exports = { getSigningKey };
