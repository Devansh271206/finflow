-- ============================================================================
-- Migration 023: Shared rate-limit counters
-- ------------------------------------------------------------------------
-- express-rate-limit keeps counts in memory by default. On Vercel every
-- serverless instance has its own memory, so a limit like "50 auth
-- requests per 15 minutes" was never really enforced. The backend's
-- SupabaseRateLimitStore (src/utils/supabaseRateLimitStore.js) keeps the
-- counters here instead, through the rate_limit_hit() function below.
--
-- Until this migration runs, the backend falls back to in-memory counting
-- (and logs a warning), so applying it is safe at any time.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  reset_at timestamptz NOT NULL
);

-- Backend-only table: RLS on with no policies, so the public anon key
-- and signed-in users can neither read nor write it.
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomically count one hit for `p_key` and return the running total and
-- when the current window ends. A new window starts once reset_at passes.
CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_key text, p_window_ms integer)
RETURNS TABLE (hits integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  INSERT INTO public.rate_limits AS rl (key, hits, reset_at)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_ms / 1000.0))
  ON CONFLICT (key) DO UPDATE
    SET hits = CASE WHEN rl.reset_at <= now() THEN 1 ELSE rl.hits + 1 END,
        reset_at = CASE WHEN rl.reset_at <= now()
                        THEN now() + make_interval(secs => p_window_ms / 1000.0)
                        ELSE rl.reset_at END
  RETURNING rl.hits, rl.reset_at;

  -- Housekeeping: occasionally drop windows that ended over a day ago.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE public.rate_limits.reset_at < now() - interval '1 day';
  END IF;
END;
$$;

-- Undo one hit (express-rate-limit calls this for skipped requests).
CREATE OR REPLACE FUNCTION public.rate_limit_decrement(p_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = p_key;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_decrement(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_decrement(text) TO service_role;

-- Make the API see the new table and functions right away.
NOTIFY pgrst, 'reload schema';
