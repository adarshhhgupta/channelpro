import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDistributor } from '../../context/DistributorContext';
import type { mastersReport, VoucherView } from '../../lib/accounts.engine';
import { booksClient, useBooks } from '../../lib/books';

export type Masters = ReturnType<typeof mastersReport>;

/** ₹ from paise, whole rupees unless there are paise. */
/** ₹ from paise. Whole rupees by default; pass decimals for exact figures (GST, ledgers). */
export const inr = (paise: number, opts: { decimals?: boolean } = {}) => {
  const decimals = Boolean(opts.decimals);
  const rupees = decimals ? paise / 100 : Math.round(paise / 100);
  return `${rupees < 0 ? '-' : ''}₹${Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  })}`;
};

export const rupeesToPaiseInput = (value: string): number => Math.round(Number(value.replace(/[₹,\s]/g, '')) * 100);

export const todayIst = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export const fmtDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const inputBase =
  'px-2.5 py-1.5 border border-[var(--line-strong)] rounded-sm bg-[var(--panel)] text-[var(--ink)] text-xs focus:outline-none focus:border-[var(--ink)]';
export const inputCls = `w-full ${inputBase}`;
export const btnCls =
  'px-3 py-1.5 border border-[var(--line)] rounded-sm mono text-xs hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50';
export const btnPrimaryCls =
  'px-3 py-1.5 bg-[var(--ink)] text-[var(--paper)] rounded-sm mono text-xs inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50';

export const PageHeader: React.FC<{ title: string; subtitle: string; actions?: React.ReactNode }> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
    <div>
      <div className="mono text-[10px] uppercase tracking-wider text-[var(--accent)] font-semibold">Books · Tally-style</div>
      <h2 className="display font-semibold text-lg">{title}</h2>
      <p className="mono text-xs text-slate-500">{subtitle}</p>
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const DemoBanner: React.FC = () => {
  const { dataMode } = useDistributor();
  if (dataMode === 'live') return null;
  return (
    <div className="border border-[#FDE68A] bg-[#FFFBEB] text-[#78350F] rounded-sm px-3 py-2 mono text-[11px]">
      Demo books: sample data kept in this browser tab, using the same accounting rules as the server. Connect the backend for live books.
    </div>
  );
};

export const Panel: React.FC<{ title: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  title,
  right,
  className = '',
  children,
}) => (
  <div className={`panel-card overflow-hidden ${className}`}>
    <div className="panel-header">
      <span className="display font-semibold text-sm">{title}</span>
      {right && <span className="mono text-xs text-slate-500">{right}</span>}
    </div>
    {children}
  </div>
);

export const Stat: React.FC<{
  label: string;
  value: string;
  hint?: string;
  tone?: 'good' | 'warn' | 'bad' | 'plain';
  onClick?: () => void;
}> = ({ label, value, hint, tone = 'plain', onClick }) => {
  const color = tone === 'good' ? 'text-emerald-700' : tone === 'warn' ? 'text-amber-700' : tone === 'bad' ? 'text-rose-700' : 'text-slate-500';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`panel-card p-4 space-y-1 text-left w-full ${onClick ? 'hover:border-[var(--ink)] transition-colors cursor-pointer' : ''}`}
    >
      <div className="text-xs text-slate-500">{label}</div>
      <div className="display text-xl font-bold">{value}</div>
      {hint && <div className={`mono text-[11px] ${color}`}>{hint}</div>}
    </Tag>
  );
};

export const Loading: React.FC<{ what?: string }> = ({ what = 'books' }) => (
  <div className="p-10 text-center mono text-xs text-slate-400">Loading {what}…</div>
);

export const ErrorNote: React.FC<{ error: string | null; onRetry?: () => void }> = ({ error, onRetry }) =>
  error ? (
    <div className="border border-rose-200 bg-rose-50 text-rose-800 rounded-sm px-3 py-2 mono text-[11px] flex justify-between gap-2">
      <span>{error}</span>
      {onRetry && (
        <button onClick={onRetry} className="underline">
          retry
        </button>
      )}
    </div>
  ) : null;

export const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label, children, hint }) => (
  <label className="block space-y-1">
    <span className="mono text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
    {children}
    {hint && <span className="block mono text-[10px] text-slate-400">{hint}</span>}
  </label>
);

export const TypeBadge: React.FC<{ type: string; label: string; cancelled?: boolean }> = ({ type, label, cancelled }) => {
  const tone: Record<string, string> = {
    sales: 'good',
    receipt: 'good',
    purchase: 'slate',
    payment: 'warn',
    credit_note: 'bad',
    debit_note: 'warn',
    journal: 'slate',
    stock_journal: 'slate',
  };
  return <span className={`badge ${cancelled ? '' : tone[type] || 'slate'} ${cancelled ? 'line-through opacity-60' : ''}`}>{label}</span>;
};

/** Full voucher view with its ledger lines, bills and items, and a cancel action. */
export const VoucherDrawer: React.FC<{ voucherId: string | null; onClose: () => void; onChanged?: () => void }> = ({
  voucherId,
  onClose,
  onChanged,
}) => {
  const { dataMode } = useDistributor();
  const { run } = useBooks();
  const [v, setV] = useState<VoucherView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!voucherId) return;
    setV(null);
    setError(null);
    setConfirming(false);
    setReason('');
    booksClient(dataMode)
      .report<VoucherView>('voucher', { id: voucherId })
      .then(setV)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [voucherId, dataMode]);

  useEffect(() => {
    if (!voucherId) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [voucherId, onClose]);

  if (!voucherId) return null;

  const cancel = async () => {
    if (!v) return;
    const ok = await run('cancel', { voucherId: v.id, reason }, `Cancelled ${v.number}`);
    if (ok) {
      onChanged?.();
      onClose();
    }
  };

  const dr = v?.entriesView.reduce((s, e) => s + e.debit, 0) || 0;
  const cr = v?.entriesView.reduce((s, e) => s + e.credit, 0) || 0;

  // Rendered on <body> so it sits above the sticky top bar and the sidebar.
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/40 flex justify-end" onClick={onClose}>
      <div className="bg-[var(--panel)] w-full max-w-lg h-full overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header sticky top-0 bg-[var(--panel)] z-10">
          <span className="display font-semibold text-sm">{v ? `${v.typeLabel} ${v.number}` : 'Voucher'}</span>
          <button onClick={onClose} className="p-1 text-slate-500 hover:text-slate-900" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {error && <div className="p-4"><ErrorNote error={error} /></div>}
        {!v && !error && <Loading what="voucher" />}
        {v && (
          <div className="p-4 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mono text-[10px] uppercase text-slate-500">Date</div>
                <div className="font-semibold">{fmtDate(v.date)}</div>
              </div>
              <div>
                <div className="mono text-[10px] uppercase text-slate-500">Amount</div>
                <div className="font-semibold mono">{inr(v.amount, { decimals: true })}</div>
              </div>
              {v.partyName && (
                <div>
                  <div className="mono text-[10px] uppercase text-slate-500">Party</div>
                  <div className="font-semibold">{v.partyName}</div>
                </div>
              )}
              <div>
                <div className="mono text-[10px] uppercase text-slate-500">Status</div>
                <div className={`font-semibold ${v.status === 'cancelled' ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {v.status}
                  {v.derived ? ' · from operations' : ''}
                  {v.locked ? ' · locked period' : ''}
                </div>
              </div>
              {v.costCentreName && (
                <div>
                  <div className="mono text-[10px] uppercase text-slate-500">Cost centre</div>
                  <div className="font-semibold">{v.costCentreName}</div>
                </div>
              )}
              <div>
                <div className="mono text-[10px] uppercase text-slate-500">Entered by</div>
                <div>{v.createdBy}</div>
              </div>
            </div>
            <div className="text-slate-600 italic">{v.narration}</div>
            {v.cancelReason && <div className="text-rose-700">Cancelled: {v.cancelReason}</div>}

            {v.entriesView.length > 0 && (
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] mono text-[10px] uppercase text-slate-500">
                    <th className="py-1.5 text-left">Ledger</th>
                    <th className="py-1.5 text-right">Debit</th>
                    <th className="py-1.5 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {v.entriesView.map((e, i) => (
                    <tr key={i}>
                      <td className="py-1.5">
                        {e.credit > 0 && <span className="text-slate-400 mr-1">To</span>}
                        {e.label}
                        <span className="block mono text-[10px] text-slate-400">{e.group}</span>
                      </td>
                      <td className="py-1.5 text-right mono">{e.debit ? inr(e.debit, { decimals: true }) : ''}</td>
                      <td className="py-1.5 text-right mono">{e.credit ? inr(e.credit, { decimals: true }) : ''}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-1.5">Total</td>
                    <td className="py-1.5 text-right mono">{inr(dr, { decimals: true })}</td>
                    <td className="py-1.5 text-right mono">{inr(cr, { decimals: true })}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {(v.allocations.length > 0 || v.onAccount > 0) && (
              <div className="space-y-1">
                <div className="mono text-[10px] uppercase text-slate-500">Bill-wise details</div>
                {v.allocations.map((a) => (
                  <div key={a.invoiceId} className="flex justify-between">
                    <span>Against ref {a.invoiceId}</span>
                    <span className="mono">{inr(a.amount, { decimals: true })}</span>
                  </div>
                ))}
                {v.onAccount > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>On account (advance)</span>
                    <span className="mono">{inr(v.onAccount, { decimals: true })}</span>
                  </div>
                )}
              </div>
            )}

            {v.items.length > 0 && (
              <div className="space-y-1">
                <div className="mono text-[10px] uppercase text-slate-500">Items</div>
                {v.items.map((it, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span>
                      {it.sku} × {it.qty}
                      {it.hsn ? <span className="text-slate-400"> · HSN {it.hsn}</span> : null}
                      {it.gstRate ? <span className="text-slate-400"> · GST {it.gstRate}%</span> : null}
                    </span>
                    <span className="mono">{inr(it.taxable + it.tax, { decimals: true })}</span>
                  </div>
                ))}
              </div>
            )}

            {!v.derived && v.status === 'active' && (
              <div className="border-t border-[var(--line)] pt-3 space-y-2">
                {!confirming ? (
                  <button onClick={() => setConfirming(true)} className={btnCls} disabled={v.locked}>
                    Cancel voucher
                  </button>
                ) : (
                  <>
                    <Field label="Reason for cancelling" hint="The voucher stays in the day book, marked cancelled. This is logged in the audit trail.">
                      <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice" />
                    </Field>
                    <div className="flex gap-2">
                      <button onClick={() => void cancel()} disabled={!reason.trim()} className="px-3 py-1.5 bg-rose-700 text-white rounded-sm mono text-xs disabled:opacity-50">
                        Confirm cancel
                      </button>
                      <button onClick={() => setConfirming(false)} className={btnCls}>
                        Keep it
                      </button>
                    </div>
                  </>
                )}
                {v.locked && <div className="mono text-[10px] text-slate-400">This date is inside a locked period.</div>}
              </div>
            )}
            {v.derived && (
              <div className="mono text-[10px] text-slate-400 border-t border-[var(--line)] pt-3">
                Generated from {v.type === 'sales' ? 'the invoice' : v.type === 'purchase' ? 'the verified goods receipt' : 'an invoice paid before the books existed'}. Change the source document instead.
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
