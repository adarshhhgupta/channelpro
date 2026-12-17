import React, { useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import { gstr1Csv, gstReport } from '../../lib/accounts.engine';
import { downloadText, useBooks, useBooksReport } from '../../lib/books';
import { btnCls, DemoBanner, ErrorNote, fmtDate, inputBase, inputCls, inr, Loading, PageHeader, Panel, Stat } from './BooksUi';

type Gst = ReturnType<typeof gstReport>;

const th = 'p-2.5 text-right';
const td = 'p-2.5 text-right mono';

export const GstView: React.FC = () => {
  const { showToast } = useBooks();
  const [month, setMonth] = useState(() => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7));
  const [tab, setTab] = useState<'b2b' | 'b2cs' | 'cdnr' | 'hsn'>('b2b');
  const { data, error, loading, reload } = useBooksReport<Gst>('gst', { month });

  const csv = (section: 'b2b' | 'hsn') => {
    if (!data) return;
    downloadText(`gstr1-${section}-${month}.csv`, gstr1Csv(data, section), 'text/csv');
    showToast(`GSTR-1 ${section.toUpperCase()} CSV downloaded`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="GST Returns"
        subtitle="Built from your invoices, credit notes and goods receipts. Check with your CA before filing."
        actions={
          <>
            <input type="month" className={`${inputBase} w-40`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Return period" />
            <button onClick={() => csv('b2b')} className={btnCls} disabled={!data}>
              <Download size={12} /> B2B CSV
            </button>
            <button onClick={() => csv('hsn')} className={btnCls} disabled={!data}>
              <Download size={12} /> HSN CSV
            </button>
          </>
        }
      />
      <DemoBanner />
      <ErrorNote error={error} onRetry={() => void reload()} />
      {loading && !data && <Loading what="GST report" />}
      {data && (
        <>
          <div className="mono text-[11px] text-slate-500">
            {data.company.name} · GSTIN {data.company.gstin} · {data.company.state} · {fmtDate(data.from)} to {fmtDate(data.to)}
          </div>

          {data.warnings.length > 0 && (
            <div className="border border-amber-200 bg-amber-50 text-amber-900 rounded-sm px-3 py-2 text-xs space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle size={13} /> Fix before filing
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {data.warnings.slice(0, 8).map((w) => (
                  <li key={w}>{w}</li>
                ))}
                {data.warnings.length > 8 && <li>…and {data.warnings.length - 8} more</li>}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Outward taxable value" value={inr(data.gstr3b.outward.taxable)} hint="3.1(a) after credit notes" />
            <Stat label="Output tax" value={inr(data.gstr3b.outward.cgst + data.gstr3b.outward.sgst + data.gstr3b.outward.igst)} hint={`CGST ${inr(data.gstr3b.outward.cgst)} · SGST ${inr(data.gstr3b.outward.sgst)} · IGST ${inr(data.gstr3b.outward.igst)}`} />
            <Stat label="Input tax credit" value={inr(data.gstr3b.itc.cgst + data.gstr3b.itc.sgst + data.gstr3b.itc.igst)} hint="from verified goods receipts" tone="good" />
            <Stat label="Net GST payable (cash)" value={inr(data.gstr3b.totalPayable)} hint={`CGST ${inr(data.gstr3b.netPayable.cgst)} · SGST ${inr(data.gstr3b.netPayable.sgst)} · IGST ${inr(data.gstr3b.netPayable.igst)}`} tone="warn" />
          </div>

          <Panel title="GSTR-1" right={`${data.gstr1.b2b.length} B2B rows · ${data.gstr1.cdnr.length} credit notes`}>
            <div className="flex gap-1 px-3 pt-2 border-b border-[var(--line)]">
              {(
                [
                  ['b2b', 'B2B (registered)'],
                  ['b2cs', 'B2C small'],
                  ['cdnr', 'Credit notes'],
                  ['hsn', 'HSN summary'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 text-xs border-b-2 -mb-px ${tab === k ? 'border-[var(--ink)] font-semibold' : 'border-transparent text-slate-500'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                {tab === 'b2b' && (
                  <>
                    <thead>
                      <tr className="mono text-[10px] uppercase text-slate-500 border-b border-[var(--line)]">
                        <th className="p-2.5 text-left">Invoice</th>
                        <th className="p-2.5 text-left">Party / GSTIN</th>
                        <th className="p-2.5 text-left">POS</th>
                        <th className={th}>Rate</th>
                        <th className={th}>Taxable</th>
                        <th className={th}>CGST</th>
                        <th className={th}>SGST</th>
                        <th className={th}>IGST</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {data.gstr1.b2b.map((r, i) => (
                        <tr key={`${r.invoiceId}-${r.rate}-${i}`}>
                          <td className="p-2.5 mono">{r.invoiceId}<div className="text-slate-400">{fmtDate(r.date)}</div></td>
                          <td className="p-2.5">{r.partyName}<div className="mono text-[10px] text-slate-500">{r.gstin}</div></td>
                          <td className="p-2.5">{r.placeOfSupply}</td>
                          <td className={td}>{r.rate}%</td>
                          <td className={td}>{inr(r.taxable, { decimals: true })}</td>
                          <td className={td}>{inr(r.cgst, { decimals: true })}</td>
                          <td className={td}>{inr(r.sgst, { decimals: true })}</td>
                          <td className={td}>{inr(r.igst, { decimals: true })}</td>
                        </tr>
                      ))}
                      {data.gstr1.b2b.length === 0 && <EmptyRow cols={8} />}
                    </tbody>
                  </>
                )}
                {tab === 'b2cs' && (
                  <>
                    <thead>
                      <tr className="mono text-[10px] uppercase text-slate-500 border-b border-[var(--line)]">
                        <th className="p-2.5 text-left">Place of supply</th>
                        <th className={th}>Rate</th>
                        <th className={th}>Taxable</th>
                        <th className={th}>CGST</th>
                        <th className={th}>SGST</th>
                        <th className={th}>IGST</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {data.gstr1.b2cs.map((r) => (
                        <tr key={`${r.placeOfSupply}-${r.rate}`}>
                          <td className="p-2.5">{r.placeOfSupply}</td>
                          <td className={td}>{r.rate}%</td>
                          <td className={td}>{inr(r.taxable, { decimals: true })}</td>
                          <td className={td}>{inr(r.cgst, { decimals: true })}</td>
                          <td className={td}>{inr(r.sgst, { decimals: true })}</td>
                          <td className={td}>{inr(r.igst, { decimals: true })}</td>
                        </tr>
                      ))}
                      {data.gstr1.b2cs.length === 0 && <EmptyRow cols={6} />}
                    </tbody>
                  </>
                )}
                {tab === 'cdnr' && (
                  <>
                    <thead>
                      <tr className="mono text-[10px] uppercase text-slate-500 border-b border-[var(--line)]">
                        <th className="p-2.5 text-left">Note</th>
                        <th className="p-2.5 text-left">Party</th>
                        <th className="p-2.5 text-left">Against</th>
                        <th className={th}>Taxable</th>
                        <th className={th}>Tax</th>
                        <th className={th}>Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {data.gstr1.cdnr.map((r) => (
                        <tr key={r.number}>
                          <td className="p-2.5 mono">{r.number}<div className="text-slate-400">{fmtDate(r.date)}</div></td>
                          <td className="p-2.5">{r.partyName}<div className="mono text-[10px] text-slate-500">{r.gstin || 'unregistered'}</div></td>
                          <td className="p-2.5 mono">{r.againstInvoiceId || '—'}</td>
                          <td className={td}>{inr(r.taxable, { decimals: true })}</td>
                          <td className={td}>{inr(r.cgst + r.sgst + r.igst, { decimals: true })}</td>
                          <td className={td}>{inr(r.total, { decimals: true })}</td>
                        </tr>
                      ))}
                      {data.gstr1.cdnr.length === 0 && <EmptyRow cols={6} />}
                    </tbody>
                  </>
                )}
                {tab === 'hsn' && (
                  <>
                    <thead>
                      <tr className="mono text-[10px] uppercase text-slate-500 border-b border-[var(--line)]">
                        <th className="p-2.5 text-left">HSN</th>
                        <th className="p-2.5 text-left">Description</th>
                        <th className={th}>Qty</th>
                        <th className={th}>Rate</th>
                        <th className={th}>Taxable</th>
                        <th className={th}>Tax</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {data.gstr1.hsn.map((h) => (
                        <tr key={`${h.hsn}-${h.rate}`}>
                          <td className={`p-2.5 mono ${h.hsn === 'MISSING' ? 'text-rose-700 font-semibold' : ''}`}>{h.hsn}</td>
                          <td className="p-2.5">{h.description}</td>
                          <td className={td}>{h.qty} {h.uqc}</td>
                          <td className={td}>{h.rate}%</td>
                          <td className={td}>{inr(h.taxable, { decimals: true })}</td>
                          <td className={td}>{inr(h.cgst + h.sgst + h.igst, { decimals: true })}</td>
                        </tr>
                      ))}
                      {data.gstr1.hsn.length === 0 && <EmptyRow cols={6} />}
                    </tbody>
                  </>
                )}
              </table>
            </div>
          </Panel>

          <Panel title="E-way bill check" right="invoices of ₹50,000 or more">
            <div className="p-4 text-xs">
              {data.ewayBills.length === 0 ? (
                <span className="mono text-slate-400">No invoice this month needs an e-way bill.</span>
              ) : (
                <ul className="space-y-1">
                  {data.ewayBills.map((e) => (
                    <li key={e.invoiceId} className="flex justify-between">
                      <span>
                        <span className="mono font-semibold">{e.invoiceId}</span> · {e.partyName} · {fmtDate(e.date)}
                      </span>
                      <span className="mono">{inr(e.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mono text-[10px] text-slate-400 mt-2">Generate the e-way bill on the government portal before the goods move.</p>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
};

const EmptyRow: React.FC<{ cols: number }> = ({ cols }) => (
  <tr>
    <td colSpan={cols} className="p-6 text-center mono text-slate-400">
      Nothing for this month.
    </td>
  </tr>
);
