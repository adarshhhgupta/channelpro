import React, { useState } from 'react';
import { PackageCheck, AlertCircle, Layers, Truck } from 'lucide-react';

export const WarehouseView: React.FC = () => {
  const [allocationStrategy, setAllocationStrategy] = useState<'priority-weighted' | 'pro-rata'>('priority-weighted');

  const stockList = [
    { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g', onHand: 180, rop: 120, ageDays: 15, status: 'healthy', statusLabel: 'Healthy Stock' },
    { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT 400ml', onHand: 45, rop: 80, ageDays: 65, status: 'coupon_live', statusLabel: '12% Coupon Active (65d)' },
    { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple 200ml', onHand: 320, rop: 250, ageDays: 10, status: 'healthy', statusLabel: 'Healthy Stock' },
    { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Gum 4mg', onHand: 25, rop: 40, ageDays: 20, status: 'auto_po', statusLabel: 'Auto-PO Drafted (Below ROP)' },
    { sku: 'DB-HONEY-500G', name: 'Dabur Pure Honey 500g', onHand: 95, rop: 60, ageDays: 5, status: 'healthy', statusLabel: 'Healthy Stock' },
  ];

  // Scarce SKU allocation queue data for CH-NICO-4MG (25 units available, 45 requested)
  const allocationQueue = allocationStrategy === 'priority-weighted' ? [
    { orderId: 'PO-2217', retailer: 'Venkatesh Enterprises (Platinum)', requested: 25, allocated: 25, rate: '100%' },
    { orderId: 'PO-2214', retailer: 'Sri Krishna Stores (Gold)', requested: 10, allocated: 0, rate: '0%' },
    { orderId: 'PO-2216', retailer: 'Raghav Agencies (Bronze)', requested: 10, allocated: 0, rate: '0%' },
  ] : [
    { orderId: 'PO-2217', retailer: 'Venkatesh Enterprises (Platinum)', requested: 25, allocated: 14, rate: '56%' },
    { orderId: 'PO-2214', retailer: 'Sri Krishna Stores (Gold)', requested: 10, allocated: 5, rate: '50%' },
    { orderId: 'PO-2216', retailer: 'Raghav Agencies (Bronze)', requested: 10, allocated: 6, rate: '60%' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Stock Inventory Table */}
      <div className="lg:col-span-7 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Warehouse Inventory & Aging ROP</span>
          <span className="mono text-xs text-slate-500">5 Master SKUs</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3">SKU / Item</th>
                <th className="p-3 text-center">On-Hand</th>
                <th className="p-3 text-center">ROP</th>
                <th className="p-3">Batch Age</th>
                <th className="p-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              {stockList.map(item => (
                <tr key={item.sku} className="hover:bg-slate-50">
                  <td className="p-3">
                    <div className="mono font-semibold text-slate-900">{item.sku}</div>
                    <div className="text-slate-600 text-[11px]">{item.name}</div>
                  </td>
                  <td className="p-3 text-center mono font-bold text-sm">
                    {item.onHand}
                  </td>
                  <td className="p-3 text-center mono text-slate-500">
                    {item.rop}
                  </td>
                  <td className="p-3">
                    <div className="mono text-[11px] text-slate-700">{item.ageDays} days</div>
                    <div className="w-24 bg-slate-100 h-1.5 rounded-full overflow-hidden mt-1">
                      <div
                        className={`h-full ${item.ageDays > 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(100, (item.ageDays / 90) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <span className={`badge ${item.status === 'auto_po' ? 'bad' : item.status === 'coupon_live' ? 'warn' : 'good'}`}>
                      {item.statusLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right Column: Stacked Panels */}
      <div className="lg:col-span-5 space-y-6">
        {/* Scarce Stock Allocation Panel */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm flex items-center gap-1.5">
              <Layers size={15} className="text-slate-600" />
              Scarce Stock Allocation Queue
            </span>
            <div className="flex gap-1 border border-slate-200 rounded p-0.5 bg-slate-50">
              <button
                onClick={() => setAllocationStrategy('priority-weighted')}
                className={`mono text-[10px] px-2 py-0.5 rounded ${allocationStrategy === 'priority-weighted' ? 'bg-[var(--ink)] text-white' : 'text-slate-600'}`}
              >
                Priority
              </button>
              <button
                onClick={() => setAllocationStrategy('pro-rata')}
                className={`mono text-[10px] px-2 py-0.5 rounded ${allocationStrategy === 'pro-rata' ? 'bg-[var(--ink)] text-white' : 'text-slate-600'}`}
              >
                Pro-Rata
              </button>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex justify-between items-center text-xs bg-slate-50 p-2 border border-slate-200 rounded-sm">
              <span className="mono font-semibold text-slate-800">SKU: CH-NICO-4MG</span>
              <span className="mono text-amber-700 font-bold">25 Available vs 45 Requested</span>
            </div>
            <div className="space-y-2">
              {allocationQueue.map(q => (
                <div key={q.orderId} className="flex justify-between items-center text-xs p-2 border-b border-slate-100">
                  <div>
                    <div className="font-medium text-slate-800">{q.retailer}</div>
                    <div className="mono text-[10px] text-slate-500">{q.orderId}</div>
                  </div>
                  <div className="text-right mono">
                    <span className="font-semibold text-emerald-700">{q.allocated}</span> / {q.requested}
                    <span className="text-[10px] text-slate-400 ml-1">({q.rate})</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Returns -> Manufacturer Batch Panel */}
        <div className="panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm flex items-center gap-1.5">
              <Truck size={15} className="text-slate-600" />
              Damaged Returns (RMA) Batching
            </span>
          </div>
          <div className="p-4 space-y-3">
            <div className="p-3 border border-slate-200 bg-slate-50 rounded-sm text-xs space-y-2">
              <div className="flex justify-between font-semibold">
                <span className="mono">Batch ID: RMA-BATCH-004</span>
                <span className="badge good font-mono">17 Items Verified</span>
              </div>
              <p className="text-slate-600">Godrej Consumer Products damaged soap & spray units aggregated for Friday dispatch.</p>
              <div className="flex justify-between items-center pt-2">
                <span className="mono text-xs font-semibold text-slate-800">Total Claim: ₹4,850</span>
                <button className="px-3 py-1 bg-[var(--ink)] text-white rounded-sm text-[11px] mono">
                  SHIP_TO_MFG →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
