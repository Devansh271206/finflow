import {
  LayoutDashboard,
  IdCard,
  ArrowLeftRight,
  PieChart,
  Truck,
  Wallet,
  FileText,
  Users,
  CalendarDays,
  CalendarRange,
  Activity,
  Building,
  ShieldCheck,
} from 'lucide-react';

/**
 * Sidebar and combined pages
 * ------------------------------------------------------------------
 * The sidebar is grouped into sections, and each person only sees the
 * links their role and the company's switched-on modules allow.
 * Related pages share one link with tabs (People, Leave, Reports);
 * each tab carries its own rule. Profile and Settings live in the
 * avatar menu, not the sidebar.
 *
 * `can(key)` is the permission check, `on(module)` the module check.
 */

// Permissions that unlock at least one report (backend config/reportRegistry.js).
const REPORT_PERMISSIONS = [
  'employees.read',
  'departments.read',
  'leave.read',
  'payroll.read_aggregate',
  'transactions.read_all',
  'budgets.read',
  'vendors.read',
];

export const PEOPLE_TABS = [
  { key: 'employees', label: 'Employees', allowed: (can, on) => can('employees.read') && on('employees') },
  { key: 'departments', label: 'Departments', allowed: (can) => can('departments.read') },
  { key: 'access', label: 'Logins & roles', allowed: (can) => can('team.manage') },
  { key: 'letters', label: 'Letters', allowed: (can, on) => can('employees.manage') && on('employees') },
];

export const LEAVE_TABS = [
  { key: 'mine', label: 'My leave', allowed: (can) => can('leave.read') || can('leave.manage') },
  { key: 'approvals', label: 'Approvals', allowed: (can) => can('leave.approve') },
];

export const REPORT_TABS = [
  { key: 'reports', label: 'Reports', allowed: (can) => REPORT_PERMISSIONS.some((p) => can(p)) },
  { key: 'charts', label: 'Charts', allowed: (can, on) => can('analytics.view') && on('analytics') },
];

export function allowedTabs(tabs, can, on) {
  return tabs.filter((t) => t.allowed(can, on));
}

// Old addresses, kept working: where each one now lives.
export const MOVED_PAGES = {
  '/employees': '/people?tab=employees',
  '/departments': '/people?tab=departments',
  '/team': '/people?tab=access',
  '/leave-requests': '/leave?tab=mine',
  '/leave-approvals': '/leave?tab=approvals',
  '/analytics': '/reports?tab=charts',
  '/goals': '/dashboard',
};

/**
 * Sidebar sections for this person. Sections with no visible link are
 * dropped. `isAdmin`: head admin or the admin role (Company page).
 */
export function buildNavSections({ can, on, isAdmin, isPlatformAdmin }) {
  const sections = [
    {
      title: 'Home',
      items: [
        { name: 'Overview', path: '/dashboard', icon: LayoutDashboard, show: true },
        { name: 'My Portal', path: '/portal', icon: IdCard, show: true },
      ],
    },
    {
      title: 'Money',
      items: [
        { name: 'Transactions', path: '/transactions', icon: ArrowLeftRight, show: can('transactions.read') },
        { name: 'Budgets', path: '/budgets', icon: PieChart, show: can('budgets.read') && on('budgets') },
        { name: 'Vendors', path: '/vendors', icon: Truck, show: can('vendors.read') && on('vendors') },
        {
          name: 'Payroll',
          path: '/payroll',
          icon: Wallet,
          show: (can('payroll.read_aggregate') || can('payroll.manage')) && on('payroll'),
        },
        { name: 'Reports', path: '/reports', icon: FileText, show: allowedTabs(REPORT_TABS, can, on).length > 0 },
      ],
    },
    {
      title: 'People',
      items: [
        // Departments alone isn't worth a link: People needs one of the other two.
        { name: 'People', path: '/people', icon: Users, show: PEOPLE_TABS.some((t) => t.key !== 'departments' && t.allowed(can, on)) },
        { name: 'Leave', path: '/leave', icon: CalendarDays, show: on('leave') && allowedTabs(LEAVE_TABS, can, on).length > 0 },
        { name: 'Calendar', path: '/calendar', icon: CalendarRange, show: can('holidays.read') && on('calendar') },
      ],
    },
    {
      title: 'Company',
      items: [
        { name: 'Activity', path: '/activity', icon: Activity, show: can('activity.read') && on('activity') },
        { name: 'Company', path: '/company', icon: Building, show: isAdmin },
        { name: 'Super admin', path: '/platform', icon: ShieldCheck, show: isPlatformAdmin },
      ],
    },
  ];

  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => i.show) }))
    .filter((s) => s.items.length > 0);
}
