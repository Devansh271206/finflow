import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { useApp } from '../../context/AppContext';
import { useWorkspaceContext } from '../../context/WorkspaceContext';
import { completeOnboarding } from '../../services/onboardingService';
import { MODULES } from '../../config/companyModules';
import { FINANCIAL_YEARS, detectRegion } from '../../config/companyOptions';
import {
  clearPendingOnboarding, loadPendingOnboarding, savePendingOnboarding, toOnboardingRequest,
} from '../../lib/pendingOnboarding';
import OrganizationInfoStep from './steps/OrganizationInfoStep';
import ModulesStep from './steps/ModulesStep';
import AdminAccountStep from './steps/AdminAccountStep';
import WorkspaceInitStep from './steps/WorkspaceInitStep';

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };

const INITIAL_ACCOUNT = { full_name: '', email: '', password: '', confirm_password: '' };

function initialCompany() {
  const region = detectRegion();
  return {
    organization_name: '',
    industry: '',
    company_size: '',
    country: region.country,
    currency: region.currency,
    time_zone: region.time_zone,
    financial_year: FINANCIAL_YEARS[0],
  };
}

/**
 * Company signup
 * ------------------------------------------------------------------
 * Company -> Modules -> Your account -> Done. Everything about the
 * company is collected before the account is created, so one click on
 * "Create company" does both. Signed-in users (e.g. after confirming
 * their email, or adding another company) skip the account step.
 *
 * The person who signs up becomes the company's head admin: the only
 * account that can change company settings (Company page).
 *
 * If Supabase requires email confirmation, signup returns no session;
 * the answers are kept (lib/pendingOnboarding.js) and the company is
 * created automatically on first login (components/auth/CompanyGate).
 * Work policy (working days, hours, leave, expenses) starts with
 * defaults and is edited later in Company settings.
 */
export default function OnboardingWizard() {
  const { register, user } = useApp();
  const signedIn = Boolean(user?.isAuthenticated);
  const { refreshWorkspaces, selectWorkspace } = useWorkspaceContext() || {};
  const navigate = useNavigate();

  const steps = useMemo(
    () => [
      { key: 'company', label: 'Company' },
      { key: 'modules', label: 'Modules' },
      ...(signedIn ? [] : [{ key: 'account', label: 'Your account' }]),
      { key: 'done', label: 'Done' },
    ],
    [signedIn]
  );

  const pending = useMemo(() => loadPendingOnboarding(), []);
  const [stepIndex, setStepIndex] = useState(0);
  const [company, setCompany] = useState(() => pending?.company || initialCompany());
  const [modules, setModules] = useState(() => pending?.modules || MODULES.map((m) => m.key));
  const [account, setAccount] = useState(INITIAL_ACCOUNT);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [initStatus, setInitStatus] = useState(null); // null | 'running' | 'success' | 'error'
  const [initSummary, setInitSummary] = useState(null);
  const [initError, setInitError] = useState('');
  const [awaitingEmail, setAwaitingEmail] = useState(false);

  const stepKey = steps[stepIndex]?.key;
  const dirty = Boolean(company.organization_name || account.email) && initStatus !== 'success' && !awaitingEmail;

  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const updateCompany = (field, val) => {
    setCompany((prev) => ({ ...prev, [field]: val }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };
  const updateAccount = (field, val) => {
    setAccount((prev) => ({ ...prev, [field]: val }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const validate = () => {
    const next = {};
    if (stepKey === 'company' && !company.organization_name.trim()) {
      next.organization_name = 'Company name is required';
    }
    if (stepKey === 'account') {
      if (!account.full_name.trim()) next.full_name = 'Your name is required';
      if (!account.email.trim()) next.email = 'Work email is required';
      if (account.password.length < 8) next.password = 'Use at least 8 characters';
      if (account.password !== account.confirm_password) next.confirm_password = 'Passwords do not match';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const createCompany = async () => {
    setStepIndex(steps.findIndex((s) => s.key === 'done'));
    setInitStatus('running');
    const { data, error } = await completeOnboarding(toOnboardingRequest({ company, modules }));
    if (error) {
      setInitStatus('error');
      setInitError(error.message || 'Unable to finish setting up your company.');
      return;
    }
    clearPendingOnboarding();
    setInitSummary(data);
    setInitStatus('success');
    // Switch to the new company right away.
    if (data?.workspace?.id) selectWorkspace?.(data.workspace.id);
    await refreshWorkspaces?.();
  };

  const handleNext = async () => {
    if (!validate()) return;

    const nextKey = steps[stepIndex + 1]?.key;
    if (nextKey !== 'done') {
      setStepIndex((i) => i + 1);
      return;
    }

    if (signedIn) {
      createCompany();
      return;
    }

    // Create the account, then the company. Keep the company answers in
    // case email confirmation is required (no session yet).
    savePendingOnboarding({ company, modules });
    setSubmitting(true);
    try {
      const result = await register(account.full_name, account.email, account.password);
      setSubmitting(false);
      if (!result?.session) {
        setAwaitingEmail(true);
        return;
      }
      createCompany();
    } catch (err) {
      setSubmitting(false);
      setErrors({ email: err.message || 'Unable to create your account.' });
      toast.error(err.message || 'Unable to create your account.', { style: TOAST_STYLE });
    }
  };

  const goBack = () => {
    if (stepIndex === 0) {
      if (dirty && !window.confirm('Leave company setup? Your answers will be lost.')) return;
      navigate(signedIn ? '/dashboard' : '/login');
      return;
    }
    setStepIndex((i) => i - 1);
  };

  const companyCode = initSummary?.company?.company_code;

  return (
    <div className="min-h-screen bg-[#050816] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-96 h-96 rounded-full bg-emerald-500/10 blur-[100px]" />
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-96 h-96 rounded-full bg-indigo-500/10 blur-[100px]" />

      <motion.div
        className="w-full max-w-lg relative"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="w-9 h-9 rounded-xl bg-[#10b981]/15 flex items-center justify-center text-[#10b981]">
            <TrendingUp size={18} />
          </div>
          <span className="text-lg font-black text-white tracking-tight">FinFlow</span>
        </div>
        <p className="text-center text-sm text-slate-400 mb-6">Set up your company in under a minute.</p>

        <Card glass className="p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            {steps.map((s, i) => (
              <React.Fragment key={s.key}>
                <div className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
                      i < stepIndex
                        ? 'bg-[#10b981] border-[#10b981] text-white'
                        : i === stepIndex
                        ? 'border-[#10b981] text-[#10b981]'
                        : 'border-white/10 text-slate-500'
                    }`}
                  >
                    {i < stepIndex ? <Check size={14} /> : i + 1}
                  </div>
                  <span className={`text-[10px] font-semibold ${i <= stepIndex ? 'text-slate-300' : 'text-slate-600'}`}>
                    {s.label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-1 rounded ${i < stepIndex ? 'bg-[#10b981]' : 'bg-white/10'}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          {awaitingEmail ? (
            <div className="text-center py-6 space-y-2">
              <h3 className="text-base font-bold text-white">Confirm your email</h3>
              <p className="text-sm text-slate-400 max-w-sm mx-auto">
                We sent a link to <span className="text-white">{account.email}</span>. Open it, then log in:{' '}
                {company.organization_name} will be created automatically, with you as its head admin.
              </p>
            </div>
          ) : (
            <>
              {stepKey === 'company' && <OrganizationInfoStep value={company} onChange={updateCompany} errors={errors} />}
              {stepKey === 'modules' && <ModulesStep value={modules} onChange={setModules} />}
              {stepKey === 'account' && (
                <>
                  <p className="text-sm text-slate-400 mb-4">
                    You'll be the <span className="text-white font-semibold">head admin</span> of{' '}
                    {company.organization_name}: the only one who can change company settings.
                  </p>
                  <AdminAccountStep value={account} onChange={updateAccount} errors={errors} />
                </>
              )}
              {stepKey === 'done' && (
                <>
                  <WorkspaceInitStep status={initStatus} summary={initSummary} errorMessage={initError} />
                  {initStatus === 'success' && (
                    <div className="mt-5 rounded-xl border border-[#10b981]/20 bg-[#10b981]/5 p-4 text-center">
                      {companyCode && (
                        <>
                          <p className="text-xs text-slate-400">Your company code</p>
                          <p className="text-xl font-mono font-bold tracking-wider text-white my-1">{companyCode}</p>
                        </>
                      )}
                      <p className="text-xs text-slate-400">
                        You're the head admin. Change the name, code, modules and dashboards any time under{' '}
                        <span className="text-white">Company</span> in the sidebar.
                      </p>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          <div className="flex items-center justify-between mt-7">
            {awaitingEmail ? (
              <Button variant="primary" size="sm" className="w-full" onClick={() => navigate('/login')}>
                Go to login
              </Button>
            ) : stepKey !== 'done' ? (
              <>
                <Button variant="secondary" size="sm" onClick={goBack} disabled={submitting}>
                  Back
                </Button>
                <Button variant="primary" size="sm" onClick={handleNext} loading={submitting}>
                  {steps[stepIndex + 1]?.key === 'done' ? 'Create company' : 'Continue'}
                </Button>
              </>
            ) : initStatus === 'error' ? (
              <Button variant="primary" size="sm" className="w-full" onClick={createCompany}>
                Try again
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                onClick={() => navigate('/dashboard')}
                disabled={initStatus !== 'success'}
                loading={initStatus === 'running'}
              >
                Go to dashboard
              </Button>
            )}
          </div>
        </Card>

        {!signedIn && (
          <p className="text-center text-xs text-slate-500 mt-4">
            Joining a company that already uses FinFlow?{' '}
            <Link to="/join" className="text-[#10b981] hover:underline">Join with its company code</Link>.
          </p>
        )}
      </motion.div>
    </div>
  );
}
