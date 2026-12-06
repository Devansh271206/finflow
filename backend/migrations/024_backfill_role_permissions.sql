-- ============================================================================
-- Migration 024: Backfill permissions the code checks but no migration seeded
-- ------------------------------------------------------------------------
-- utils/permissionRegistry.js gates routes on these keys, but they were
-- either never inserted (payroll.*, salary.read_department,
-- permission_grants.manage, activity.read) or never granted to any role
-- (employees.read, employees.manage). Effect before this migration: even
-- the Founder/Admin role got "Access Denied" on the Employees directory
-- and 403s on payroll, salary history, permission grants and the
-- activity feed.
--
-- Grants follow the comments in permissionRegistry.js:
--   admin        employees.read/manage, payroll.manage/read/read_aggregate,
--                permission_grants.manage, notifications.manage, activity.read
--   finance_ops  payroll.read_aggregate (aggregate only), activity.read
--   dept_lead    employees.read (scoped to own department in the
--                controllers), activity.read
--   employee     activity.read (activity is row-scoped to the viewer)
-- salary.read_department is created but granted to no role on purpose:
-- it is a per-membership grant (membership_permission_grants).
--
-- Also re-applies 020's activity.read / notifications.manage seed, which
-- was missing from this database. Idempotent: safe to run more than once.
-- ============================================================================

INSERT INTO permissions (key, description)
VALUES
  ('employees.read', 'View the employee directory (Dept Lead: own department only)'),
  ('employees.manage', 'Create and edit employee records'),
  ('salary.read_department', 'Per-membership grant: read salary/payroll rows for a department'),
  ('permission_grants.manage', 'Grant and revoke per-membership permissions'),
  ('payroll.manage', 'Create and edit payroll records (Admin/HR)'),
  ('payroll.read', 'Read individual payroll records (still subject to salary.read_department)'),
  ('payroll.read_aggregate', 'Read aggregate payroll totals only (Finance)'),
  ('activity.read', 'View organization activity feed, scoped by role'),
  ('notifications.manage', 'Create organization-wide announcement notifications')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM (
  VALUES
    ('admin', 'employees.read'),
    ('admin', 'employees.manage'),
    ('admin', 'permission_grants.manage'),
    ('admin', 'payroll.manage'),
    ('admin', 'payroll.read'),
    ('admin', 'payroll.read_aggregate'),
    ('admin', 'notifications.manage'),
    ('finance_ops', 'payroll.read_aggregate'),
    ('dept_lead', 'employees.read')
) AS grants(role_key, permission_key)
JOIN roles r ON r.key = grants.role_key
JOIN permissions p ON p.key = grants.permission_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- activity.read for every role that can read departments (same rule as 020).
INSERT INTO role_permissions (role_id, permission_id)
SELECT DISTINCT rp.role_id, activity_read.id
FROM role_permissions rp
JOIN permissions dept_read ON dept_read.id = rp.permission_id AND dept_read.key = 'departments.read'
CROSS JOIN (SELECT id FROM permissions WHERE key = 'activity.read') AS activity_read
ON CONFLICT (role_id, permission_id) DO NOTHING;
