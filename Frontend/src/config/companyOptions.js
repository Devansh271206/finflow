// Choices shared by the signup wizard and Company settings.

export const INDUSTRIES = [
  'Software / SaaS', 'IT Services', 'Fintech', 'Healthtech', 'Edtech',
  'E-commerce', 'Manufacturing', 'Retail', 'Consulting', 'Other',
];

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '500+'];

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'];

export const TIME_ZONES = [
  'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London',
  'America/New_York', 'America/Los_Angeles', 'UTC',
];

export const FINANCIAL_YEARS = ['April - March', 'January - December', 'July - June'];

export const WEEK_DAYS = [
  { key: 'mon', label: 'Mon' }, { key: 'tue', label: 'Tue' }, { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' }, { key: 'fri', label: 'Fri' }, { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

export const DEFAULT_SETTINGS = {
  working_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  office_hours: { start: '09:30', end: '18:30' },
  leave_annual_days: 18,
  expense_approval_threshold: 5000,
  financial_year: 'April - March',
  joiner_details: 'joiner', // who fills in a new joinee's details: 'joiner' | 'hr'
};

/** Region defaults from the browser, so most people never touch them. */
export function detectRegion() {
  let timeZone = 'Asia/Kolkata';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone;
  } catch {
    // keep the default
  }
  const byZone = {
    'Asia/Kolkata': { country: 'India', currency: 'INR' },
    'Asia/Calcutta': { country: 'India', currency: 'INR' },
    'Asia/Dubai': { country: 'United Arab Emirates', currency: 'AED' },
    'Asia/Singapore': { country: 'Singapore', currency: 'SGD' },
    'Europe/London': { country: 'United Kingdom', currency: 'GBP' },
  };
  const region = byZone[timeZone] || (timeZone.startsWith('America/') ? { country: 'United States', currency: 'USD' } : { country: '', currency: 'INR' });
  const listed = TIME_ZONES.includes(timeZone) ? timeZone : timeZone === 'Asia/Calcutta' ? 'Asia/Kolkata' : 'UTC';
  return { time_zone: listed, ...region };
}
