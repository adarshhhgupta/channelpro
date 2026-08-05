import React from 'react';
import { useDistributor } from '../context/DistributorContext';
import { ClipboardCheck, CheckCircle2, Truck } from 'lucide-react';

export const GoodsReceiptView: React.FC = () => {
  const { pos, findProduct, receivePO } = useDistributor();

  return (
    <div className="space-y-6">
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <ClipboardCheck size={16} className="text-[var(--slate)]" />
            <h2 className="display text-sm font-semibold">Incoming Manufacturer Purchase Orders (Goods Receipt)</h2>
          </div>
          <span className="mono text-xs text-slate-500">{pos.length} total PO(s)</span>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          Auto-drafted whenever a product's stock crosses its reorder point. Confirming receipt adds the quantity straight into warehouse inventory and logs a signed ledger movement.
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">PO ID</th>
                <th className="p-3.5">Manufacturer</th>
                <th className="p-3.5">Product SKU</th>
                <th className="p-3.5 text-right">Ordered Qty</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {pos.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400 mono">
                    No manufacturer purchase orders in flight.
                  </td>
                </tr>
              ) : (
                pos.map(po => {
                  const product = findProduct(po.sku);
                  return (
                    <tr key={po.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3.5 mono font-semibold">{po.id}</td>
                      <td className="p-3.5 font-medium">{po.manufacturer}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{product?.name}</div>
                        <div className="mono text-[10px] text-slate-500">{po.sku}</div>
                      </td>
                      <td className="p-3.5 text-right mono font-bold text-sm">{po.orderedQty}</td>
                      <td className="p-3.5">
                        <span className={`badge ${po.status === 'received' ? 'good' : po.status === 'arrived' ? 'warn' : 'slate'}`}>
                          {po.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3.5 text-right">
                        {po.status !== 'received' ? (
                          <button
                            onClick={() => receivePO(po.id)}
                            className="px-3 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 size={13} />
                            Receive & Verify Goods
                          </button>
                        ) : (
                          <span className="mono text-[11px] text-emerald-700 font-semibold">
                            ✓ In Stock
                          </span>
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
