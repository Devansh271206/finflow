import React, { Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * TabbedPage
 * ------------------------------------------------------------------
 * One sidebar entry for a few related pages (People, Leave, Reports).
 * `tabs`: [{ key, label, render }] — pass only the tabs the person may
 * see. The active tab is kept in ?tab= so links can open a given tab.
 * With a single tab, no tab bar is drawn.
 */
export default function TabbedPage({ tabs }) {
  const [params, setParams] = useSearchParams();
  if (!tabs.length) return null;

  const active = tabs.find((t) => t.key === params.get('tab')) || tabs[0];

  return (
    <div className="space-y-6">
      {tabs.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-1 p-1 rounded-xl bg-white/5 border border-white/10 w-fit">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={t.key === active.key}
              onClick={() => setParams({ tab: t.key }, { replace: true })}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                t.key === active.key ? 'bg-[#10b981]/15 text-[#10b981]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <Suspense fallback={null}>
        <div key={active.key}>{active.render()}</div>
      </Suspense>
    </div>
  );
}
