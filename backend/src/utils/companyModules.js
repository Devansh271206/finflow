/**
 * Company modules
 * ------------------------------------------------------------------
 * The optional parts of FinFlow a company's head admin can switch on or
 * off (companies.enabled_modules, migration 027). Core areas such as
 * transactions, team, departments, reports and settings are always on
 * and are not listed here.
 *
 * companies.enabled_modules = NULL means every module is on, so
 * companies created before modules existed keep working unchanged.
 *
 * The frontend has a matching list in src/config/companyModules.js.
 */

const MODULES = Object.freeze([
  { key: "budgets", label: "Budgets", description: "Spending limits and budget tracking" },
  { key: "analytics", label: "Analytics", description: "Spending trends and cash-flow charts" },
  { key: "vendors", label: "Vendors", description: "Vendors, subscriptions and renewals" },
  { key: "employees", label: "Employees", description: "Employee directory and records" },
  {
    key: "payroll",
    label: "Payroll",
    description: "Payroll records and payslips",
    requires: ["employees"],
  },
  { key: "leave", label: "Leave", description: "Leave requests, approvals and balances" },
  { key: "calendar", label: "Calendar", description: "Holidays and the company calendar" },
  { key: "goals", label: "Goals", description: "Savings and financial goals" },
  { key: "activity", label: "Activity", description: "Organization activity feed" },
]);

const MODULE_KEYS = MODULES.map((m) => m.key);

function isModuleEnabled(company, key) {
  const enabled = company?.enabled_modules;
  if (!Array.isArray(enabled)) return true; // NULL = everything on
  return enabled.includes(key);
}

/**
 * Validates and normalises a list of module keys: drops unknown keys and
 * duplicates, and turns off modules whose requirement is off (Payroll
 * needs Employees).
 */
function normaliseModules(keys) {
  if (!Array.isArray(keys)) return null;
  const chosen = new Set(keys.filter((k) => MODULE_KEYS.includes(k)));
  for (const mod of MODULES) {
    if (chosen.has(mod.key) && (mod.requires || []).some((r) => !chosen.has(r))) {
      chosen.delete(mod.key);
    }
  }
  return MODULE_KEYS.filter((k) => chosen.has(k));
}

module.exports = { MODULES, MODULE_KEYS, isModuleEnabled, normaliseModules };
