import React, { useState } from 'react';
import { ArrowRightLeft, Plus } from 'lucide-react';
import type { stockByGodown } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import { btnCls, btnPrimaryCls, DemoBanner, ErrorNote, Field, inputCls, inr, Loading, PageHeader, Panel } from './BooksUi';

type Stock = ReturnType<typeof stockByGodown>;

export const GodownsView: React.FC<{ onNavigate?: (view: string) => void; canManage: boolean }> = ({ onNavigate, canManage }) => {
  const { run } = useBooks();
  const { data, error, loading, reload } = useBooksReport<Stock>('stock');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [showAlt, setShowAlt] = useState(true);

  const create = async () => {
    const ok = await run('godown', { name, location }, `Godown ${name} created`);
    if (ok) {
      setName('');
      setLocation('');
      void reload();
    }
  };

  const total = data?.rows.reduce((s, r) => s + r.valueAtCost, 0) || 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Godowns & Units"
        subtitle="Stock by location, shown in cartons and loose units like Tally's compound units"
        actions={
          <>
            <label className="mono text-[11px] flex items-center gap-1.5">
              <input type="checkbox" checked={showAlt} onChange={(e) => setShowAlt(e.target.checked)} /> Show cartons/boxes
            </label>
            {onNavigate && (
              <button onClick={() => onNavigate('books_entry_stock')} className={btnCls}>
                <ArrowRightLeft size={12} /> Transfer or write off
              </button>
            )}
          </>
        }
      />
      <DemoBanner />
      <ErrorNote error={error} onRetry={() => void reload()} />
      {loading && !data && <Loading what="stock" />}
      {data && (
        <Panel title="Stock summary by godown" right={`value at cost ${inr(total)}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 text-left">Item</th>
                  <th className="p-3 text-left">Units</th>
                  {data.godowns.map((g) => (
                    <th key={g.id} className="p-3 text-right">
                      {g.name}
                      {g.location && <div className="normal-case tracking-normal text-[10px] text-slate-400">{g.location}</div>}
                    </th>
                  ))}
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {data.rows.map((r) => (
                  <tr key={r.sku}>
                    <td className="p-3">
                      <div className="font-medium">{r.name}</div>
                      <div className="mono text-[10px] text-slate-500">{r.sku}</div>
                    </td>
                    <td className="p-3 mono text-[11px] text-slate-600">
                      {r.altUnit ? `1 ${r.altUnit} = ${r.altConversion} ${r.unit}` : r.unit}
                    </td>
                    {data.godowns.map((g) => (
                      <td key={g.id} className={`p-3 text-right mono ${(r.byGodown[g.id] || 0) < 0 ? 'text-rose-700' : ''}`}>
                        {showAlt ? r.display[g.id] : `${r.byGodown[g.id] || 0} ${r.unit}`}
                      </td>
                    ))}
                    <td className="p-3 text-right mono font-semibold">{r.total}</td>
                    <td className="p-3 text-right mono">{inr(r.valueAtCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2 mono text-[10px] text-slate-400 border-t border-[var(--line)]">
            Main Godown holds whatever has not been transferred elsewhere. Sales and goods receipts move stock in the main godown.
          </div>
        </Panel>
      )}

      {canManage && (
        <Panel title="New godown">
          <form
            className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <Field label="Name">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mysuru Depot" />
            </Field>
            <Field label="Location">
              <input className={inputCls} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Area, city" />
            </Field>
            <button className={`${btnPrimaryCls} justify-center`} type="submit" disabled={!name.trim()}>
              <Plus size={12} /> Add godown
            </button>
          </form>
        </Panel>
      )}
    </div>
  );
};
