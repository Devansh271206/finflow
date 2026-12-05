import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, CheckCircle2, Clock, TrendingUp, XCircle } from 'lucide-react';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { useWorkspaceContext } from '../context/WorkspaceContext';
import { getInvitation } from '../services/invitationService';
import {
  cancelMyJoinRequest, listMyJoinRequests, lookupCompanyCode, requestToJoin,
} from '../services/joinService';
import { clearPendingJoin, savePendingInvite, savePendingJoin } from '../lib/pendingJoin';

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };
const EMPTY_ACCOUNT = { full_name: '', email: '', password: '', confirm_password: '' };

function validateAccount(account, { emailLocked } = {}) {
  const errors = {};
  if (!account.full_name.trim()) errors.full_name = 'Your name is required';
  if (!emailLocked && !account.email.trim()) errors.email = 'Your work email is required';
  if (account.password.length < 8) errors.password = 'Use at least 8 characters';
  if (account.password !== account.confirm_password) errors.confirm_password = 'Passwords do not match';
  return errors;
}

function AccountFields({ value, onChange, errors, emailLocked }) {
  const set = (field) => (e) => onChange(field, e.target.value);
  return (
    <div className="space-y-3">
      <Input label="Full name" value={value.full_name} onChange={set('full_name')} error={errors.full_name} autoFocus />
      <Input
        label="Work email"
        type="email"
        value={value.email}
        onChange={set('email')}
        error={errors.email}
        disabled={emailLocked}
      />
      <Input label="Password" type="password" value={value.password} onChange={set('password')} error={errors.password} />
      <Input
        label="Confirm password"
        type="password"
        value={value.confirm_password}
        onChange={set('confirm_password')}
        error={errors.confirm_password}
      />
    </div>
  );
}

/**
 * Join your company (docs/new-joinee-flow.md)
 * ------------------------------------------------------------------
 * /join                 company code -> your account -> wait for HR
 * /join?code=ACME-1234  same, code pre-filled
 * /join?invite=TOKEN    create an account for an invited email, then
 *                       the invite is accepted (InviteJoin) straight away
 * If email confirmation is on, the code or invite is remembered
 * (lib/pendingJoin.js) and finished on first login by CompanyGate.
 */
export default function JoinCompany() {
  const [params] = useSearchParams();
  const inviteToken = params.get('invite');
  const navigate = useNavigate();
  const { user, register } = useApp();
  const signedIn = Boolean(user?.isAuthenticated);
  const { refreshWorkspaces } = useWorkspaceContext() || {};

  const [step, setStep] = useState('code'); // code | account | waiting | confirm-email
  const [code, setCode] = useState((params.get('code') || '').toUpperCase());
  const [company, setCompany] = useState(null);
  const [invite, setInvite] = useState(null);
  const [account, setAccount] = useState({ ...EMPTY_ACCOUNT, email: params.get('email') || '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState([]);

  const updateAccount = (field, val) => {
    setAccount((prev) => ({ ...prev, [field]: val }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const loadRequests = useCallback(async () => {
    const { data } = await listMyJoinRequests();
    const list = Array.isArray(data) ? data : [];
    setRequests(list);
    return list;
  }, []);

  // Invite link: show who invited them; signed-in people go straight to accepting.
  useEffect(() => {
    if (!inviteToken) return;
    if (signedIn) {
      navigate(`/invite?token=${encodeURIComponent(inviteToken)}`, { replace: true });
      return;
    }
    getInvitation(inviteToken).then(({ data, error }) => {
      if (error || !data) {
        setErrors({ invite: error?.message || 'This invitation link is not valid any more.' });
        return;
      }
      setInvite(data);
      setAccount((prev) => ({ ...prev, email: data.email }));
    });
  }, [inviteToken, signedIn, navigate]);

  // Signed in with a request already waiting: show it.
  useEffect(() => {
    if (inviteToken || !signedIn) return;
    loadRequests().then((list) => {
      if (list.some((r) => r.status === 'pending')) setStep('waiting');
    });
  }, [inviteToken, signedIn, loadRequests]);

  const sendRequest = async (name) => {
    const { data, error } = await requestToJoin({ code, fullName: name });
    if (error) {
      toast.error(error.message || 'Could not send your request.', { style: TOAST_STYLE });
      return false;
    }
    clearPendingJoin();
    toast.success(`Request sent to ${data?.company?.name || 'the company'}.`, { style: TOAST_STYLE });
    await loadRequests();
    setStep('waiting');
    return true;
  };

  const checkCode = async (e) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length < 3) {
      setErrors({ code: 'Enter the company code your HR or admin gave you' });
      return;
    }
    setBusy(true);
    const { data, error } = await lookupCompanyCode(clean);
    setBusy(false);
    if (error || !data) {
      setErrors({ code: error?.message || 'No company has that code.' });
      return;
    }
    setCode(clean);
    setCompany(data);
    setErrors({});
    if (signedIn) {
      setBusy(true);
      await sendRequest(user?.name || '');
      setBusy(false);
    } else {
      setStep('account');
    }
  };

  const createAccount = async (e) => {
    e.preventDefault();
    const found = validateAccount(account, { emailLocked: Boolean(invite) });
    setErrors(found);
    if (Object.keys(found).length) return;

    // Remember what to finish after login, in case email confirmation is on.
    if (invite) savePendingInvite(inviteToken, invite.email);
    else savePendingJoin(code, account.full_name.trim());

    setBusy(true);
    try {
      const result = await register(account.full_name.trim(), account.email.trim(), account.password);
      if (!result?.session) {
        setStep('confirm-email');
        return;
      }
      if (invite) {
        navigate(`/invite?token=${encodeURIComponent(inviteToken)}`, { replace: true });
        return;
      }
      await sendRequest(account.full_name.trim());
    } catch (err) {
      setErrors({ email: err.message || 'Could not create your account.' });
    } finally {
      setBusy(false);
    }
  };

  const checkAgain = async () => {
    setBusy(true);
    const list = await loadRequests();
    const workspaces = await refreshWorkspaces?.();
    setBusy(false);
    if (list.some((r) => r.status === 'approved') || (Array.isArray(workspaces) && workspaces.length)) {
      navigate('/dashboard', { replace: true });
      return;
    }
    toast('Still waiting for approval.', { style: TOAST_STYLE });
  };

  const cancel = async (id) => {
    const { error } = await cancelMyJoinRequest(id);
    if (error) {
      toast.error(error.message || 'Could not cancel.', { style: TOAST_STYLE });
      return;
    }
    await loadRequests();
    setStep('code');
  };

  const pending = requests.filter((r) => r.status === 'pending');
  const latestRejected = requests.find((r) => r.status === 'rejected');

  return (
    <div className="min-h-screen bg-[#050816] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-9 h-9 rounded-xl bg-[#10b981]/15 flex items-center justify-center text-[#10b981]">
            <TrendingUp size={18} />
          </div>
          <span className="text-lg font-black text-white tracking-tight">FinFlow</span>
        </div>
        <p className="text-center text-sm text-slate-400 mb-6">
          {invite ? `You're invited to ${invite.workspace?.companyName || invite.workspace?.name || 'a company'}` : 'Join your company'}
        </p>

        <Card glass className="p-6 sm:p-8">
          {errors.invite && (
            <div className="text-center space-y-3">
              <XCircle className="mx-auto text-red-400" size={28} />
              <p className="text-sm text-slate-300">{errors.invite}</p>
              <Link to="/login" className="text-sm text-[#10b981] hover:underline">Go to login</Link>
            </div>
          )}

          {!errors.invite && step === 'confirm-email' && (
            <div className="text-center space-y-2 py-2">
              <h3 className="text-base font-bold text-white">Confirm your email</h3>
              <p className="text-sm text-slate-400">
                We sent a link to <span className="text-white">{account.email}</span>. Open it, then log in:
                {invite
                  ? ' you will join the company straight away.'
                  : ` your request to join ${company?.name || 'the company'} is sent automatically.`}
              </p>
              <Button variant="primary" size="sm" className="w-full mt-4" onClick={() => navigate('/login')}>
                Go to login
              </Button>
            </div>
          )}

          {!errors.invite && step === 'waiting' && (
            <div className="space-y-4">
              {pending.map((r) => (
                <div key={r.id} className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                  <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
                    <Clock size={16} /> Waiting for approval
                  </div>
                  <p className="text-sm text-slate-300 mt-1">
                    Your request to join <span className="text-white font-semibold">{r.company?.name}</span> was sent
                    on {new Date(r.created_at).toLocaleDateString('en-IN')}. HR or an admin will approve it and choose
                    your role.
                  </p>
                  <button type="button" onClick={() => cancel(r.id)} className="text-xs text-slate-500 hover:text-red-300 mt-2">
                    Cancel request
                  </button>
                </div>
              ))}
              {!pending.length && latestRejected && (
                <p className="text-sm text-red-300">
                  Your request to join {latestRejected.company?.name} was declined. Check with your HR or admin.
                </p>
              )}
              <Button variant="primary" size="sm" className="w-full" onClick={checkAgain} loading={busy}>
                Check again
              </Button>
            </div>
          )}

          {!errors.invite && step === 'code' && !invite && (
            <form onSubmit={checkCode} className="space-y-4">
              <p className="text-sm text-slate-400">
                Enter the <span className="text-white">company code</span> from your HR or admin. They approve your
                request and choose your role.
              </p>
              <Input
                label="Company code"
                placeholder="ACME-4F2A1"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setErrors({});
                }}
                error={errors.code}
                autoFocus
              />
              <Button type="submit" variant="primary" size="sm" className="w-full" loading={busy}>
                {signedIn ? 'Send request' : 'Continue'}
              </Button>
              {latestRejected && !pending.length && (
                <p className="text-xs text-red-300">Your last request to {latestRejected.company?.name} was declined.</p>
              )}
            </form>
          )}

          {!errors.invite && (step === 'account' || (invite && step === 'code')) && (
            <form onSubmit={createAccount} className="space-y-4">
              {company && (
                <div className="flex items-center gap-2 rounded-xl border border-[#10b981]/20 bg-[#10b981]/5 px-3 py-2">
                  <Building2 size={16} className="text-[#10b981]" />
                  <span className="text-sm text-white font-semibold">{company.name}</span>
                  <CheckCircle2 size={14} className="text-[#10b981] ml-auto" />
                </div>
              )}
              {invite && (
                <p className="text-sm text-slate-400">
                  Create your account to join as <span className="text-white">{invite.role?.name || 'a member'}</span>.
                </p>
              )}
              <AccountFields value={account} onChange={updateAccount} errors={errors} emailLocked={Boolean(invite)} />
              <div className="flex gap-2">
                {!invite && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setStep('code')} disabled={busy}>
                    Back
                  </Button>
                )}
                <Button type="submit" variant="primary" size="sm" className="flex-1" loading={busy}>
                  {invite ? 'Create account and join' : 'Create account and send request'}
                </Button>
              </div>
            </form>
          )}
        </Card>

        <p className="text-center text-xs text-slate-500 mt-4">
          {signedIn ? (
            <Link to="/welcome" className="text-[#10b981] hover:underline">Back</Link>
          ) : (
            <>
              Already have an account?{' '}
              <Link to="/login" className="text-[#10b981] hover:underline">Log in</Link>
              {' · '}Setting up a new company?{' '}
              <Link to="/onboarding" className="text-[#10b981] hover:underline">Create one</Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
