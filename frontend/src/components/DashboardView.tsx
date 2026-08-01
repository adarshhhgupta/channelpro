import React, { useState } from 'react';
import { PaymentGateStepper } from './PaymentGateStepper';
import { ArrowUpRight, ArrowDownRight, AlertTriangle, CheckCircle, Clock } from 'lucide-react';

interface Props {
  onNavigate: (view: string) => void;
}

export const DashboardView: React.FC<Props> = ({ onNavigate }) => {
  const [orders, setOrders] = useState([
    { id: 'PO-2218', retailer: 'Annapurna Bazaar', mode: 'COD', amt: 6300, status: 'placed' as const },
    { id: 'PO-2216', retailer: 'Raghav Agencies', mode: 'Credit Limit', amt: 21000, status: 'held' as const, reason: 'Credit Limit Exceeded' },
    { id: 'PO-2215', retailer: 'New Milan Traders', mode: 'Prepaid', amt: 8150, status: 'held' as const, reason: 'Prepaid Awaiting Payment' },
    { id: 'PO-2214', retailer: 'Sri Krishna Stores', mode: 'Credit Limit', amt: 12400, status: 'approved' as const },
  ]);

  const [exceptions, setExceptions] = useState([
    { id: 'EX-401', retailer: 'Raghav Agencies', amt: 21000, reason: '4-year loyal retailer, bank RTGS transfer initiated — TXN998241' }
  ]);

  const handleApproveException = (exId: string) => {
    setExceptions(prev => prev.filter(e => e.id !== exId));
    setOrders(prev => prev.map(o => o.id === 'PO-2216' ? { ...o, status: 'approved', reason: undefined } : o));
  };

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1 */}
        <div className="panel-card p-4">
          <div className="mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)] mb-1">
            Pending Orders
          </div>
          <div className="flex items-baseline justify-between">
            <span className="display font-bold text-2xl">5</span>
            <span className="mono text-xs text-[var(--green)] flex items-center gap-0.5">
              <ArrowUpRight size={14} /> +2 today
            </span>
          </div>
        </div>

        {/* Card 2 */}
        <div className="panel-card p-4">
          <div className="mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)] mb-1">
            Held (Awaiting Pay)
          </div>
          <div className="flex items-baseline justify-between">
            <span className="display font-bold text-2xl text-[var(--amber)]">2</span>
            <span className="mono text-xs text-amber-700 flex items-center gap-0.5">
              ₹29,150 held
            </span>
          </div>
        </div>

        {/* Card 3 */}
        <div className="panel-card p-4">
          <div className="mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)] mb-1">
            Outstanding Receivables
          </div>
          <div className="flex items-baseline justify-between">
            <span className="display font-bold text-2xl">₹95,800</span>
            <span className="mono text-xs text-[var(--red)] flex items-center gap-0.5">
              <ArrowUpRight size={14} /> 22% over limit
            </span>
          </div>
        </div>

        {/* Card 4 */}
        <div className="panel-card p-4">
          <div className="mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)] mb-1">
            This Month Margin
          </div>
          <div className="flex items-baseline justify-between">
            <span className="display font-bold text-2xl text-[var(--green)]">22.06%</span>
            <span className="mono text-xs text-[var(--green)] flex items-center gap-0.5">
              <ArrowUpRight size={14} /> +1.4% vs July
            </span>
          </div>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Recent Orders Table */}
        <div className="lg:col-span-2 panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm">Recent Dispatch Manifest</span>
            <button 
              onClick={() => onNavigate('orders')}
              className="mono text-xs text-[var(--slate)] hover:underline"
            >
              VIEW_ALL_ORDERS →
            </button>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {orders.map(o => (
              <div key={o.id} className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="mono text-xs font-semibold">{o.id}</span>
                    <span className="font-medium text-sm">{o.retailer}</span>
                    <span className="mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                      {o.mode}
                    </span>
                  </div>
                  {o.reason && (
                    <div className="mono text-[11px] text-[var(--red)] mt-1">
                      ⚠️ {o.reason}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <span className="mono font-semibold text-sm">₹{o.amt.toLocaleString()}</span>
                  <PaymentGateStepper status={o.status} holdReason={o.reason} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Stacked Panels */}
        <div className="space-y-6">
          {/* Exception Requests Panel */}
          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <span className="display font-semibold text-sm flex items-center gap-1.5">
                <AlertTriangle size={15} className="text-amber-600" />
                Pending Exceptions ({exceptions.length})
              </span>
              <button onClick={() => onNavigate('exceptions')} className="mono text-[11px] text-[var(--slate)] hover:underline">
                MANAGE
              </button>
            </div>
            <div className="p-4 space-y-3">
              {exceptions.length === 0 ? (
                <div className="mono text-xs text-slate-500 text-center py-4">
                  No pending exception overrides.
                </div>
              ) : (
                exceptions.map(ex => (
                  <div key={ex.id} className="p-3 border border-amber-200 bg-[var(--amber-soft)] rounded-sm space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{ex.retailer}</span>
                      <span className="mono text-amber-800">₹{ex.amt.toLocaleString()}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed italic">
                      "{ex.reason}"
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button 
                        onClick={() => handleApproveException(ex.id)}
                        className="px-2.5 py-1 bg-[var(--green)] text-white rounded-sm text-[11px] mono font-medium hover:opacity-90"
                      >
                        APPROVE_OVERRIDE
                      </button>
                      <button className="px-2.5 py-1 border border-slate-300 rounded-sm text-[11px] mono text-slate-600 hover:bg-slate-100">
                        DECLINE
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Warehouse Alerts Panel */}
          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <span className="display font-semibold text-sm">Warehouse Stock Alerts</span>
            </div>
            <div className="p-4 space-y-3">
              <div className="p-3 border border-red-200 bg-[var(--red-soft)] rounded-sm text-xs space-y-1">
                <div className="flex justify-between font-semibold text-[var(--red)]">
                  <span>Reorder Point Triggered</span>
                  <span className="mono">CH-NICO-4MG</span>
                </div>
                <p className="text-slate-600">Nicotex Gum stock at 25 strips (ROP: 40). Auto-PO drafted to Cipla.</p>
              </div>

              <div className="p-3 border border-amber-200 bg-[var(--amber-soft)] rounded-sm text-xs space-y-1">
                <div className="flex justify-between font-semibold text-amber-800">
                  <span>Aging Stock Coupon Live</span>
                  <span className="mono">GC-HIT-400ML</span>
                </div>
                <p className="text-slate-600">65 days in warehouse. 12% clearance coupon active on retailer catalog.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
