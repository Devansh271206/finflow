import { apiDelete, apiGet, apiPost } from '../lib/apiClient';

/**
 * Joining an existing company (docs/new-joinee-flow.md). Same
 * { data, error } shape as every other service.
 */

const safe = async (fn) => {
  try {
    return await fn();
  } catch (error) {
    return { data: null, error };
  }
};

// Joinee
export const lookupCompanyCode = (code) => safe(() => apiGet('/join/lookup', { code }));
export const requestToJoin = ({ code, fullName, message }) =>
  safe(() => apiPost('/join/requests', { code, full_name: fullName || undefined, message: message || undefined }));
export const listMyJoinRequests = () => safe(() => apiGet('/join/requests/mine'));
export const cancelMyJoinRequest = (id) => safe(() => apiDelete(`/join/requests/mine/${id}`));
export const getMyJoinStatus = () => safe(() => apiGet('/join/me'));
export const saveMyDetails = (details) => safe(() => apiPost('/join/me/details', details));

// HR (team.invite)
export const listJoinRequests = (status = 'pending') => safe(() => apiGet('/join/requests', { status }));
export const approveJoinRequest = (id, { roleId, departmentId, detailsBy }) =>
  safe(() =>
    apiPost(`/join/requests/${id}/approve`, {
      role_id: roleId,
      department_id: departmentId || null,
      details_by: detailsBy,
    })
  );
export const rejectJoinRequest = (id) => safe(() => apiPost(`/join/requests/${id}/reject`, {}));
export const listDetailsPending = () => safe(() => apiGet('/join/details-pending'));
export const saveMemberDetails = (membershipId, details) =>
  safe(() => apiPost(`/join/members/${membershipId}/details`, details));
