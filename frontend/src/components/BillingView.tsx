import React from 'react';
import { CreditCard, AlertCircle, CheckCircle, FileText } from 'lucide-react';

export const BillingView: React.FC = () => {
  const invoices = [
    { id: 'INV-8801', orderId: 'PO-2214', retailer: 'Sri Krishna Stores', amount: 12400, bucket: '0-30 days', status: 'paid' },
    { id: 'INV-8790', orderId: 'PO-2217', retailer: 'Venkatesh Enterprises', amount: 34600, bucket: '0-30 days', status: 'pending' },
    { id: 'INV-8750', orderId: 'PO-2200', retailer: 'Raghav Agencies', amount: 21500, bucket: '30-60 days', status: 'overdue' },
    { id: 'INV-8610', orderId: 'PO-2150', retailer: 'Raghav Agencies', amount: 21000, bucket: '60+ days', status: 'bad_debt' },
  ];

  const creditLedger = [
    { id: 'ret_01', name: 'Sri Krishna Stores', mode: 'credit-limit', limit: 50000, outstanding: 12400, status: 'normal' },
    { id: 'ret_02', name: 'New Milan Traders', mode: 'prepaid-only', limit: 0, outstanding: 0, status: 'normal' },
    { id: 'ret_03', name: 'Raghav Agencies', mode: 'credit-limit', limit: 30000, outstanding: 42500, status: 'exceeded' },
    { id: 'ret_04', name: 'Venkatesh Enterprises', mode: 'credit-limit', limit: 100000, outstanding: 34600, status: 'normal' },
    { id: 'ret_05', name: 'Annapurna Bazaar', mode: 'cash-on-delivery', limit: 15000, outstanding: 6300, status: 'normal' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Aging Invoice Ledger */}
      <div className="lg:col-span-6 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Aging Invoice Ledger</span>
          <span className="mono text-xs text-slate-500">Aging Buckets</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3">Invoice</th>
                <th className="p-3">Retailer</th>
                <th className="p-3">Aging Bucket</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              {invoices.map(inv => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="p-3 mono font-semibold">{inv.id}</td>
                  <td className="p-3 font-medium text-slate-800">{inv.retailer}</td>
                  <td className="p-3 mono text-slate-600">{inv.bucket}</td>
                  <td className="p-3 text-right mono font-semibold">₹{inv.amount.toLocaleString()}</td>
                  <td className="p-3 text-right">
                    <span className={`badge ${inv.status === 'paid' ? 'good' : inv.status === 'overdue' ? 'warn' : inv.status === 'bad_debt' ? 'bad' : 'slate'}`}>
                      {inv.status.toUpperCase()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right Column: Retailer Credit Ledger */}
      <div className="lg:col-span-6 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Retailer Credit Standing Ledger</span>
          <span className="mono text-xs text-slate-500">Credit Limit vs Outstanding</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {creditLedger.map(ret => (
            <div key={ret.id} className={`p-4 flex items-center justify-between ${ret.status === 'exceeded' ? 'bg-red-50/50' : 'hover:bg-slate-50'}`}>
              <div>
                <div className="font-semibold text-xs text-slate-900 flex items-center gap-2">
                  <span>{ret.name}</span>
                  {ret.status === 'exceeded' && (
                    <span className="badge bad text-[10px]">LIMIT BREACHED</span>
                  )}
                </div>
                <div className="mono text-[10px] text-slate-500 mt-0.5 uppercase">
                  Terms: {ret.mode} · Limit: ₹{ret.limit.toLocaleString()}
                </div>
              </div>
              <div className="text-right mono">
                <div className={`font-bold text-sm ${ret.status === 'exceeded' ? 'text-[var(--red)]' : 'text-slate-800'}`}>
                  ₹{ret.outstanding.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400">
                  {ret.limit > 0 ? `${Math.round((ret.outstanding / ret.limit) * 100)}% utilized` : 'N/A'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
