import { apiGet, apiPatch } from "../lib/apiClient";

/**
 * List every workspace (with parent company + role) the current user
 * belongs to: one per company. Backs the company switcher.
 */
export async function listWorkspaces() {
  return apiGet("/workspaces");
}

export async function getWorkspace(id) {
  return apiGet(`/workspaces/${id}`);
}

export async function updateWorkspace(id, payload) {
  return apiPatch(`/workspaces/${id}`, payload);
}