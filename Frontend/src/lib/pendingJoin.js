/**
 * Joining steps kept across "create account" -> "confirm email" -> "log in".
 * localStorage, because the confirmation link usually opens a new tab
 * (sessionStorage would be empty there). Expires after 7 days.
 */

const INVITE_KEY = 'finflow_pending_invite';
const CODE_KEY = 'finflow_pending_join';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function read(key) {
  try {
    const raw = localStorage.getItem(key) || sessionStorage.getItem(key); // older builds used sessionStorage
    const parsed = JSON.parse(raw || 'null');
    if (!parsed) return null;
    if (parsed.savedAt && Date.now() - parsed.savedAt > MAX_AGE_MS) {
      clear(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...value, savedAt: Date.now() }));
  } catch {
    // storage unavailable: the person repeats the step after logging in
  }
}

function clear(key) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Invite link waiting to be accepted: { token, email }. */
export const savePendingInvite = (token, email) => write(INVITE_KEY, { token, email: email || '' });
export const loadPendingInvite = () => read(INVITE_KEY);
export const clearPendingInvite = () => clear(INVITE_KEY);

/** Company code waiting to be sent as a join request: { code, fullName }. */
export const savePendingJoin = (code, fullName) => write(CODE_KEY, { code, fullName: fullName || '' });
export const loadPendingJoin = () => read(CODE_KEY);
export const clearPendingJoin = () => clear(CODE_KEY);
