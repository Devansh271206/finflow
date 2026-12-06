-- ============================================================================
-- Migration 027: Company code, company settings, modules and dashboard cards
-- ------------------------------------------------------------------------
-- Lets the company's head admin (companies.owner_user_id, the person who
-- registered the company) shape the company:
--
--   company_code             unique, human-friendly company ID, e.g.
--                            ACME-4F2A1. Generated at signup, editable by
--                            the head admin. Unique regardless of case.
--   settings                 work policy and profile details collected at
--                            signup (company size, financial year, working
--                            days, office hours, leave and expense policy).
--                            The signup wizard used to collect these and
--                            then throw them away.
--   enabled_modules          which optional modules the company uses
--                            (budgets, payroll, vendors, ...). NULL means
--                            "all modules on", so existing companies keep
--                            working exactly as before.
--   dashboard_hidden_cards   per dashboard role, the cards the head admin
--                            has hidden: {"executive": ["vendor_summary"]}.
--                            Stores hidden cards (not shown ones) so cards
--                            added in future releases appear by default.
--
-- Idempotent: safe to run more than once.
-- ============================================================================

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS company_code text,
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS enabled_modules text[],
  ADD COLUMN IF NOT EXISTS dashboard_hidden_cards jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Give every existing company a code: first 4 letters/digits of the name,
-- then 5 characters derived from its id (unique in practice; the index
-- below enforces it).
UPDATE public.companies
SET company_code = upper(
      left(regexp_replace(coalesce(name, ''), '[^A-Za-z0-9]', '', 'g') || 'CO', 4)
    ) || '-' || upper(substr(md5(id::text), 1, 5))
WHERE company_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS companies_company_code_upper_key
  ON public.companies (upper(company_code));

-- Make the API see the new columns right away.
NOTIFY pgrst, 'reload schema';
