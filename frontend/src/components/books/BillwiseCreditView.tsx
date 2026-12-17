import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { billwiseReport, creditControlReport } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import { btnCls, DemoBanner, ErrorNote, fmtDate, inputBase, inputCls, inr, Loading, PageHeader, Panel, Stat, VoucherDrawer } from './BooksUi';

type Billwise = ReturnType<typeof billwiseReport>;
type Credit = ReturnType<typeof creditControlReport>;

const STATUS_BADGE: Record<string, string> = { ok: 'good', warn: 'warn', block: 'bad' };

export const BillwiseCreditView: React.FC = () => {
  const { run } = useBooks();
  const bw = useBooksReport<Billwise>('billwise');
  const cc = useBooksReport<Credit>('creditControl');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [days, setDays] = useState('');

  const reload = () => {
    void bw.reload();
    void cc.reload();
  };

  const saveTerms = async (retailerId: string, patch: { creditDays?: number | null; blockOnOverdue?: boolean }) => {
    const ok = await run('party', { retailerId, ...patch }, 'Credit terms updated');
    if (ok) {
      setEditing(null);
      reload();
    }
  };

  const adjust = async (voucherId: string) => {
    const ok = await run('adjustAdvance', { voucherId }, 'Advance adjusted against the oldest bills');
    if (ok) reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bill-wise & Credit Control"
        subtitle="What each party owes, bill by bill, and whether new orders should go through"
        actions={
          <button onClick={reload} className={btnCls}>
            <RefreshCw size={12} /> Refresh
          </button>
        }
      />
      <DemoBanner />
      <ErrorNote error={bw.error || cc.error} onRetry={reload} />

      {bw.data && cc.data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Outstanding bills" value={inr(bw.data.totalOutstanding)} tone="warn" />
          <Stat label="Advances on account" value={inr(bw.data.totalOnAccount)} hint="money received, not yet matched to a bill" />
          <Stat label="Blocked parties" value={String(cc.data.filter((c) => c.status === 'block').length)} tone="bad" hint="new orders are held for approval" />
          <Stat label="On warning" value={String(cc.data.filter((c) => c.status === 'warn').length)} tone="warn" hint="over limit or past credit days" />
        </div>
      )}

      <Panel title="Credit control" right="limit + credit days, like Tally's credit limits">
        {!cc.data ? (
          <Loading what="credit control" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 text-left">Party</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-right">Limit</th>
                  <th className="p-3 text-right">Outstanding</th>
                  <th className="p-3 text-right">Credit days</th>
                  <th className="p-3 text-right">Oldest bill</th>
                  <th className="p-3 text-center">Block when overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {cc.data.map((c) => (
                  <tr key={c.retailerId} className="align-top">
                    <td className="p-3">
                      <div className="font-semibold">{c.partyName}</div>
                      <div className="mono text-[10px] text-slate-500">{c.paymentMode}{c.gstin ? ` · ${c.gstin}` : ' · unregistered'}</div>
                      {c.reasons.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600 list-disc pl-4">
                          {c.reasons.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="p-3">
                      <span className={`badge ${STATUS_BADGE[c.status]}`}>{c.status === 'ok' ? 'clear' : c.status}</span>
                    </td>
                    <td className="p-3 text-right mono">{c.creditLimit ? inr(c.creditLimit) : '—'}</td>
                    <td className="p-3 text-right mono font-semibold">{inr(c.outstanding)}</td>
                    <td className="p-3 text-right">
                      {editing === c.retailerId ? (
                        <form
                          className="flex gap-1 justify-end"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveTerms(c.retailerId, { creditDays: days === '' ? null : Number(days) });
                          }}
                        >
                          <input className={`${inputBase} w-16 text-right`} value={days} onChange={(e) => setDays(e.target.value)} autoFocus inputMode="numeric" />
                          <button className={btnCls} type="submit">Save</button>
                        </form>
                      ) : (
                        <button
                          onClick={() => {
                            setEditing(c.retailerId);
                            setDays(c.profileCreditDays === null ? '' : String(c.profileCreditDays));
                          }}
                          className="mono underline decoration-dotted underline-offset-2"
                          title="Edit credit days"
                        >
                          {c.creditDays}d{c.profileCreditDays === null ? ' (default)' : ''}
                        </button>
                      )}
                    </td>
                    <td className={`p-3 text-right mono ${c.oldestBillAgeDays > c.creditDays ? 'text-rose-700 font-semibold' : ''}`}>
                      {c.oldestBillAgeDays ? `${c.oldestBillAgeDays}d` : '—'}
                    </td>
                    <td className="p-3 text-center">
                      <input
                        type="checkbox"
                        checked={c.blockOnOverdue}
                        onChange={(e) => void saveTerms(c.retailerId, { blockOnOverdue: e.target.checked })}
                        aria-label={`Block ${c.partyName} when overdue`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Bill-wise outstanding" right="oldest due first">
        {!bw.data ? (
          <Loading what="bills" />
        ) : bw.data.parties.length === 0 ? (
          <div className="p-6 text-center mono text-xs text-slate-400">Nothing outstanding.</div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {bw.data.parties.map((p) => (
              <div key={p.retailerId} className="p-4 space-y-2">
                <div className="flex justify-between items-baseline">
                  <span className="font-semibold text-sm">{p.partyName}</span>
                  <span className="mono text-xs">
                    {inr(p.outstanding)} due{p.onAccount ? ` · ${inr(p.onAccount)} advance · net ${inr(p.net)}` : ''}
                  </span>
                </div>
                {p.bills.length > 0 && (
                  <table className="w-full text-xs border-collapse">
                    <tbody className="divide-y divide-[var(--line)]">
                      {p.bills.map((b) => (
                        <tr key={b.invoiceId} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(`SAL:${b.invoiceId}`)}>
                          <td className="py-1.5 mono">{b.invoiceId}</td>
                          <td className="py-1.5 text-slate-500">{fmtDate(b.date)}</td>
                          <td className={`py-1.5 ${b.daysPastDue > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                            due {fmtDate(b.dueDate)}
                            {b.daysPastDue > 0 ? ` (${b.daysPastDue}d late)` : ''}
                          </td>
                          <td className="py-1.5 text-right mono text-slate-500">{b.settled ? `${inr(b.settled)} paid of ${inr(b.gross)}` : inr(b.gross)}</td>
                          <td className="py-1.5 text-right mono font-semibold">{inr(b.outstanding)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {p.advances.map((a) => (
                  <div key={a.voucherId} className="flex items-center justify-between text-xs bg-amber-50 border border-amber-200 rounded-sm px-2.5 py-1.5">
                    <button onClick={() => setOpen(a.voucherId)} className="text-amber-800 underline decoration-dotted">
                      {a.number} · {inr(a.amount)} on account
                    </button>
                    {p.bills.length > 0 && (
                      <button onClick={() => void adjust(a.voucherId)} className={btnCls}>
                        Adjust against bills
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Panel>
      <VoucherDrawer voucherId={open} onClose={() => setOpen(null)} onChanged={reload} />
    </div>
  );
};
