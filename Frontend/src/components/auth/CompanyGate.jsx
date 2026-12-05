import React, { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { useWorkspaceContext } from '../../context/WorkspaceContext';
import usePlatformAdmin from '../../hooks/usePlatformAdmin';
import { completeOnboarding } from '../../services/onboardingService';
import {
  clearPendingOnboarding, loadPendingOnboarding, toOnboardingRequest,
} from '../../lib/pendingOnboarding';

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };

function pendingInviteToken() {
  try {
    return JSON.parse(sessionStorage.getItem('finflow_pending_invite') || 'null')?.token || null;
  } catch {
    return null;
  }
}

/**
 * CompanyGate
 * ------------------------------------------------------------------
 * For a signed-in user who belongs to no company yet:
 *   - a pending invitation wins: go accept it;
 *   - signup answers saved before email confirmation: create that
 *     company now (the user becomes its head admin) and carry on;
 *   - a super admin (no company of their own): go to /platform;
 *   - otherwise: go to company setup (/onboarding).
 * Users with a company pass straight through.
 */
export default function CompanyGate({ children }) {
  const { workspaces, loading, refreshWorkspaces, selectWorkspace } = useWorkspaceContext() || {};
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const { isPlatformAdmin, checking: checkingPlatform } = usePlatformAdmin();
  const hasCompany = (workspaces || []).length > 0;
  const pending = !loading && !hasCompany ? loadPendingOnboarding() : null;

  useEffect(() => {
    if (!pending || started.current || pendingInviteToken()) return;
    started.current = true;
    setCreating(true);
    (async () => {
      const { data, error } = await completeOnboarding(toOnboardingRequest(pending));
      if (error) {
        toast.error(error.message || 'Could not finish creating your company.', { style: TOAST_STYLE });
        setFailed(true);
        setCreating(false);
        return;
      }
      clearPendingOnboarding();
      if (data?.workspace?.id) selectWorkspace?.(data.workspace.id);
      await refreshWorkspaces?.();
      toast.success(`${pending.company?.organization_name || 'Your company'} is ready. You're its head admin.`, {
        style: TOAST_STYLE,
      });
      setCreating(false);
    })();
  }, [pending, refreshWorkspaces, selectWorkspace]);

  if (loading) return null;
  if (hasCompany) return children;

  const invite = pendingInviteToken();
  if (invite) return <Navigate to={`/invite?token=${encodeURIComponent(invite)}`} replace />;

  if ((pending && !failed) || creating) {
    return (
      <div className="min-h-screen bg-[#050816] flex flex-col items-center justify-center gap-3 text-slate-300">
        <Loader2 className="animate-spin text-[#10b981]" size={28} />
        <p className="text-sm">Setting up {pending?.company?.organization_name || 'your company'}…</p>
      </div>
    );
  }

  if (checkingPlatform) return null;
  if (isPlatformAdmin) return <Navigate to="/platform" replace />;

  // Failed auto-creation keeps the saved answers, so the wizard opens pre-filled.
  return <Navigate to="/onboarding" replace />;
}
