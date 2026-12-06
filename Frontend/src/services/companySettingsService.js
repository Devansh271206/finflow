import { apiGet, apiPatch } from '../lib/apiClient';

/** The active workspace's company settings (any member can read). */
export async function getCompanySettings() {
  return apiGet('/company');
}

/** Head admin only. Send just the fields that changed. */
export async function updateCompanySettings(patch) {
  return apiPatch('/company', patch);
}
