import React from 'react';
import { Check } from 'lucide-react';
import { MODULES, MODULE_PRESETS } from '../../../config/companyModules';

/**
 * Signup step 2: which parts of FinFlow the company uses. Transactions,
 * team, departments, reports and settings are always included. Can be
 * changed any time in Company settings → Modules.
 */
export default function ModulesStep({ value, onChange }) {
  const toggle = (key) => {
    const next = new Set(value);
    if (next.has(key)) {
      next.delete(key);
      MODULES.filter((m) => (m.requires || []).includes(key)).forEach((m) => next.delete(m.key));
    } else {
      next.add(key);
      (MODULES.find((m) => m.key === key)?.requires || []).forEach((r) => next.add(r));
    }
    onChange(MODULES.map((m) => m.key).filter((k) => next.has(k)));
  };

  const activePreset = MODULE_PRESETS.find(
    (p) => p.modules.length === value.length && p.modules.every((k) => value.includes(k))
  )?.key;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">
        Pick what your company needs. Transactions, team, departments and reports are always included, and you can
        change this later.
      </p>
      <div className="flex flex-wrap gap-2">
        {MODULE_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange(p.modules)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border ${activePreset === p.key ? 'bg-[#10b981]/15 border-[#10b981]/40 text-white' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {MODULES.map((m) => {
          const on = value.includes(m.key);
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => toggle(m.key)}
              aria-pressed={on}
              className={`flex items-start gap-3 text-left rounded-xl border px-3 py-2.5 transition-colors ${on ? 'bg-[#10b981]/10 border-[#10b981]/30' : 'bg-white/[0.02] border-white/5'}`}
            >
              <span className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${on ? 'bg-[#10b981] text-white' : 'border border-white/20'}`}>
                {on && <Check size={12} />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{m.label}</span>
                <span className="block text-[11px] text-slate-500">{m.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
