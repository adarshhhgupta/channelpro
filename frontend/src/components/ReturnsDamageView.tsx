import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { AlertCircle, PackageCheck, Truck } from 'lucide-react';

export const ReturnsDamageView: React.FC = () => {
  const { retailers, products, returns, returnBatches, findRetailer, findProduct, logReturn, verifyReturn, batchReturns, shipBatch } = useDistributor();

  const [retailerId, setRetailerId] = useState(retailers[0]?.id || '');
  const [sku, setSku] = useState(products[0]?.sku || '');
  const [qty, setQty] = useState(4);
  const [reason, setReason] = useState('Packaging damage');

  const handleLogReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (qty > 0) {
      logReturn(retailerId, sku, qty, reason);
    }
  };

  const manufacturers = Array.from(new Set(products.map(p => p.manufacturer)));

  return (
    <div className="space-y-6">
      {/* Log Damage Return Form */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-[var(--red)]" />
            <h2 className="display text-sm font-semibold">Log Damage Return from Retailer</h2>
          </div>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          Retailer reports damaged goods $\rightarrow$ Warehouse verifies damage $\rightarrow$ Verified returns get batched per manufacturer for credit notes.
        </div>
        <form onSubmit={handleLogReturn} className="p-4 bg-[#FCFCFA] flex flex-wrap items-end gap-3 border-b border-[var(--line)]">
          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Retailer</label>
            <select
              value={retailerId}
              onChange={e => setRetailerId(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
            >
              {retailers.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Product</label>
            <select
              value={sku}
              onChange={e => setSku(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
            >
              {products.map(p => (
                <option key={p.sku} value={p.sku}>{p.name} ({p.sku})</option>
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
              className="w-16 px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Reason</label>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-56 px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
              placeholder="Damage reason..."
            />
          </div>

          <button
            type="submit"
            className="px-4 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
          >
            Log Damage Return →
          </button>
        </form>
      </div>

      {/* Main Grid: Return Requests & Batches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Return Requests Table */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold">Return Requests</h2>
            <span className="mono text-xs text-slate-500">{returns.length} total</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3">ID</th>
                  <th className="p-3">Product / Retailer</th>
                  <th className="p-3 text-right">Qty</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {returns.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400 mono">
                      No damaged return requests logged yet.
                    </td>
                  </tr>
                ) : (
                  returns.map(r => {
                    const ret = findRetailer(r.retailerId);
                    const prod = findProduct(r.sku);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="p-3 mono font-semibold">{r.id}</td>
                        <td className="p-3">
                          <div className="font-medium">{prod?.name}</div>
                          <div className="mono text-[10px] text-slate-500">{ret?.name} · {r.reason}</div>
                        </td>
                        <td className="p-3 text-right mono font-semibold">{r.qty}</td>
                        <td className="p-3">
                          <span className={`badge ${r.status === 'verified' || r.status === 'batched' || r.status === 'shipped' ? 'good' : 'warn'}`}>
                            {r.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          {r.status === 'reported' && (
                            <button
                              onClick={() => verifyReturn(r.id)}
                              className="px-2.5 py-1 bg-slate-800 text-white text-[10.5px] mono rounded-sm hover:bg-slate-900"
                            >
                              Verify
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

        {/* Batches to Manufacturer */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold">Manufacturer Return Batches</h2>
            <div className="flex gap-2">
              {manufacturers.map(m => (
                <button
                  key={m}
                  onClick={() => batchReturns(m)}
                  className="px-2 py-1 border border-[var(--line)] text-[10px] mono rounded-sm hover:bg-slate-100"
                >
                  Batch {m.split(' ')[0]} →
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {returnBatches.length === 0 ? (
              <div className="p-6 text-center text-slate-400 mono text-xs">
                No manufacturer return batches created yet.
              </div>
            ) : (
              returnBatches.map(b => (
                <div key={b.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="font-semibold mono">{b.id} · {b.manufacturer}</div>
                    <span className={`badge ${b.status === 'shipped' ? 'good' : 'slate'}`}>
                      {b.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <div>{b.returnIds.length} return items grouped</div>
                    <div className="mono font-bold text-slate-900">Credit: ₹{b.creditAmount.toLocaleString('en-IN')}</div>
                  </div>
                  {b.status === 'open' && (
                    <button
                      onClick={() => shipBatch(b.id)}
                      className="w-full mt-2 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 flex items-center justify-center gap-1.5"
                    >
                      <Truck size={13} />
                      Ship Batch for Manufacturer Credit Note
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
