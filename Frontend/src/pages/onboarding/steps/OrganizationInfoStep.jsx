import React, { useState } from 'react';
import Input from '../../../components/ui/Input';
import { Select, SelectItem } from '../../../components/ui/Select';
import {
  COMPANY_SIZES, CURRENCIES, FINANCIAL_YEARS, INDUSTRIES, TIME_ZONES,
} from '../../../config/companyOptions';

function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      {children}
    </div>
  );
}

/**
 * Signup step 1: the company. Only the name is required. Country,
 * currency, time zone and financial year are pre-filled from the browser
 * and tucked behind "Change", so most people just type a name and go.
 * Everything here can be changed later in Company settings.
 */
export default function OrganizationInfoStep({ value, onChange, errors = {} }) {
  const set = (field) => (e) => onChange(field, e.target.value);
  const [showRegion, setShowRegion] = useState(false);

  return (
    <div className="space-y-4">
      <Input
        label="Company name"
        placeholder="Acme Technologies"
        value={value.organization_name}
        onChange={set('organization_name')}
        error={errors.organization_name}
        autoFocus
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Industry (optional)">
          <Select value={value.industry || undefined} onChange={set('industry')} placeholder="Select industry">
            {INDUSTRIES.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
          </Select>
        </Field>
        <Field label="Company size (optional)">
          <Select value={value.company_size || undefined} onChange={set('company_size')} placeholder="Select size">
            {COMPANY_SIZES.map((s) => <SelectItem key={s} value={s}>{s} employees</SelectItem>)}
          </Select>
        </Field>
      </div>

      <div className="rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            <span className="text-slate-300 font-semibold">Region:</span>{' '}
            {[value.country, value.currency, value.time_zone, value.financial_year].filter(Boolean).join(' · ')}
          </p>
          <button
            type="button"
            onClick={() => setShowRegion((v) => !v)}
            className="text-xs font-semibold text-[#10b981] hover:underline shrink-0"
          >
            {showRegion ? 'Done' : 'Change'}
          </button>
        </div>
        {showRegion && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <Input label="Country" value={value.country} onChange={set('country')} />
            <Field label="Currency">
              <Select value={value.currency} onChange={set('currency')}>
                {CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Time zone">
              <Select value={value.time_zone} onChange={set('time_zone')}>
                {TIME_ZONES.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
              </Select>
            </Field>
            <Field label="Financial year">
              <Select value={value.financial_year} onChange={set('financial_year')}>
                {FINANCIAL_YEARS.map((fy) => <SelectItem key={fy} value={fy}>{fy}</SelectItem>)}
              </Select>
            </Field>
          </div>
        )}
      </div>
    </div>
  );
}
