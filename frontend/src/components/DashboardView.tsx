import React from 'react';
import { useDistributor } from '../context/DistributorContext';
import { TiltCard } from './TiltCard';
import { BooksDashboardStrip } from './books/BooksDashboardStrip';
import { ShoppingBag, Truck, Package, AlertTriangle, ArrowRight } from 'lucide-react';

interface Props {
  onNavigate: (view: string) => void;
}

export const DashboardView: React.FC<Props> = ({ onNavigate }) => {
  const { orders, products, returns, exceptions, findRetailer, findProduct } = useDistributor();

  const pendingOrdersCount = orders.filter(o => o.status === 'held' || o.status === 'blocked').length;
  const unassignedCount = orders.filter(o => o.status === 'cleared').length;
  const stockValue = products.reduce((acc, p) => acc + p.onHand * p.price, 0);
  const openReturnsCount = returns.filter(r => r.status === 'reported' || r.status === 'verified').length;
  const pendingExceptionsCount = exceptions.filter(e => e.status === 'pending').length;

  const reorderProducts = products.filter(p => p.onHand <= p.reorder);

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <TiltCard className="panel-card p-4 space-y-1 h-full cursor-pointer" role="button" tabIndex={0} title="Open the details" onClick={() => onNavigate('orders')} onKeyDown={(e) => e.key === 'Enter' && onNavigate('orders')}>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Orders</span>
            <ShoppingBag size={15} className="text-[var(--amber)]" />
          </div>
          <div className="display text-2xl font-bold">{pendingOrdersCount}</div>
          <div className="mono text-[11px] text-amber-700">Held or Blocked by Payment Gate</div>
        </TiltCard>

        <TiltCard className="panel-card p-4 space-y-1 h-full cursor-pointer" role="button" tabIndex={0} title="Open the details" onClick={() => onNavigate('deliveries')} onKeyDown={(e) => e.key === 'Enter' && onNavigate('deliveries')}>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Awaiting Delivery</span>
            <Truck size={15} className="text-[var(--slate)]" />
          </div>
          <div className="display text-2xl font-bold">{unassignedCount}</div>
          <div className="mono text-[11px] text-slate-600">Cleared & Ready to Assign</div>
        </TiltCard>

        <TiltCard className="panel-card p-4 space-y-1 h-full cursor-pointer" role="button" tabIndex={0} title="Open the details" onClick={() => onNavigate('stock_ledger')} onKeyDown={(e) => e.key === 'Enter' && onNavigate('stock_ledger')}>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Stock Value on Hand</span>
            <Package size={15} className="text-[var(--green)]" />
          </div>
          <div className="display text-2xl font-bold">₹{stockValue.toLocaleString('en-IN')}</div>
          <div className="mono text-[11px] text-emerald-700">{products.length} Active SKUs</div>
        </TiltCard>

        <TiltCard className="panel-card p-4 space-y-1 h-full cursor-pointer" role="button" tabIndex={0} title="Open the details" onClick={() => onNavigate('returns')} onKeyDown={(e) => e.key === 'Enter' && onNavigate('returns')}>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Open Damage Returns</span>
            <AlertTriangle size={15} className="text-[var(--red)]" />
          </div>
          <div className="display text-2xl font-bold">{openReturnsCount}</div>
          <div className="mono text-[11px] text-rose-700">RMA Items Awaiting Action</div>
        </TiltCard>
      </div>

      <BooksDashboardStrip onNavigate={onNavigate} />

      {/* Main Grid: Recent Orders & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Orders (2 cols) */}
        <div className="lg:col-span-2 panel-card overflow-hidden">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold">Recent Orders</h2>
            <button
              onClick={() => onNavigate('orders')}
              className="mono text-xs text-slate-600 hover:text-black flex items-center gap-1"
            >
              View all orders <ArrowRight size={13} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3">Order</th>
                  <th className="p-3">Retailer</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-400 mono">
                      No orders placed yet. Go to Orders tab to place a new order.
                    </td>
                  </tr>
                ) : (
                  orders.slice(0, 6).map(o => {
                    const r = findRetailer(o.retailerId);
                    return (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="p-3 mono font-semibold">{o.id}</td>
                        <td className="p-3 font-medium">{r?.name}</td>
                        <td className="p-3 text-right mono font-semibold">₹{o.amount.toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right">
                          <span className={`badge ${o.status === 'cleared' || o.status === 'delivered' ? 'good' : o.status === 'held' ? 'warn' : o.status === 'blocked' ? 'bad' : 'slate'}`}>
                            {o.status.toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Panel: Reorder & Exception Alerts */}
        <div className="space-y-6">
          {/* Reorder Alerts */}
          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <h2 className="display text-sm font-semibold">Products to Reorder</h2>
            </div>
            <div className="divide-y divide-[var(--line)] text-xs">
              {reorderProducts.length === 0 ? (
                <div className="p-4 text-center text-slate-400 mono">
                  All stock levels healthy.
                </div>
              ) : (
                reorderProducts.map(p => (
                  <div key={p.sku} className="p-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="mono text-[10px] text-slate-500">{p.sku}</div>
                    </div>
                    <div className="text-right">
                      <div className="mono font-bold text-rose-700">{p.onHand} left</div>
                      <div className="mono text-[10px] text-slate-500">Reorder at {p.reorder}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Exception Alerts */}
          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <h2 className="display text-sm font-semibold">Exception Override Requests</h2>
              <span className="badge warn">{pendingExceptionsCount} pending</span>
            </div>
            <div className="p-3 text-xs">
              {pendingExceptionsCount === 0 ? (
                <div className="text-slate-400 mono text-center py-2">No pending exception overrides.</div>
              ) : (
                <button
                  onClick={() => onNavigate('exceptions')}
                  className="w-full py-2 bg-[var(--ink)] text-white mono text-xs rounded-sm hover:bg-slate-800"
                >
                  Review {pendingExceptionsCount} Pending Request(s) →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
