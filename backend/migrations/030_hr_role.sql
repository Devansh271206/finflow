-- ============================================================================
-- Migration 030: HR role
-- ------------------------------------------------------------------------
-- Until now an HR person had to be made a full Founder/Admin. The HR
-- role covers people work only:
--   people      employees, departments, teams, logins & invitations
--   leave       approve, manage, holidays, work calendar
--   payroll     record and read payroll (salary access comes with the
--               role, see membershipPermissionGrantService.SALARY_ROLES)
--   reports     export, activity feed, announcements
--   own money   submit their own expenses, like every employee
-- It has no budgets, vendors, revenue, company settings or audit log.
-- It can't manage Admin members or make anyone an Admin
-- (membershipService / invitationService enforce that).
-- The existing HR dashboard (dashboardRoleMap: "hr") is used for it.
-- Idempotent: safe to run more than once.
-- ============================================================================

ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_key_check;
ALTER TABLE roles ADD CONSTRAINT roles_key_check
  CHECK (key IN ('admin', 'finance_ops', 'hr', 'dept_lead', 'employee'));

INSERT INTO roles (key, name)
VALUES ('hr', 'HR')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key IN (
  'activity.read',
  'analytics.view',
  'approvals.submit',
  'calendar.configure',
  'categories.read',
  'dashboard.view',
  'departments.manage',
  'departments.read',
  'employees.manage',
  'employees.read',
  'holidays.manage',
  'holidays.read',
  'leave.approve',
  'leave.manage',
  'leave.read',
  'notifications.manage',
  'payroll.manage',
  'payroll.read',
  'payroll.read_aggregate',
  'reports.export',
  'team.invite',
  'team.manage',
  'teams.manage',
  'teams.read',
  'transactions.create',
  'transactions.delete',
  'transactions.edit',
  'transactions.read',
  'workspace.read'
)
WHERE r.key = 'hr'
ON CONFLICT (role_id, permission_id) DO NOTHING;
