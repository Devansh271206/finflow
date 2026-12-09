import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, ArrowRight, X } from 'lucide-react';
import Card from '../ui/Card';

/**
 * GetStarted
 * ------------------------------------------------------------------
 * A short setup checklist for a new company, shown on the admin
 * dashboard instead of a page of empty widgets. `steps`:
 * [{ key, label, hint, path, done }]. The parent decides when to show
 * it (some step not done, not dismissed) and handles `onDismiss`.
 */
export default function GetStarted({ steps, onDismiss }) {
  const navigate = useNavigate();
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Card hover={false} className="border-[#10b981]/20">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-base font-bold text-white">Get your company set up</h3>
          <p className="text-xs text-slate-500 mt-1">
            {doneCount} of {steps.length} done. The dashboard fills in as you go.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-slate-500 hover:text-white p-1 rounded-lg hover:bg-white/5"
          aria-label="Hide setup checklist"
          title="Hide"
        >
          <X size={16} />
        </button>
      </div>

      <div className="h-1.5 rounded-full bg-white/5 mb-4 overflow-hidden">
        <div className="h-full bg-[#10b981] rounded-full" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>

      <ul className="space-y-1">
        {steps.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => navigate(s.path)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-white/5 transition-colors group"
            >
              {s.done ? (
                <CheckCircle2 size={18} className="text-[#10b981] shrink-0" />
              ) : (
                <Circle size={18} className="text-slate-600 shrink-0" />
              )}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm font-semibold ${s.done ? 'text-slate-500 line-through' : 'text-white'}`}>{s.label}</span>
                {!s.done && <span className="block text-xs text-slate-500">{s.hint}</span>}
              </span>
              {!s.done && <ArrowRight size={16} className="text-slate-500 group-hover:text-[#10b981] shrink-0" />}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
