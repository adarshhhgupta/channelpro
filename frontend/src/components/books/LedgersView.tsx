import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { ledgerStatement, trialBalance } from '../../lib/accounts.engine';
import { useBooksReport } from '../../lib/books';
import { btnCls, DemoBanner, ErrorNote, fmtDate, inputCls, inr as inrWhole, Loading, PageHeader, Panel, VoucherDrawer } from './BooksUi';

type TB = ReturnType<typeof trialBalance>;
const inr = (p: number) => inrWhole(p, { decimals: true });
type Statement = ReturnType<typeof ledgerStatement>;

const drCr = (n: number) => (n === 0 ? inr(0) : `${inr(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`);

export const LedgersView: React.FC<{ initialLedger?: string }> = ({ initialLedger }) => {
  const [asOf, setAsOf] = useState('');
  const [ledger, setLedger] = useState<string | null>(initialLedger || null);
  const tb = useBooksReport<TB>('trialBalance', { asOf });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  if (ledger) return <LedgerStatementView ledger={ledger} onBack={() => setLedger(null)} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trial Balance"
        subtitle="Closing balance of every ledger, grouped the way Tally groups them. Click a ledger to see its statement."
        actions={
          <label className="flex items-center gap-2 mono text-[11px]">
            As of
            <input type="date" className={inputCls} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </label>
        }
      />
      <DemoBanner />
      <ErrorNote error={tb.error} onRetry={() => void tb.reload()} />
      {!tb.data ? (
        <Loading what="trial balance" />
      ) : (
        <Panel
          title={`Trial balance as of ${fmtDate(tb.data.asOf)}`}
          right={<span className={tb.data.balanced ? 'text-emerald-700' : 'text-rose-700'}>{tb.data.balanced ? 'Balanced' : 'Not balanced'}</span>}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 text-left">Particulars</th>
                  <th className="p-3 text-right">Debit</th>
                  <th className="p-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {tb.data.groups.map((g) => (
                  <React.Fragment key={g.group}>
                    <tr
                      className="border-t border-[var(--line)] cursor-pointer hover:bg-slate-50"
                      onClick={() => setCollapsed({ ...collapsed, [g.group]: !collapsed[g.group] })}
                    >
                      <td className="p-3 font-semibold">
                        <span className="mono text-slate-400 mr-1">{collapsed[g.group] ? '+' : '−'}</span>
                        {g.group}
                      </td>
                      <td className="p-3 text-right mono font-semibold">{g.debit ? inr(g.debit) : ''}</td>
                      <td className="p-3 text-right mono font-semibold">{g.credit ? inr(g.credit) : ''}</td>
                    </tr>
                    {!collapsed[g.group] &&
                      g.rows.map((r) => (
                        <tr key={r.ledger} className="cursor-pointer hover:bg-slate-50" onClick={() => setLedger(r.ledger)}>
                          <td className="py-1.5 px-3 pl-8 text-slate-700 underline decoration-dotted underline-offset-2">{r.label}</td>
                          <td className="py-1.5 px-3 text-right mono text-slate-600">{r.debit ? inr(r.debit) : ''}</td>
                          <td className="py-1.5 px-3 text-right mono text-slate-600">{r.credit ? inr(r.credit) : ''}</td>
                        </tr>
                      ))}
                  </React.Fragment>
                ))}
                <tr className="border-t-2 border-[var(--ink)] font-bold">
                  <td className="p-3">Grand total</td>
                  <td className="p-3 text-right mono">{inr(tb.data.totalDebit)}</td>
                  <td className="p-3 text-right mono">{inr(tb.data.totalCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
};

const LedgerStatementView: React.FC<{ ledger: string; onBack: () => void }> = ({ ledger, onBack }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const st = useBooksReport<Statement>('ledger', { ledger, from, to });

  return (
    <div className="space-y-6">
      <PageHeader
        title={st.data?.label || 'Ledger'}
        subtitle={st.data ? `${st.data.group} · ledger statement with running balance` : 'Ledger statement'}
        actions={
          <button onClick={onBack} className={btnCls}>
            <ArrowLeft size={12} /> Trial balance
          </button>
        }
      />
      <DemoBanner />
      <div className="panel-card p-3 flex flex-wrap gap-3 items-end">
        <label className="space-y-1">
          <span className="mono text-[10px] uppercase text-slate-500">From</span>
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="mono text-[10px] uppercase text-slate-500">To</span>
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <ErrorNote error={st.error} onRetry={() => void st.reload()} />
      {!st.data ? (
        <Loading what="ledger" />
      ) : (
        <Panel title="Statement" right={`Closing ${drCr(st.data.closing)}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 text-left">Date</th>
                  <th className="p-3 text-left">Particulars</th>
                  <th className="p-3 text-left">Vch</th>
                  <th className="p-3 text-right">Debit</th>
                  <th className="p-3 text-right">Credit</th>
                  <th className="p-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {from && (
                  <tr className="text-slate-500">
                    <td className="p-3" colSpan={5}>
                      Opening balance
                    </td>
                    <td className="p-3 text-right mono">{drCr(st.data.opening)}</td>
                  </tr>
                )}
                {st.data.lines.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center mono text-slate-400">No entries in this period.</td>
                  </tr>
                )}
                {st.data.lines.map((l, i) => (
                  <tr key={`${l.voucherId}-${i}`} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(l.voucherId)}>
                    <td className="p-3 mono whitespace-nowrap">{fmtDate(l.date)}</td>
                    <td className="p-3">
                      <span className="badge slate mr-2">{l.typeLabel}</span>
                      <span className="text-slate-600">{l.narration}</span>
                    </td>
                    <td className="p-3 mono">{l.number}</td>
                    <td className="p-3 text-right mono">{l.debit ? inr(l.debit) : ''}</td>
                    <td className="p-3 text-right mono">{l.credit ? inr(l.credit) : ''}</td>
                    <td className="p-3 text-right mono font-semibold">{drCr(l.balance)}</td>
                  </tr>
                ))}
                <tr className="font-bold border-t-2 border-[var(--ink)]">
                  <td className="p-3" colSpan={3}>
                    Totals
                  </td>
                  <td className="p-3 text-right mono">{inr(st.data.totalDebit)}</td>
                  <td className="p-3 text-right mono">{inr(st.data.totalCredit)}</td>
                  <td className="p-3 text-right mono">{drCr(st.data.closing)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <VoucherDrawer voucherId={open} onClose={() => setOpen(null)} onChanged={() => void st.reload()} />
    </div>
  );
};
