import React, { useState } from 'react';
import { Factory, Truck, CheckCircle2, FileText } from 'lucide-react';

export const ManufacturerView: React.FC = () => {
  const [mfgOrders, setMfgOrders] = useState([
    { id: 'PO-MFG-901', distributor: 'ChannelPro Main Hub', sku: 'CH-NICO-4MG', item: 'Nicotex Mint Chewing Gum 4mg', qty: 100, status: 'dispatched', auto: true, est: '2026-08-04' },
    { id: 'PO-MFG-902', distributor: 'ChannelPro Main Hub', sku: 'GC-SOAP-75G', item: 'Cinthol Original Soap 75g', qty: 200, status: 'sent', auto: false, est: '2026-08-06' },
  ]);

  const [rmaBatches, setRmaBatches] = useState([
    { batchId: 'RMA-BATCH-004', itemsCount: 17, totalVal: 4850, mfgName: 'Godrej Consumer Products', status: 'pending_credit' }
  ]);

  const handleUpdateStatus = (id: string, nextStatus: string) => {
    setMfgOrders(prev => prev.map(o => o.id === id ? { ...o, status: nextStatus } : o));
  };

  const handleIssueCreditNote = (batchId: string) => {
    setRmaBatches(prev => prev.map(b => b.batchId === batchId ? { ...b, status: 'credit_issued' } : b));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="display font-semibold text-lg">Manufacturer Dispatch & Credit Reconciliation</h2>
          <p className="mono text-xs text-slate-500">Manufacturer Account: Godrej Consumer Products / Cipla Health</p>
        </div>
        <span className="badge slate mono">MANUFACTURER PORTAL</span>
      </div>

      {/* Incoming Distributor Purchase Orders */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Incoming Distributor Purchase Orders</span>
          <span className="mono text-xs text-slate-500">Auto-Generated ROP Triggers</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {mfgOrders.map(o => (
            <div key={o.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <span className="mono font-bold text-xs text-slate-900">{o.id}</span>
                  {o.auto && (
                    <span className="badge warn text-[10px]">AUTO-ROP TRIGGERED</span>
                  )}
                </div>
                <div className="font-semibold text-xs text-slate-800 mt-0.5">{o.sku} — {o.item}</div>
                <div className="mono text-[11px] text-slate-500">Qty: {o.qty} units · Est. Arrival: {o.est}</div>
              </div>

              <div className="flex items-center gap-2">
                <span className="mono text-xs text-slate-500 mr-2">Status: <strong className="uppercase">{o.status}</strong></span>
                {o.status === 'sent' && (
                  <button
                    onClick={() => handleUpdateStatus(o.id, 'dispatched')}
                    className="px-3 py-1.5 bg-[var(--ink)] text-white rounded-sm text-xs mono font-medium"
                  >
                    MARK_DISPATCHED
                  </button>
                )}
                {o.status === 'dispatched' && (
                  <button
                    onClick={() => handleUpdateStatus(o.id, 'in_transit')}
                    className="px-3 py-1.5 bg-emerald-700 text-white rounded-sm text-xs mono font-medium"
                  >
                    MARK_IN_TRANSIT
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Incoming Damaged Returns (RMA) & Credit Notes */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Incoming Damaged Goods (RMA) Batches</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {rmaBatches.map(b => (
            <div key={b.batchId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50">
              <div>
                <div className="mono font-bold text-xs text-slate-900">{b.batchId}</div>
                <div className="text-xs text-slate-700 font-medium">{b.itemsCount} Verified Damaged Units</div>
                <div className="mono text-xs text-emerald-700 font-semibold mt-0.5">Claim Amount: ₹{b.totalVal.toLocaleString()}</div>
              </div>

              {b.status === 'pending_credit' ? (
                <button
                  onClick={() => handleIssueCreditNote(b.batchId)}
                  className="px-3.5 py-2 bg-[var(--green)] text-white rounded-sm text-xs mono font-medium hover:opacity-90"
                >
                  ISSUE_CREDIT_NOTE_CN-{Math.floor(100 + Math.random()*900)} →
                </button>
              ) : (
                <span className="badge good mono">CREDIT NOTE ISSUED</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
