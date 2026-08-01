import React, { useState } from 'react';
import { PaymentGateStepper } from './PaymentGateStepper';
import { Search, Filter, ShieldAlert, Eye } from 'lucide-react';

export const OrdersView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'all' | 'cleared' | 'held' | 'blocked'>('all');
  const [search, setSearch] = useState('');

  const [orders] = useState([
    { id: 'PO-2214', retailer: 'Sri Krishna Stores', mode: 'Credit Limit (Cap ₹50k)', amt: 12400, status: 'approved' as const },
    { id: 'PO-2215', retailer: 'New Milan Traders', mode: 'Prepaid-Only', amt: 8150, status: 'held' as const, holdReason: 'Prepaid terms: Awaiting payment confirmation' },
    { id: 'PO-2216', retailer: 'Raghav Agencies', mode: 'Credit Limit (Cap ₹30k)', amt: 21000, status: 'held' as const, holdReason: 'Credit Limit Exceeded (Limit: ₹30,000, Current: ₹42,500)' },
    { id: 'PO-2217', retailer: 'Venkatesh Enterprises', mode: 'Credit Limit (Cap ₹100k)', amt: 34600, status: 'approved' as const },
    { id: 'PO-2218', retailer: 'Annapurna Bazaar', mode: 'Cash on Delivery', amt: 6300, status: 'placed' as const },
    { id: 'PO-2219', retailer: 'Ferozepur General Store', mode: 'Prepaid-Only', amt: 9800, status: 'held' as const, holdReason: 'Exception Requested: Pending Manager Review' },
  ]);

  const filteredOrders = orders.filter(o => {
    const matchSearch = o.id.toLowerCase().includes(search.toLowerCase()) || o.retailer.toLowerCase().includes(search.toLowerCase());
    if (!matchSearch) return false;
    if (activeTab === 'cleared') return o.status === 'approved';
    if (activeTab === 'held') return o.status === 'held';
    if (activeTab === 'blocked') return o.status === 'held' && o.holdReason?.includes('Credit Limit');
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header controls & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 bg-white p-1 border border-[var(--line)] rounded-sm">
          {(['all', 'cleared', 'held', 'blocked'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 mono text-xs uppercase font-medium rounded-sm transition-colors ${
                activeTab === tab
                  ? 'bg-[var(--ink)] text-white'
                  : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
              }`}
            >
              {tab} ({tab === 'all' ? orders.length : orders.filter(o => {
                if (tab === 'cleared') return o.status === 'approved';
                if (tab === 'held') return o.status === 'held';
                return o.status === 'held' && o.holdReason?.includes('Credit Limit');
              }).length})
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search order ID or retailer..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-[var(--line)] rounded-sm focus:outline-none focus:border-[var(--slate)]"
          />
        </div>
      </div>

      {/* Orders Table Panel */}
      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">Order ID</th>
                <th className="p-3.5">Retailer</th>
                <th className="p-3.5">Total Amount</th>
                <th className="p-3.5">Payment-Gate Stepper</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              {filteredOrders.map(o => (
                <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3.5 mono font-semibold">{o.id}</td>
                  <td className="p-3.5">
                    <div className="font-medium">{o.retailer}</div>
                    <div className="mono text-[10px] text-slate-500">{o.mode}</div>
                  </td>
                  <td className="p-3.5 mono font-semibold">₹{o.amt.toLocaleString()}</td>
                  <td className="p-3.5">
                    <PaymentGateStepper status={o.status} holdReason={o.holdReason} />
                  </td>
                  <td className="p-3.5 text-right">
                    <span className={`badge ${o.status === 'approved' ? 'good' : o.status === 'held' ? 'warn' : 'slate'}`}>
                      {o.status === 'approved' ? 'CLEARED' : o.status === 'held' ? 'HELD' : 'PLACED'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
