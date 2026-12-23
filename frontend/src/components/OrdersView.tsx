import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { PaymentGateStepper } from './PaymentGateStepper';
import { Search, PlusCircle, AlertTriangle } from 'lucide-react';

export const OrdersView: React.FC = () => {
  const { retailers, products, orders, exceptions, findRetailer, findProduct, placeOrder, requestException } = useDistributor();

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [retailerId, setRetailerId] = useState(retailers[0]?.id || '');
  const [sku, setSku] = useState(products[0]?.sku || '');
  const [qty, setQty] = useState(10);

  const handlePlaceOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (qty > 0) {
      placeOrder(retailerId, sku, qty);
    }
  };

  const handleRequestEx = (orderId: string) => {
    const reason = window.prompt('Reason for requesting an exception override (required):', 'Long-standing retailer — payment initiated');
    if (reason && reason.trim()) {
      requestException(orderId, reason.trim());
    }
  };

  const filteredOrders = orders.filter(o => {
    const r = findRetailer(o.retailerId);
    const matchSearch = o.id.toLowerCase().includes(search.toLowerCase()) || r?.name.toLowerCase().includes(search.toLowerCase());
    if (!matchSearch) return false;
    if (activeFilter === 'cleared') return o.status === 'cleared';
    if (activeFilter === 'held') return o.status === 'held';
    if (activeFilter === 'blocked') return o.status === 'blocked';
    if (activeFilter === 'dispatched') return o.status === 'dispatched';
    if (activeFilter === 'delivered') return o.status === 'delivered';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Simulate New Order Submission Form */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <PlusCircle size={16} className="text-[var(--slate)]" />
            <h2 className="display text-sm font-semibold">Simulate New Order Submission</h2>
          </div>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          Simulates a retailer submitting an order. Submitting runs the payment/credit gate engine live.
        </div>

        <form onSubmit={handlePlaceOrder} className="p-4 bg-[#FCFCFA] flex flex-wrap items-end gap-3 border-b border-[var(--line)]">
          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Retailer</label>
            <select
              value={retailerId}
              onChange={e => setRetailerId(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
            >
              {retailers.map(r => (
                <option key={r.id} value={r.id}>{r.name} ({r.mode.toUpperCase()})</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Product SKU</label>
            <select
              value={sku}
              onChange={e => setSku(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
            >
              {products.map(p => (
                <option key={p.sku} value={p.sku}>{p.name} (₹{p.price})</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Qty</label>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={e => setQty(parseInt(e.target.value, 10) || 1)}
              className="w-20 px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
          >
            Submit Order → Run Gate Check
          </button>
        </form>
      </div>

      {/* Orders Filter & Table */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 border border-[var(--line)] rounded-sm">
            {(['all', 'cleared', 'held', 'blocked', 'dispatched', 'delivered'] as const).map(f => (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                className={`px-2.5 py-1 mono text-[11px] uppercase font-medium rounded-sm transition-colors ${
                  activeFilter === f
                    ? 'bg-[var(--ink)] text-white'
                    : 'text-slate-600 hover:text-black'
                }`}
              >
                {f} ({f === 'all' ? orders.length : orders.filter(o => o.status === f).length})
              </button>
            ))}
          </div>

          <div className="relative w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search ID or retailer..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1 text-xs border border-[var(--line)] rounded-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">Order</th>
                <th className="p-3.5">Retailer</th>
                <th className="p-3.5 text-right">Amount</th>
                <th className="p-3.5">Payment-Gate Stepper</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400 mono">
                    No orders matching current filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map(o => {
                  const r = findRetailer(o.retailerId);
                  const p = findProduct(o.sku);
                  const stepperStatus = o.status === 'cleared' || o.status === 'dispatched' || o.status === 'delivered'
                    ? 'approved'
                    : o.status === 'held'
                    ? 'held'
                    : 'placed';

                  return (
                    <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3.5 mono font-semibold">{o.id}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{r?.name}</div>
                        <div className="mono text-[10px] text-slate-500">
                          {p?.name} x {o.qty} · {r?.mode.toUpperCase()}
                        </div>
                      </td>
                      <td className="p-3.5 text-right mono font-semibold">₹{o.amount.toLocaleString('en-IN')}</td>
                      <td className="p-3.5">
                        <PaymentGateStepper status={stepperStatus} holdReason={o.heldReason || undefined} />
                      </td>
                      <td className="p-3.5">
                        <span className={`badge ${o.status === 'cleared' || o.status === 'delivered' ? 'good' : o.status === 'held' ? 'warn' : o.status === 'blocked' ? 'bad' : 'info'}`}>
                          {o.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3.5 text-right">
                        {o.status === 'blocked' && exceptions.some((e) => e.orderId === o.id && e.status === 'pending') && <span className="badge warn">Requested</span>}
                        {o.status === 'blocked' && !exceptions.some((e) => e.orderId === o.id && e.status === 'pending') && (
                          <button
                            onClick={() => handleRequestEx(o.id)}
                            className="px-2 py-1 border border-amber-600 text-amber-700 text-[10.5px] mono rounded-sm hover:bg-amber-50 inline-flex items-center gap-1"
                          >
                            <AlertTriangle size={11} />
                            Request Exception
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
