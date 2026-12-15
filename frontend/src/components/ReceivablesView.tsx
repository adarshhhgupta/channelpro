import React, { useEffect, useState } from 'react';
import { BellRing, Copy, MessageCircle, RefreshCw } from 'lucide-react';
import { useDistributor } from '../context/DistributorContext';
import { api, ApiReceivableInvoice, ApiReceivables, ApiReminder } from '../lib/api';
import { demoReceivables } from '../lib/demoInsights';
import { AGEING_BUCKET_LABELS, AgeingBucket } from '../lib/insights.engine';

const BUCKETS: AgeingBucket[] = ['not_due', '1_30', '31_60', '61_90', '90_plus'];
const BUCKET_COLORS: Record<AgeingBucket, string> = {
  not_due: '#46637A',
  '1_30': '#7C9A6B',
  '31_60': '#C9A15C',
  '61_90': '#C2410C',
  '90_plus': '#9F1239',
};

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export const ReceivablesView: React.FC = () => {
  const { retailers, invoices, dataMode, showToast } = useDistributor();
  const [report, setReport] = useState<ApiReceivables | null>(null);
  const [log, setLog] = useState<ApiReminder[]>([]);
  const [preview, setPreview] = useState<ApiReceivableInvoice | null>(null);

  const load = async () => {
    if (dataMode !== 'live') {
      setReport(demoReceivables(retailers, invoices));
      return;
    }
    try {
      const [r, l] = await Promise.all([api.getReceivables(), api.getReminders()]);
      setReport(r);
      setLog(l.reminders);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load receivables');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataMode, invoices, retailers]);

  const send = async (inv: ApiReceivableInvoice) => {
    try {
      if (dataMode === 'live') {
        const res = await api.sendReminder(inv.id);
        setLog((prev) => [res.reminder, ...prev]);
      } else {
        setLog((prev) => [
          {
            id: `REM-${prev.length + 1}`,
            invoiceId: inv.id,
            retailerId: inv.retailerId,
            retailerName: inv.retailerName,
            to: '+91 98450 ·····',
            channel: 'whatsapp-simulated',
            tier: inv.reminderTier,
            message: inv.reminderPreview || '',
            upiLink: inv.upiLink,
            sentAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
      showToast(`Reminder for ${inv.id} logged (simulated WhatsApp)`);
      setPreview(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reminder failed');
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${what} copied`);
    } catch {
      showToast('Copy is not available in this browser');
    }
  };

  if (!report) return <div className="p-10 text-center mono text-xs text-slate-400">Loading receivables…</div>;

  const overdue = report.totalOutstanding - report.totals.not_due;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="display font-semibold text-lg">Receivables & Reminders</h2>
          <p className="mono text-xs text-slate-500">Ageing by days past due · reminders escalate gentle → firm → final</p>
        </div>
        <button
          onClick={() => void load()}
          className="px-3 py-1.5 border border-[var(--line)] rounded-sm mono text-xs hover:bg-slate-100 inline-flex items-center gap-1.5 self-start"
        >
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {report.upiDemo && (
        <div className="border border-[#FDE68A] bg-[#FFFBEB] text-[#78350F] rounded-sm px-3 py-2 mono text-[11px]">
          Demo payments: UPI links point to a placeholder payee and WhatsApp sends are simulated. Set UPI_PAYEE_VPA on the backend to collect real payments.
        </div>
      )}

      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Outstanding {inr(report.totalOutstanding)}</span>
          <span className="mono text-xs text-rose-700 font-semibold">{inr(overdue)} overdue</span>
        </div>
        <div className="p-4 space-y-3">
          <div className="flex h-4 w-full rounded-sm overflow-hidden bg-slate-100">
            {BUCKETS.map((b) =>
              report.totals[b] > 0 ? (
                <div
                  key={b}
                  style={{ width: `${(report.totals[b] / Math.max(1, report.totalOutstanding)) * 100}%`, background: BUCKET_COLORS[b] }}
                  title={`${AGEING_BUCKET_LABELS[b]}: ${inr(report.totals[b])}`}
                />
              ) : null
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {BUCKETS.map((b) => (
              <div key={b} className="border border-[var(--line)] rounded-sm p-2.5">
                <div className="flex items-center gap-1.5 mono text-[10px] uppercase text-slate-500">
                  <span className="w-2 h-2 rounded-sm" style={{ background: BUCKET_COLORS[b] }} />
                  {AGEING_BUCKET_LABELS[b]}
                </div>
                <div className="mono text-sm font-bold mt-0.5">{inr(report.totals[b])}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm">Open invoices</span>
            <span className="mono text-xs text-slate-500">oldest first</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3">Invoice</th>
                  <th className="p-3">Retailer</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Past due</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {report.invoices.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center mono text-slate-400">Nothing outstanding.</td>
                  </tr>
                )}
                {report.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="p-3 mono font-semibold">{inv.id}</td>
                    <td className="p-3">{inv.retailerName}</td>
                    <td className="p-3 text-right mono font-semibold">{inr(inv.amount)}</td>
                    <td className="p-3 text-right mono">
                      <span style={{ color: BUCKET_COLORS[inv.bucket] }} className="font-semibold">
                        {inv.daysPastDue > 0 ? `${inv.daysPastDue}d` : `due in ${-inv.daysPastDue}d`}
                      </span>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => void copy(inv.upiLink, 'UPI link')}
                        className="px-2 py-1 border border-[var(--line)] rounded-sm mono text-[10.5px] hover:bg-slate-100 inline-flex items-center gap-1"
                        title={inv.upiLink}
                      >
                        <Copy size={11} /> UPI
                      </button>
                      {inv.reminderPreview ? (
                        <button
                          onClick={() => setPreview(inv)}
                          className={`px-2 py-1 rounded-sm mono text-[10.5px] text-white inline-flex items-center gap-1 ${
                            inv.reminderTier === 'final' ? 'bg-rose-700' : inv.reminderTier === 'firm' ? 'bg-[#B45309]' : 'bg-[var(--ink)]'
                          }`}
                        >
                          <BellRing size={11} /> {inv.reminderTier}
                        </button>
                      ) : (
                        <span className="mono text-[10.5px] text-slate-400">not due</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <span className="display font-semibold text-sm">By retailer</span>
            </div>
            <div className="divide-y divide-[var(--line)]">
              {report.byRetailer.map((r) => (
                <div key={r.retailerId} className="p-3 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold">{r.retailerName}</span>
                    <span className="mono font-bold">{inr(r.total)}</span>
                  </div>
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-100">
                    {BUCKETS.map((b) =>
                      r.buckets[b] > 0 ? (
                        <div key={b} style={{ width: `${(r.buckets[b] / r.total) * 100}%`, background: BUCKET_COLORS[b] }} />
                      ) : null
                    )}
                  </div>
                  <div className="mono text-[10.5px] text-slate-500">
                    {r.oldestDaysPastDue > 0 ? `oldest ${r.oldestDaysPastDue} days overdue` : 'nothing overdue'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <span className="display font-semibold text-sm">Reminder log</span>
              <span className="mono text-xs text-slate-500">{log.length}</span>
            </div>
            <div className="divide-y divide-[var(--line)] max-h-72 overflow-y-auto">
              {log.length === 0 && <div className="p-4 mono text-[11px] text-slate-400">No reminders sent yet.</div>}
              {log.map((l) => (
                <div key={l.id} className="p-3 text-xs space-y-0.5">
                  <div className="flex justify-between mono text-[10.5px] text-slate-500">
                    <span>{l.invoiceId} · {l.tier}</span>
                    <span>{new Date(l.sentAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="font-medium">{l.retailerName}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-sm max-w-md w-full shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <span className="display font-semibold text-sm inline-flex items-center gap-2">
                <MessageCircle size={14} /> WhatsApp reminder preview
              </span>
              <span className="mono text-[10px] uppercase text-slate-500">{preview.reminderTier}</span>
            </div>
            <div className="p-4 space-y-3">
              <div className="bg-[#E7F6E7] rounded-md p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">{preview.reminderPreview}</div>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => void copy(preview.reminderPreview || '', 'Message')}
                  className="px-3 py-1.5 border border-[var(--line)] rounded-sm mono text-xs hover:bg-slate-100"
                >
                  Copy text
                </button>
                <button onClick={() => void send(preview)} className="px-3 py-1.5 bg-emerald-700 text-white rounded-sm mono text-xs">
                  Send (simulated)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
