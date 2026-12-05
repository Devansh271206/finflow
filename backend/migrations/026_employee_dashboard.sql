-- ============================================================================
-- Migration 026: Let Employees open their dashboard
-- ------------------------------------------------------------------------
-- The Employee role never had dashboard.view, so after signing in an
-- employee landed on "Couldn't load your dashboard - You do not have
-- permission (dashboard.view)". The app already has an Employee
-- dashboard (GET /api/dashboard/role-summary -> EmployeeDashboard), and
-- both dashboard endpoints only return the caller's own data (own
-- profile, leave, payslips, transactions), so granting the key exposes
-- nothing about anyone else.
--
-- Idempotent: safe to run more than once.
-- ============================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key = 'dashboard.view'
WHERE r.key = 'employee'
ON CONFLICT (role_id, permission_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
