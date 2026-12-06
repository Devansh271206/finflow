import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useWorkspaceContext } from '../../context/WorkspaceContext';
import usePlatformAdmin from '../../hooks/usePlatformAdmin';
import { completeOnboarding } from '../../services/onboardingService';
import { getMyJoinStatus, requestToJoin } from '../../services/joinService';
import {
  clearPendingOnboarding, loadPendingOnboarding, toOnboardingRequest,
} from '../../lib/pendingOnboarding';
import { clearPendingJoin, loadPendingInvite, loadPendingJoin } from '../../lib/pendingJoin';
import CompleteDetails from '../../pages/CompleteDetails';

// "Does this member still have to fill in their details?" per user+company,
// kept for the visit: the gate re-mounts on every page change.
const detailsCache = new Map();

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };

function Busy({ text }) {
  return (
    <div className="min-h-screen bg-[#050816] flex flex-col items-center justify-center gap-3 text-slate-300">
      <Loader2 className="animate-spin text-[#10b981]" size={28} />
      <p className="text-sm">{text}</p>
    </div>
  );
}

/**
 * CompanyGate (docs/new-joinee-flow.md)
 * ------------------------------------------------------------------
 * A signed-in person with NO company:
 *   1. pending invite link            -> /invite (accept it)
 *   2. saved company signup           -> create it now (head admin)
 *   3. saved company code             -> send the join request -> /join (waiting)
 *   4. super admin                    -> /platform
 *   5. otherwise                      -> /welcome (create or join)
 * A member whose details are theirs to fill in and still missing gets
 * the "Complete your details" page before anything else.
 */
export default function CompanyGate({ children }) {
  const { workspaces, loading, refreshWorkspaces, selectWorkspace, activeWorkspaceId } =
    useWorkspaceContext() || {};
  const navigate = useNavigate();
  const { user } = useApp();
  const { isPlatformAdmin, checking: checkingPlatform } = usePlatformAdmin();
  const hasCompany = (workspaces || []).length > 0;
  const noCompany = !loading && !hasCompany;

  const invite = noCompany ? loadPendingInvite() : null;
  const pendingCompany = noCompany && !invite ? loadPendingOnboarding() : null;
  const pendingJoin = noCompany && !invite && !pendingCompany ? loadPendingJoin() : null;

  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  // 2. Company signup saved before email confirmation.
  useEffect(() => {
    if (!pendingCompany || started.current) return;
    started.current = true;
    setWorking(true);
    (async () => {
      const { data, error } = await completeOnboarding(toOnboardingRequest(pendingCompany));
      if (error) {
        toast.error(error.message || 'Could not finish creating your company.', { style: TOAST_STYLE });
        setFailed(true);
        setWorking(false);
        return;
      }
      clearPendingOnboarding();
      if (data?.workspace?.id) selectWorkspace?.(data.workspace.id);
      await refreshWorkspaces?.();
      toast.success(`${pendingCompany.company?.organization_name || 'Your company'} is ready. You're its head admin.`, {
        style: TOAST_STYLE,
      });
      setWorking(false);
    })();
  }, [pendingCompany, refreshWorkspaces, selectWorkspace]);

  // 3. Company code saved before email confirmation.
  useEffect(() => {
    if (!pendingJoin || started.current) return;
    started.current = true;
    setWorking(true);
    (async () => {
      const { error } = await requestToJoin({ code: pendingJoin.code, fullName: pendingJoin.fullName });
      clearPendingJoin();
      if (error) toast.error(error.message || 'Could not send your join request.', { style: TOAST_STYLE });
      setWorking(false);
      navigate('/join', { replace: true });
    })();
  }, [pendingJoin, navigate]);

  // Details step for new members.
  const detailsKey = `${user?.id}:${activeWorkspaceId}`;
  const [, rerender] = useState(0);
  useEffect(() => {
    if (!hasCompany || !activeWorkspaceId || detailsCache.has(detailsKey)) return undefined;
    let active = true;
    getMyJoinStatus().then(({ data, error }) => {
      if (!active) return;
      detailsCache.set(detailsKey, !error && Boolean(data?.needs_details));
      rerender((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [hasCompany, activeWorkspaceId, detailsKey]);

  if (loading) return null;

  if (hasCompany) {
    const needsDetails = detailsCache.get(detailsKey);
    if (needsDetails === undefined) return null; // still checking
    if (needsDetails) {
      return (
        <CompleteDetails
          onDone={() => {
            detailsCache.set(detailsKey, false);
            rerender((n) => n + 1);
          }}
        />
      );
    }
    return children;
  }

  if (invite) return <Navigate to={`/invite?token=${encodeURIComponent(invite.token)}`} replace />;
  if ((pendingCompany && !failed) || working) {
    return <Busy text={`Setting up ${pendingCompany?.company?.organization_name || 'your company'}…`} />;
  }
  if (pendingJoin) return <Busy text="Sending your request to join…" />;

  if (checkingPlatform) return null;
  if (isPlatformAdmin) return <Navigate to="/platform" replace />;

  // Failed company creation keeps its answers, so the signup opens pre-filled.
  return <Navigate to={failed ? '/onboarding' : '/welcome'} replace />;
}
