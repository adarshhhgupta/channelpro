import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { InvoiceModal } from './InvoiceModal';
import { CreditCard, FileText, CheckCircle } from 'lucide-react';

export const BillingView: React.FC = () => {
  const { invoices, retailers, findRetailer, payInvoice } = useDistributor();
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);

  const activeInvoice = invoices.find(i => i.id === activeInvoiceId) || null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Invoices Table (2 cols) */}
        <div className="lg:col-span-2 panel-card overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-[var(--slate)]" />
              <h2 className="display text-sm font-semibold">Generated Tax Invoices</h2>
            </div>
            <span className="mono text-xs text-slate-500">{invoices.length} invoice(s)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3.5">Invoice ID</th>
                  <th className="p-3.5">Retailer</th>
                  <th className="p-3.5 text-right">Amount</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400 mono">
                      No invoices created yet. Orders placed generate invoices automatically.
                    </td>
                  </tr>
                ) : (
                  invoices.map(inv => {
                    const r = findRetailer(inv.retailerId);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3.5 mono font-semibold">{inv.id}</td>
                        <td className="p-3.5 font-medium">{r?.name}</td>
                        <td className="p-3.5 text-right mono font-semibold">₹{inv.amount.toLocaleString('en-IN')}</td>
                        <td className="p-3.5">
                          <span className={`badge ${inv.status === 'paid' ? 'good' : 'warn'}`}>
                            {inv.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3.5 text-right space-x-2">
                          {inv.status === 'unpaid' && (
                            <button
                              onClick={() => payInvoice(inv.id)}
                              className="px-2 py-1 bg-emerald-700 text-white text-[10.5px] mono rounded-sm hover:bg-emerald-800 inline-flex items-center gap-1"
                            >
                              <CheckCircle size={11} />
                              Mark Paid
                            </button>
                          )}
                          <button
                            onClick={() => setActiveInvoiceId(inv.id)}
                            className="px-2 py-1 border border-[var(--line)] text-[10.5px] mono rounded-sm hover:bg-slate-100 inline-flex items-center gap-1"
                          >
                            <FileText size={11} />
                            View / PDF
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Retailer Credit Ledger Side Card */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold">Retailer Credit Ledger</h2>
          </div>
          <div className="divide-y divide-[var(--line)] text-xs">
            {retailers.map(r => {
              const utilPercent = r.creditLimit > 0 ? Math.min(100, Math.round((r.outstanding / r.creditLimit) * 100)) : 0;
              return (
                <div key={r.id} className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{r.name}</span>
                    <span className="mono text-[10px] uppercase text-slate-500">{r.mode}</span>
                  </div>
                  {r.mode === 'credit' ? (
                    <>
                      <div className="flex justify-between mono text-[11px]">
                        <span className="text-slate-500">Outstanding: ₹{r.outstanding.toLocaleString('en-IN')}</span>
                        <span className="text-slate-500">Limit: ₹{r.creditLimit.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${utilPercent > 80 ? 'bg-rose-600' : utilPercent > 50 ? 'bg-amber-600' : 'bg-emerald-600'}`}
                          style={{ width: `${utilPercent}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="mono text-[11px] text-slate-400">N/A ({r.mode.toUpperCase()})</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoiceId(null)} />
    </div>
  );
};
