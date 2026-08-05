import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { BookOpen, PlusCircle, ArrowDownRight, ArrowUpRight } from 'lucide-react';

export const StockLedgerView: React.FC = () => {
  const { products, movements, selectedLedgerSku, setSelectedLedgerSku, addStockManually } = useDistributor();

  const [sku, setSku] = useState(products[0]?.sku || '');
  const [qty, setQty] = useState(50);
  const [note, setNote] = useState('Manual stock correction');

  const handleAddStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (qty > 0) {
      addStockManually(sku, qty, note);
    }
  };

  const selectedProduct = products.find(p => p.sku === selectedLedgerSku) || products[0];
  const skuMovements = movements.filter(m => m.sku === selectedLedgerSku);

  const totalIn = skuMovements.filter(m => m.type === 'in').reduce((acc, m) => acc + m.delta, 0);
  const totalOut = skuMovements.filter(m => m.type === 'out').reduce((acc, m) => acc + m.delta, 0);

  return (
    <div className="space-y-6">
      {/* Add Manual Stock Form */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <PlusCircle size={16} className="text-[var(--slate)]" />
            <h2 className="display text-sm font-semibold">Add Manual Stock to Inventory</h2>
          </div>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          For inventory adjustments outside manufacturer POs (manual additions, corrections, initial stock).
        </div>

        <form onSubmit={handleAddStock} className="p-4 bg-[#FCFCFA] flex flex-wrap items-end gap-3 border-b border-[var(--line)]">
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
              className="w-20 px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="mono text-[10px] uppercase text-slate-500 font-semibold block">Note / Reason</label>
            <input
              type="text"
              value={note}
              onChange={e => setNote(e.target.value)}
              className="w-60 px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs focus:outline-none"
              placeholder="Reason for correction..."
            />
          </div>

          <button
            type="submit"
            className="px-4 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
          >
            Add to Inventory →
          </button>
        </form>
      </div>

      {/* Main Grid: All Products Inventory & Per-SKU Movement Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Products Table */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <BookOpen size={15} />
              <h2 className="display text-sm font-semibold">Warehouse Inventory (Click to view Ledger)</h2>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3">SKU / Product</th>
                  <th className="p-3 text-right">On Hand</th>
                  <th className="p-3 text-right">Reorder</th>
                  <th className="p-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {products.map(p => {
                  const isSelected = p.sku === selectedLedgerSku;
                  const isLow = p.onHand <= p.reorder;
                  return (
                    <tr
                      key={p.sku}
                      onClick={() => setSelectedLedgerSku(p.sku)}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-amber-50 font-semibold' : 'hover:bg-slate-50'}`}
                    >
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="mono text-[10px] text-slate-500">{p.sku} · {p.manufacturer}</div>
                      </td>
                      <td className="p-3 text-right mono font-bold text-sm">{p.onHand}</td>
                      <td className="p-3 text-right mono text-slate-500">{p.reorder}</td>
                      <td className="p-3 text-right">
                        <span className={`badge ${isLow ? 'warn' : 'good'}`}>
                          {isLow ? 'REORDER' : 'HEALTHY'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected SKU Ledger */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header flex items-center justify-between">
            <div>
              <h2 className="display text-sm font-semibold">{selectedProduct?.name} Movement Ledger</h2>
              <span className="mono text-[11px] text-slate-500">{selectedLedgerSku}</span>
            </div>
          </div>

          {/* Session Stats */}
          <div className="grid grid-cols-3 border-b border-[var(--line)] bg-[#FCFCFA] p-3 text-center">
            <div>
              <div className="mono text-[10px] text-slate-500 uppercase">Current Balance</div>
              <div className="display font-bold text-lg">{selectedProduct?.onHand}</div>
            </div>
            <div>
              <div className="mono text-[10px] text-emerald-700 uppercase">Session In (+)</div>
              <div className="display font-bold text-lg text-emerald-700">+{totalIn}</div>
            </div>
            <div>
              <div className="mono text-[10px] text-rose-700 uppercase">Session Out (-)</div>
              <div className="display font-bold text-lg text-rose-700">-{totalOut}</div>
            </div>
          </div>

          {/* Movement List */}
          <div className="divide-y divide-[var(--line)] max-h-[380px] overflow-y-auto text-xs">
            {skuMovements.length === 0 ? (
              <div className="p-6 text-center text-slate-400 mono">
                No movements recorded for {selectedProduct?.name} in this session yet.
              </div>
            ) : (
              skuMovements.map(m => (
                <div key={m.id} className="p-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className={`mono font-bold text-[10px] px-2 py-0.5 rounded-sm ${m.type === 'in' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {m.type.toUpperCase()}
                    </span>
                    <div>
                      <div className="font-medium text-slate-800">{m.who}</div>
                      <div className="mono text-[10px] text-slate-400">{m.date}</div>
                    </div>
                  </div>
                  <div className="text-right mono">
                    <div className={`font-bold ${m.type === 'in' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {m.type === 'in' ? `+${m.delta}` : `-${m.delta}`}
                    </div>
                    <div className="text-[10px] text-slate-400">Bal: {m.balance}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
