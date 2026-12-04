-- ============================================================================
-- Migration 025: Look up an auth user id by email
-- ------------------------------------------------------------------------
-- Password reset and "add member by email" had to page through every
-- Supabase Auth user (admin.listUsers, 1000 per page) to find one email.
-- That is slow, gets slower with every user, and the password-reset
-- version only looked at the first 1000. This function does a single
-- indexed lookup instead. Backend-only: callable by the service role.
--
-- Until this runs, the backend falls back to the paged scan.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.auth_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = auth, public
AS $$
  SELECT id
  FROM auth.users
  WHERE lower(email) = lower(trim(p_email))
  ORDER BY created_at
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role;

-- Make the API see the new function right away.
NOTIFY pgrst, 'reload schema';
