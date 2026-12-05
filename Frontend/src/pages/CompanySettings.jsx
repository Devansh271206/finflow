import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building, Briefcase, LayoutGrid, LayoutDashboard, Copy, Lock, Crown } from 'lucide-react';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { Select, SelectItem } from '../components/ui/Select';
import { useCompany } from '../context/companyHooks';
import { updateCompanySettings } from '../services/companySettingsService';
import { DASHBOARD_CARDS, MODULES } from '../config/companyModules';
import {
  COMPANY_SIZES, CURRENCIES, DEFAULT_SETTINGS, FINANCIAL_YEARS, INDUSTRIES, TIME_ZONES, WEEK_DAYS,
} from '../config/companyOptions';

const TOAST_STYLE = { background: '#111827', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' };

const TABS = [
  { key: 'profile', label: 'Profile', icon: Building },
  { key: 'policy', label: 'Work policy', icon: Briefcase },
  { key: 'modules', label: 'Modules', icon: LayoutGrid },
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-6 rounded-full transition-colors shrink-0 disabled:opacity-50 ${checked ? 'bg-[#10b981]' : 'bg-white/10'}`}
    >
      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${checked ? 'left-5' : 'left-1'}`} />
    </button>
  );
}

/**
 * Company settings
 * ------------------------------------------------------------------
 * Everything about the company the head admin can change: profile and
 * company code, work policy, which modules the company uses, and which
 * cards each role's dashboard shows. Other members see it read-only.
 * Saved through PATCH /api/company (head admin only, enforced there).
 */
export default function CompanySettings() {
  const { company, isHeadAdmin, refresh, loading } = useCompany();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'profile';
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState({});
  const [policy, setPolicy] = useState(DEFAULT_SETTINGS);
  const [modules, setModules] = useState([]);
  const [hiddenCards, setHiddenCards] = useState({});
  const [cardRole, setCardRole] = useState('executive');

  // Load the saved values into the forms whenever the company changes.
  useEffect(() => {
    if (!company) return;
    setProfile({
      name: company.name || '',
      company_code: company.company_code || '',
      industry: company.industry || '',
      company_size: company.settings?.company_size || '',
      country: company.country || '',
      currency: company.currency || 'INR',
      timezone: company.timezone || 'Asia/Kolkata',
      financial_year: company.settings?.financial_year || DEFAULT_SETTINGS.financial_year,
    });
    setPolicy({ ...DEFAULT_SETTINGS, ...(company.settings || {}) });
    setModules(company.enabled_modules || []);
    setHiddenCards(company.dashboard_hidden_cards || {});
  }, [company]);

  const readOnly = !isHeadAdmin;
  const needsMigration = company && company.setup_complete === false;

  const save = async (patch, message) => {
    setSaving(true);
    const { error } = await updateCompanySettings(patch);
    setSaving(false);
    if (error) {
      toast.error(error.message || 'Could not save company settings.', { style: TOAST_STYLE });
      return;
    }
    toast.success(message, { style: TOAST_STYLE });
    refresh();
  };

  const toggleModule = (key, on) => {
    setModules((prev) => {
      const next = new Set(prev);
      if (on) {
        next.add(key);
        (MODULES.find((m) => m.key === key)?.requires || []).forEach((r) => next.add(r));
      } else {
        next.delete(key);
        // Turning off a module also turns off what depends on it.
        MODULES.filter((m) => (m.requires || []).includes(key)).forEach((m) => next.delete(m.key));
      }
      return MODULES.map((m) => m.key).filter((k) => next.has(k));
    });
  };

  const roleCards = useMemo(() => DASHBOARD_CARDS[cardRole]?.cards || [], [cardRole]);
  const toggleCard = (cardId, visible) => {
    setHiddenCards((prev) => {
      const hidden = new Set(prev[cardRole] || []);
      if (visible) hidden.delete(cardId);
      else hidden.add(cardId);
      return { ...prev, [cardRole]: [...hidden] };
    });
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(company.company_code);
      toast.success('Company code copied.', { style: TOAST_STYLE });
    } catch {
      toast.error('Could not copy. Select the code and copy it instead.', { style: TOAST_STYLE });
    }
  };

  if (!company) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Company</h1>
        <Card>
          <p className="text-sm text-slate-400">{loading ? 'Loading company settings…' : 'Company settings could not be loaded.'}</p>
        </Card>
      </div>
    );
  }

  const setP = (field) => (e) => setProfile((p) => ({ ...p, [field]: e.target.value }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">{company.name}</h1>
          <p className="text-sm text-slate-500 mt-1">Company profile, policies, modules and dashboards.</p>
        </div>
        {company.company_code && (
          <button
            type="button"
            onClick={copyCode}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white hover:bg-white/10"
            title="Copy company code"
          >
            <span className="text-xs text-slate-400">Company code</span>
            <span className="font-mono font-bold tracking-wider">{company.company_code}</span>
            <Copy size={14} className="text-slate-400" />
          </button>
        )}
      </div>

      {needsMigration && (
        <Card className="border-amber-500/30">
          <p className="text-sm text-amber-300">
            Company settings can't be saved yet: run <code>backend/migrations/027_company_setup.sql</code> in Supabase.
          </p>
        </Card>
      )}

      <div className={`flex items-center gap-2 text-xs rounded-xl px-3 py-2 w-fit ${readOnly ? 'bg-white/5 text-slate-400' : 'bg-[#10b981]/10 text-[#10b981]'}`}>
        {readOnly ? <Lock size={14} /> : <Crown size={14} />}
        {readOnly
          ? 'View only. Only the head admin who registered the company can change these settings.'
          : 'You are the head admin: changes here apply to everyone in the company.'}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-white/5 pb-2">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setParams({ tab: key })}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${tab === key ? 'bg-[#10b981]/10 text-white border border-[#10b981]/20' : 'text-slate-400 hover:text-white'}`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <Card className="space-y-4 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Company name" value={profile.name || ''} onChange={setP('name')} disabled={readOnly} />
            <Input
              label="Company code"
              value={profile.company_code || ''}
              onChange={(e) => setProfile((p) => ({ ...p, company_code: e.target.value.toUpperCase() }))}
              disabled={readOnly}
              placeholder="ACME-4F2A1"
            />
          </div>
          <p className="text-xs text-slate-500 -mt-2">
            The company code is your company's unique ID: 3–20 letters, numbers and hyphens.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Industry">
              <Select value={profile.industry || undefined} onChange={setP('industry')} disabled={readOnly} placeholder="Select industry">
                {INDUSTRIES.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Company size">
              <Select value={profile.company_size || undefined} onChange={setP('company_size')} disabled={readOnly} placeholder="Select size">
                {COMPANY_SIZES.map((s) => <SelectItem key={s} value={s}>{s} employees</SelectItem>)}
              </Select>
            </Field>
            <Input label="Country" value={profile.country || ''} onChange={setP('country')} disabled={readOnly} />
            <Field label="Currency">
              <Select value={profile.currency} onChange={setP('currency')} disabled={readOnly}>
                {CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Time zone">
              <Select value={profile.timezone} onChange={setP('timezone')} disabled={readOnly}>
                {TIME_ZONES.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Financial year">
              <Select value={profile.financial_year} onChange={setP('financial_year')} disabled={readOnly}>
                {FINANCIAL_YEARS.map((fy) => <SelectItem key={fy} value={fy}>{fy}</SelectItem>)}
              </Select>
            </Field>
          </div>
          {!readOnly && (
            <div className="flex justify-end">
              <Button
                loading={saving}
                onClick={() =>
                  save(
                    {
                      name: profile.name,
                      company_code: profile.company_code,
                      industry: profile.industry || null,
                      country: profile.country || null,
                      currency: profile.currency,
                      timezone: profile.timezone,
                      settings: { company_size: profile.company_size, financial_year: profile.financial_year },
                    },
                    'Company profile saved.'
                  )
                }
              >
                Save profile
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'policy' && (
        <Card className="space-y-5 max-w-3xl">
          <Field label="Working days">
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((d) => {
                const on = policy.working_days?.includes(d.key);
                return (
                  <button
                    key={d.key}
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      setPolicy((p) => ({
                        ...p,
                        working_days: on ? p.working_days.filter((x) => x !== d.key) : [...p.working_days, d.key],
                      }))
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border disabled:opacity-60 ${on ? 'bg-[#10b981]/15 border-[#10b981]/40 text-white' : 'bg-white/5 border-white/10 text-slate-400'}`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Office opens"
              type="time"
              value={policy.office_hours?.start || ''}
              onChange={(e) => setPolicy((p) => ({ ...p, office_hours: { ...p.office_hours, start: e.target.value } }))}
              disabled={readOnly}
            />
            <Input
              label="Office closes"
              type="time"
              value={policy.office_hours?.end || ''}
              onChange={(e) => setPolicy((p) => ({ ...p, office_hours: { ...p.office_hours, end: e.target.value } }))}
              disabled={readOnly}
            />
            <Input
              label="Paid leave days per year"
              type="number"
              min="0"
              max="365"
              value={policy.leave_annual_days ?? ''}
              onChange={(e) => setPolicy((p) => ({ ...p, leave_annual_days: e.target.value }))}
              disabled={readOnly}
            />
            <Input
              label={`Expenses above this need approval (${company.currency || 'INR'})`}
              type="number"
              min="0"
              value={policy.expense_approval_threshold ?? ''}
              onChange={(e) => setPolicy((p) => ({ ...p, expense_approval_threshold: e.target.value }))}
              disabled={readOnly}
            />
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                New joinee details are filled in by
              </label>
              <Select
                value={policy.joiner_details || 'joiner'}
                onChange={(e) => setPolicy((p) => ({ ...p, joiner_details: e.target.value }))}
                disabled={readOnly}
              >
                <SelectItem value="joiner">The new joinee, before they reach the dashboard</SelectItem>
                <SelectItem value="hr">HR, from the Team page</SelectItem>
              </Select>
              <p className="text-xs text-slate-500">The default. HR can change it for each invite or join request.</p>
            </div>
          </div>
          {!readOnly && (
            <div className="flex justify-end">
              <Button
                loading={saving}
                onClick={() =>
                  save(
                    {
                      settings: {
                        working_days: policy.working_days,
                        office_hours: policy.office_hours,
                        leave_annual_days: Number(policy.leave_annual_days),
                        expense_approval_threshold: Number(policy.expense_approval_threshold),
                        joiner_details: policy.joiner_details || 'joiner',
                      },
                    },
                    'Work policy saved.'
                  )
                }
              >
                Save work policy
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'modules' && (
        <Card className="space-y-2 max-w-3xl">
          <p className="text-sm text-slate-400 mb-2">
            Switch off what your company doesn't use. It disappears from the sidebar and dashboards for everyone, and its
            data is kept: switching it back on brings everything back.
          </p>
          {MODULES.map((m) => {
            const on = modules.includes(m.key);
            return (
              <div key={m.key} className="flex items-center justify-between gap-4 py-3 border-b border-white/5 last:border-0">
                <div>
                  <p className="text-sm font-semibold text-white">{m.label}</p>
                  <p className="text-xs text-slate-500">
                    {m.description}
                    {m.requires ? ` · needs ${m.requires.map((r) => MODULES.find((x) => x.key === r)?.label).join(', ')}` : ''}
                  </p>
                </div>
                <Toggle checked={on} onChange={(v) => toggleModule(m.key, v)} disabled={readOnly} label={`${m.label} module`} />
              </div>
            );
          })}
          {!readOnly && (
            <div className="flex justify-end pt-2">
              <Button loading={saving} onClick={() => save({ enabled_modules: modules }, 'Modules updated.')}>
                Save modules
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'dashboard' && (
        <Card className="space-y-4 max-w-3xl">
          <p className="text-sm text-slate-400">
            Choose which cards each role sees on their dashboard. Cards for modules that are switched off are hidden
            automatically.
          </p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(DASHBOARD_CARDS).map(([key, def]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCardRole(key)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border ${cardRole === key ? 'bg-[#10b981]/15 border-[#10b981]/40 text-white' : 'bg-white/5 border-white/10 text-slate-400'}`}
              >
                {def.label}
              </button>
            ))}
          </div>
          <div>
            {roleCards.map((card) => {
              const moduleOff = card.module && !modules.includes(card.module);
              const visible = !(hiddenCards[cardRole] || []).includes(card.id);
              return (
                <div key={card.id} className="flex items-center justify-between gap-4 py-3 border-b border-white/5 last:border-0">
                  <div>
                    <p className={`text-sm font-semibold ${moduleOff ? 'text-slate-500' : 'text-white'}`}>{card.label}</p>
                    {moduleOff && (
                      <p className="text-xs text-slate-500">
                        Hidden: the {MODULES.find((m) => m.key === card.module)?.label} module is off
                      </p>
                    )}
                  </div>
                  <Toggle
                    checked={visible && !moduleOff}
                    onChange={(v) => toggleCard(card.id, v)}
                    disabled={readOnly || moduleOff}
                    label={`Show ${card.label}`}
                  />
                </div>
              );
            })}
          </div>
          {!readOnly && (
            <div className="flex justify-end">
              <Button loading={saving} onClick={() => save({ dashboard_hidden_cards: hiddenCards }, 'Dashboard cards saved.')}>
                Save dashboard
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
