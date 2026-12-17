import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { COST_CENTRE_CATEGORIES, costCentreReport, CostCentreCategory } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import { btnCls, btnPrimaryCls, DemoBanner, ErrorNote, Field, fmtDate, inputCls, inr, Loading, Masters, PageHeader, Panel } from './BooksUi';

type CCReport = ReturnType<typeof costCentreReport>;

export const CostCentresView: React.FC = () => {
  const { run } = useBooks();
  const [category, setCategory] = useState<CostCentreCategory>('Salesman');
  const report = useBooksReport<CCReport>('costCentres', { category });
  const masters = useBooksReport<Masters>('masters');
  const [name, setName] = useState('');
  const [newCat, setNewCat] = useState<CostCentreCategory>('Salesman');

  const reload = () => {
    void report.reload();
    void masters.reload();
  };

  const create = async () => {
    const ok = await run('costCentre', { name, category: newCat }, `Cost centre ${name} created`);
    if (ok) {
      setName('');
      reload();
    }
  };

  const tag = async (orderId: string, costCentreId: string) => {
    const ok = await run('tagOrder', { orderId, category, costCentreId: costCentreId || null }, costCentreId ? `${orderId} tagged` : `${orderId} untagged`);
    if (ok) reload();
  };

  const max = Math.max(1, ...(report.data?.rows.map((r) => Math.abs(r.sales)) || [1]));
  const centres = masters.data?.costCentres.filter((c) => c.category === category) || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cost Centres"
        subtitle="Profit by salesman or route: sales and cost of goods from tagged orders, minus expenses charged to the centre"
        actions={
          <div className="flex gap-1">
            {COST_CENTRE_CATEGORIES.map((c) => (
              <button key={c} onClick={() => setCategory(c)} className={`${btnCls} ${category === c ? 'bg-[var(--ink)] text-[var(--paper)]' : ''}`}>
                {c}
              </button>
            ))}
          </div>
        }
      />
      <DemoBanner />
      <ErrorNote error={report.error || masters.error} onRetry={reload} />

      <Panel title={`Profitability by ${category.toLowerCase()}`} right="sales are before GST">
        {!report.data ? (
          <Loading what="cost centres" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 text-left">{category}</th>
                  <th className="p-3 text-right">Bills</th>
                  <th className="p-3 text-right">Sales</th>
                  <th className="p-3 text-right">Cost of goods</th>
                  <th className="p-3 text-right">Gross margin</th>
                  <th className="p-3 text-right">Expenses</th>
                  <th className="p-3 text-right">Net</th>
                  <th className="p-3 w-40" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {report.data.rows.map((r) => (
                  <tr key={r.costCentreId || 'none'} className={r.costCentreId ? '' : 'text-slate-500'}>
                    <td className="p-3 font-medium">{r.name}</td>
                    <td className="p-3 text-right mono">{r.orders}</td>
                    <td className="p-3 text-right mono">{inr(r.sales)}</td>
                    <td className="p-3 text-right mono">{inr(r.cost)}</td>
                    <td className="p-3 text-right mono">{inr(r.grossMargin)}</td>
                    <td className="p-3 text-right mono">{r.expenses ? inr(r.expenses) : '—'}</td>
                    <td className={`p-3 text-right mono font-semibold ${r.net < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{inr(r.net)}</td>
                    <td className="p-3">
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[var(--green)]" style={{ width: `${Math.max(0, (r.net / max) * 100)}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel title={`Tag orders to a ${category.toLowerCase()}`} className="lg:col-span-8">
          {!masters.data ? (
            <Loading what="orders" />
          ) : (
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-[var(--line)]">
                  {masters.data.orders.map((o) => {
                    const current = o.costCentreIds.find((id) => centres.some((c) => c.id === id)) || '';
                    return (
                      <tr key={o.id}>
                        <td className="p-2.5 mono">{o.id}</td>
                        <td className="p-2.5">{o.partyName}</td>
                        <td className="p-2.5 text-slate-500">{fmtDate(o.date)}</td>
                        <td className="p-2.5 text-right mono">{inr(o.total)}</td>
                        <td className="p-2.5 w-44">
                          <select className={inputCls} value={current} onChange={(e) => void tag(o.id, e.target.value)} aria-label={`${category} for ${o.id}`}>
                            <option value="">Not tagged</option>
                            {centres.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="New cost centre" className="lg:col-span-4">
          <form
            className="p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <Field label="Name">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Suresh, or Mysuru Route" />
            </Field>
            <Field label="Category">
              <select className={inputCls} value={newCat} onChange={(e) => setNewCat(e.target.value as CostCentreCategory)}>
                {COST_CENTRE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <button className={`${btnPrimaryCls} w-full justify-center`} type="submit" disabled={!name.trim()}>
              <Plus size={12} /> Add
            </button>
            <p className="mono text-[10px] text-slate-400">Charge expenses to a centre from Voucher Entry (payment or journal).</p>
          </form>
        </Panel>
      </div>
    </div>
  );
};
