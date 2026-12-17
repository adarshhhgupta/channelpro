import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { AuditEntry, BooksSettings } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import { btnCls, btnPrimaryCls, DemoBanner, ErrorNote, Field, fmtDate, inputBase, inputCls, Loading, PageHeader, Panel } from './BooksUi';

const ACTION_BADGE: Record<string, string> = {
  create: 'good',
  cancel: 'bad',
  lock: 'warn',
  unlock: 'warn',
  import: 'slate',
  update: 'slate',
  assign: 'slate',
  adjust_advance: 'slate',
};

export const AuditView: React.FC = () => {
  const { run } = useBooks();
  const { data, error, loading, reload } = useBooksReport<{ entries: AuditEntry[]; settings: BooksSettings }>('audit', { limit: 300 });
  const [until, setUntil] = useState('');
  const [filter, setFilter] = useState('');

  const lock = async (value: string | null) => {
    const ok = await run('periodLock', { lockedUntil: value }, value ? `Books locked up to ${fmtDate(value)}` : 'All periods unlocked');
    if (ok) {
      setUntil('');
      void reload();
    }
  };

  const entries = (data?.entries || []).filter(
    (e) => !filter || `${e.summary} ${e.actor} ${e.entityId} ${e.action}`.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Trail & Period Lock" subtitle="Every change to the books, who made it and when. The log cannot be edited or deleted." />
      <DemoBanner />
      <ErrorNote error={error} onRetry={() => void reload()} />

      <Panel title="Period lock" right={data?.settings.lockedUntil ? `locked up to ${fmtDate(data.settings.lockedUntil)}` : 'all periods open'}>
        <form
          className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (until) void lock(until);
          }}
        >
          <Field label="Lock books up to and including" hint="Use this after closing a month or filing GST, so nobody can add or cancel entries dated on or before it.">
            <input type="date" className={inputCls} value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
          <button type="submit" className={`${btnPrimaryCls} justify-center`} disabled={!until}>
            <Lock size={12} /> Lock period
          </button>
          {data?.settings.lockedUntil && (
            <button type="button" onClick={() => void lock(null)} className={`${btnCls} justify-center`}>
              <Unlock size={12} /> Unlock all
            </button>
          )}
        </form>
      </Panel>

      <Panel
        title="Audit log"
        right={
          <input className={`${inputBase} w-48`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" aria-label="Filter audit log" />
        }
      >
        {loading && !data ? (
          <Loading what="audit log" />
        ) : (
          <div className="divide-y divide-[var(--line)] max-h-[560px] overflow-y-auto">
            {entries.length === 0 && <div className="p-6 text-center mono text-xs text-slate-400">No entries.</div>}
            {entries.map((e) => (
              <div key={e.id} className="p-3 flex gap-3 text-xs">
                <div className="mono text-[10.5px] text-slate-500 w-36 shrink-0">
                  {new Date(e.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </div>
                <div className="flex-1 min-w-0">
                  <div>
                    <span className={`badge ${ACTION_BADGE[e.action] || 'slate'} mr-2`}>{e.action.replace('_', ' ')}</span>
                    {e.summary}
                  </div>
                  <div className="mono text-[10px] text-slate-400 mt-0.5">
                    {e.actor} · {e.entityType} {e.entityId}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
};
