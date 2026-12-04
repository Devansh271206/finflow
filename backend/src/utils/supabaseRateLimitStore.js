/**
 * Shared rate-limit store backed by Supabase
 * ------------------------------------------------------------------
 * express-rate-limit's default MemoryStore counts per process. On
 * Vercel each serverless instance has its own memory, so limits were
 * not really enforced. This store keeps counters in the rate_limits
 * table (migrations/023_rate_limits.sql) via an atomic RPC.
 *
 * If the RPC fails (migration not applied yet, database unreachable)
 * the store falls back to an in-memory MemoryStore and logs once, so a
 * rate-limit problem never takes the API down.
 */

const { MemoryStore } = require("express-rate-limit");
const { supabaseAdmin } = require("../config/supabase");

class SupabaseRateLimitStore {
  constructor({ prefix = "rl" } = {}) {
    this.prefix = prefix;
    this.fallback = new MemoryStore();
    this.useFallback = false;
    this.warned = false;
  }

  init(options) {
    this.windowMs = options.windowMs;
    this.fallback.init(options);
  }

  key(key) {
    return `${this.prefix}:${key}`;
  }

  fallBack(reason) {
    if (!this.warned) {
      // eslint-disable-next-line no-console
      console.warn(
        `[rateLimit] Shared store unavailable (${reason}); using in-memory counts. ` +
          "Run migrations/023_rate_limits.sql to enable shared limits."
      );
      this.warned = true;
    }
    this.useFallback = true;
  }

  async increment(key) {
    if (!this.useFallback) {
      const { data, error } = await supabaseAdmin.rpc("rate_limit_hit", {
        p_key: this.key(key),
        p_window_ms: this.windowMs,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) {
        return { totalHits: row.hits, resetTime: new Date(row.reset_at) };
      }
      this.fallBack(error?.message || "no result");
    }
    return this.fallback.increment(key);
  }

  async decrement(key) {
    if (!this.useFallback) {
      const { error } = await supabaseAdmin.rpc("rate_limit_decrement", { p_key: this.key(key) });
      if (!error) return;
      this.fallBack(error.message);
    }
    return this.fallback.decrement(key);
  }

  async resetKey(key) {
    if (!this.useFallback) {
      await supabaseAdmin.from("rate_limits").delete().eq("key", this.key(key));
    }
    return this.fallback.resetKey(key);
  }
}

module.exports = { SupabaseRateLimitStore };
