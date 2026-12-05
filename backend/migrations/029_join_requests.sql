-- ============================================================================
-- Migration 029: New joinee flow (docs/new-joinee-flow.md)
-- ------------------------------------------------------------------------
-- 1. join_requests: a signed-in person asks to join a company with its
--    company code. HR (team.invite) approves (picking role, department and
--    who fills in the person's details) or rejects.
-- 2. invitations.details_by: for invites, HR picks who fills in details.
-- 3. memberships.details_by / details_completed_at: after joining, either
--    the joinee ('joiner') or HR ('hr') completes the employee details.
--    NULL details_by = nothing pending (all members from before this).
-- (028 is used by the portfolio statements work.)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.join_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  full_name     TEXT,
  message       TEXT,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  role_id       UUID REFERENCES public.roles(id),
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  details_by    TEXT CHECK (details_by IN ('joiner', 'hr')),
  decided_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One open request per person per company.
CREATE UNIQUE INDEX IF NOT EXISTS join_requests_one_pending
  ON public.join_requests (workspace_id, user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_join_requests_workspace_status
  ON public.join_requests (workspace_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_join_requests_user
  ON public.join_requests (user_id, created_at DESC);

-- Only the backend (service role) reads or writes this table.
ALTER TABLE public.join_requests ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.join_requests IS
  'Requests to join a company by its company code; approved or rejected by HR (team.invite).';

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS details_by TEXT CHECK (details_by IN ('joiner', 'hr'));

ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS details_by TEXT CHECK (details_by IN ('joiner', 'hr')),
  ADD COLUMN IF NOT EXISTS details_completed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.memberships.details_by IS
  'Who still has to fill in this member''s employee details: joiner | hr. NULL = nothing pending.';

-- Make the API see the new table and columns right away.
NOTIFY pgrst, 'reload schema';
