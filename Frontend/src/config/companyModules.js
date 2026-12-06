/**
 * Company modules and dashboard cards
 * ------------------------------------------------------------------
 * The head admin switches modules on/off and picks which cards each
 * role's dashboard shows (Company Settings). The module list mirrors
 * backend/src/utils/companyModules.js; the backend also refuses API
 * calls for a module that is off, so hiding here is not the only guard.
 */

export const MODULES = [
  { key: 'budgets', label: 'Budgets', description: 'Spending limits and budget tracking' },
  { key: 'analytics', label: 'Analytics', description: 'Spending trends and cash-flow charts' },
  { key: 'vendors', label: 'Vendors', description: 'Vendors, subscriptions and renewals' },
  { key: 'employees', label: 'Employees', description: 'Employee directory and records' },
  { key: 'payroll', label: 'Payroll', description: 'Payroll records and payslips', requires: ['employees'] },
  { key: 'leave', label: 'Leave', description: 'Leave requests, approvals and balances' },
  { key: 'calendar', label: 'Calendar', description: 'Holidays and the company calendar' },
  { key: 'goals', label: 'Goals', description: 'Savings and financial goals' },
  { key: 'activity', label: 'Activity', description: 'Organization activity feed' },
];

// Which module a page belongs to. Pages not listed are core (always on).
export const PATH_MODULE = {
  '/budgets': 'budgets',
  '/analytics': 'analytics',
  '/vendors': 'vendors',
  '/employees': 'employees',
  '/payroll': 'payroll',
  '/leave-requests': 'leave',
  '/leave-approvals': 'leave',
  '/calendar': 'calendar',
  '/goals': 'goals',
  '/activity': 'activity',
};

export function moduleForPath(pathname) {
  const match = Object.keys(PATH_MODULE).find((p) => pathname === p || pathname.startsWith(`${p}/`));
  return match ? PATH_MODULE[match] : null;
}

// Preset module choices offered at signup.
export const MODULE_PRESETS = [
  { key: 'all', label: 'Everything', modules: MODULES.map((m) => m.key) },
  { key: 'finance', label: 'Finance only', modules: ['budgets', 'analytics', 'vendors', 'goals', 'activity'] },
  { key: 'people', label: 'People & HR', modules: ['employees', 'payroll', 'leave', 'calendar', 'activity'] },
];

// Dashboard cards per dashboard role. `module`: the card is hidden
// automatically when that module is off.
export const DASHBOARD_CARDS = {
  executive: {
    label: 'Admin (Executive)',
    cards: [
      { id: 'organization_overview', label: 'Organization overview' },
      { id: 'financial_overview', label: 'Financial overview' },
      { id: 'leave_summary', label: 'Leave summary', module: 'leave' },
      { id: 'vendor_summary', label: 'Vendor summary', module: 'vendors' },
      { id: 'recent_activity', label: 'Recent activity', module: 'activity' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
  finance: {
    label: 'Finance',
    cards: [
      { id: 'kpis', label: 'Key numbers' },
      { id: 'expense_approvals', label: 'Pending expense approvals' },
      { id: 'vendor_payments', label: 'Vendor payments', module: 'vendors' },
      { id: 'recent_transactions', label: 'Recent transactions' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
  hr: {
    label: 'HR',
    cards: [
      { id: 'kpis', label: 'Key numbers' },
      { id: 'leave_requests', label: 'Leave requests', module: 'leave' },
      { id: 'on_leave_today', label: 'Employees on leave today', module: 'leave' },
      { id: 'anniversaries', label: 'Work anniversaries', module: 'employees' },
      { id: 'birthdays', label: 'Birthdays', module: 'employees' },
      { id: 'recent_joinees', label: 'Recent joinees', module: 'employees' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
  operations: {
    label: 'Operations',
    cards: [
      { id: 'kpis', label: 'Key numbers' },
      { id: 'renewals', label: 'Subscription renewals', module: 'vendors' },
      { id: 'cost_optimization', label: 'Cost optimization', module: 'vendors' },
      { id: 'procurement', label: 'Procurement summary', module: 'vendors' },
      { id: 'vendor_activity', label: 'Recent vendor activity', module: 'vendors' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
  dept_lead: {
    label: 'Department Lead',
    cards: [
      { id: 'kpis', label: 'Key numbers' },
      { id: 'team_overview', label: 'Team overview' },
      { id: 'pending_leave', label: 'Pending leave requests', module: 'leave' },
      { id: 'pending_expenses', label: 'Pending expense requests' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
  employee: {
    label: 'Employee',
    cards: [
      { id: 'my_profile', label: 'My profile' },
      { id: 'leave_balance', label: 'Leave balance', module: 'leave' },
      { id: 'my_leave', label: 'My leave requests', module: 'leave' },
      { id: 'my_expenses', label: 'My expense requests' },
      { id: 'my_payslips', label: 'My payslips', module: 'payroll' },
      { id: 'announcements', label: 'Company announcements' },
      { id: 'holidays', label: 'Upcoming holidays', module: 'calendar' },
      { id: 'quick_actions', label: 'Quick actions' },
    ],
  },
};
