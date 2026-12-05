/**
 * Company signup answers kept between "create account" and the first
 * signed-in visit. When Supabase requires email confirmation, signup
 * returns no session, so the company can't be created yet; the answers
 * are stored here (localStorage, because the confirmation link usually
 * opens a new tab) and CompanyGate creates the company on first login.
 */

const KEY = 'finflow_pending_onboarding';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function savePendingOnboarding(payload) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...payload, savedAt: Date.now() }));
  } catch {
    // storage unavailable: the user re-enters the details after login
  }
}

export function loadPendingOnboarding() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!parsed || Date.now() - (parsed.savedAt || 0) > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingOnboarding() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** Request body for POST /api/onboarding/complete. */
export function toOnboardingRequest({ company, modules }) {
  return {
    organization_name: company.organization_name,
    industry: company.industry || null,
    company_size: company.company_size || null,
    country: company.country || null,
    currency: company.currency,
    time_zone: company.time_zone,
    financial_year: company.financial_year,
    enabled_modules: modules,
  };
}
