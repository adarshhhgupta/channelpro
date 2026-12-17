import React, { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { dayBook, VOUCHER_LABELS, VoucherType } from '../../lib/accounts.engine';
import { downloadText, useBooks, useBooksReport } from '../../lib/books';
import { btnCls, DemoBanner, ErrorNote, fmtDate, inputCls, inr, Loading, PageHeader, Panel, TypeBadge, VoucherDrawer } from './BooksUi';

type DayBook = ReturnType<typeof dayBook>;

const monthStart = () => {
  const t = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
  return `${t}-01`;
};

export const DayBookView: React.FC = () => {
  const { client, showToast } = useBooks();
  const [from, setFrom] = useState(() => {
    const d = new Date(Date.now() + 330 * 60000);
    d.setUTCDate(d.getUTCDate() - 120);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState('');
  const [type, setType] = useState<VoucherType | 'all'>('all');
  const [includeCancelled, setIncludeCancelled] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, reload } = useBooksReport<DayBook>('dayBook', { from, to, type, includeCancelled });

  const exportFile = async (kind: 'tallyXml' | 'dayBookCsv') => {
    try {
      const text = await client.text(kind, { from, to, type });
      if (kind === 'tallyXml') downloadText('channelpro-tally-vouchers.xml', text, 'application/xml');
      else downloadText('channelpro-day-book.csv', text, 'text/csv');
      showToast(kind === 'tallyXml' ? 'Tally XML downloaded: import it in Tally via Import > Vouchers' : 'Day book CSV downloaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Day Book"
        subtitle="All vouchers in date order. Click any row to see its debit and credit lines."
        actions={
          <>
            <button onClick={() => void exportFile('dayBookCsv')} className={btnCls}>
              <Download size={12} /> CSV
            </button>
            <button onClick={() => void exportFile('tallyXml')} className={btnCls} title="Vouchers in Tally's XML import format">
              <Download size={12} /> Tally XML
            </button>
            <button onClick={() => void reload()} className={btnCls}>
              <RefreshCw size={12} /> Refresh
            </button>
          </>
        }
      />
      <DemoBanner />

      <div className="panel-card p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
        <label className="space-y-1">
          <span className="mono text-[10px] uppercase text-slate-500">From</span>
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="mono text-[10px] uppercase text-slate-500">To</span>
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="mono text-[10px] uppercase text-slate-500">Type</span>
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as VoucherType | 'all')}>
            <option value="all">All vouchers</option>
            {(Object.keys(VOUCHER_LABELS) as VoucherType[]).map((t) => (
              <option key={t} value={t}>
                {VOUCHER_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 mono text-[11px] text-slate-600 pb-1.5">
          <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} /> Show cancelled
        </label>
        <button onClick={() => { setFrom(monthStart()); setTo(''); }} className={`${btnCls} justify-center`}>
          This month
        </button>
      </div>

      <ErrorNote error={error} onRetry={() => void reload()} />

      {data && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(data.totals).map(([t, v]) => (
            <button key={t} onClick={() => setType(t as VoucherType)} className="border border-[var(--line)] rounded-sm px-2.5 py-1.5 text-left hover:border-[var(--ink)]">
              <div className="mono text-[10px] uppercase text-slate-500">{VOUCHER_LABELS[t as VoucherType]} · {v.count}</div>
              <div className="mono text-xs font-bold">{inr(v.amount)}</div>
            </button>
          ))}
        </div>
      )}

      <Panel title="Vouchers" right={data ? `${data.vouchers.length} shown` : undefined}>
        {loading && !data ? (
          <Loading what="day book" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3">Date</th>
                  <th className="p-3">Particulars</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Vch No.</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {data?.vouchers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center mono text-slate-400">No vouchers for these filters.</td>
                  </tr>
                )}
                {data?.vouchers.map((v) => (
                  <tr key={v.id} onClick={() => setOpen(v.id)} className={`cursor-pointer hover:bg-slate-50 ${v.status === 'cancelled' ? 'opacity-50' : ''}`}>
                    <td className="p-3 mono whitespace-nowrap">{fmtDate(v.date)}</td>
                    <td className="p-3">
                      <div className="font-medium">{v.partyName || v.entriesView.find((e) => e.debit > 0)?.label || v.narration}</div>
                      <div className="text-slate-500 truncate max-w-[340px]">{v.narration}</div>
                    </td>
                    <td className="p-3">
                      <TypeBadge type={v.type} label={v.status === 'cancelled' ? `${v.typeLabel} (cancelled)` : v.typeLabel} cancelled={v.status === 'cancelled'} />
                    </td>
                    <td className="p-3 mono">{v.number}</td>
                    <td className="p-3 text-right mono font-semibold">{inr(v.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <VoucherDrawer voucherId={open} onClose={() => setOpen(null)} onChanged={() => void reload()} />
    </div>
  );
};
