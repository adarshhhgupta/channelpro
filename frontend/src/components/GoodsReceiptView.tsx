import React, { useState } from 'react';
import { ClipboardCheck, AlertTriangle, CheckCircle, Package } from 'lucide-react';

export const GoodsReceiptView: React.FC = () => {
  const [selectedPoId, setSelectedPoId] = useState('gr_1002');
  const [receivedQtyInput, setReceivedQtyInput] = useState(185);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [receipts, setReceipts] = useState([
    { id: 'gr_1002', poId: 'PO-MFG-902', mfg: 'Godrej Consumer Products', sku: 'GC-SOAP-75G', item: 'Cinthol Original Soap 75g', ordered: 200, received: 185, status: 'pending' },
    { id: 'gr_1001', poId: 'PO-MFG-901', mfg: 'Cipla Health Ltd', sku: 'CH-NICO-4MG', item: 'Nicotex Mint Chewing Gum 4mg', ordered: 100, received: 100, status: 'verified' },
    { id: 'gr_1003', poId: 'PO-MFG-903', mfg: 'Dabur India Ltd', sku: 'DB-HONEY-500G', item: 'Dabur 100% Pure Honey 500g', ordered: 150, received: 150, status: 'verified' },
  ]);

  const selected = receipts.find(r => r.id === selectedPoId) || receipts[0];
  const discrepancy = Number(receivedQtyInput) - selected.ordered;

  const handleConfirm = () => {
    setReceipts(prev => prev.map(r => r.id === selected.id ? { ...r, received: Number(receivedQtyInput), status: discrepancy !== 0 ? 'discrepancy_flagged' : 'verified' } : r));
    setSuccessMessage(`Goods Receipt ${selected.poId} confirmed! Physically received ${receivedQtyInput} units. ${discrepancy !== 0 ? `Logged discrepancy of ${discrepancy} units.` : ''} Added IN entry to Stock Ledger.`);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Manufacturer Inbound POs */}
      <div className="lg:col-span-5 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Manufacturer Inbound Dispatches</span>
          <span className="mono text-xs text-slate-500">Inbound POs</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {receipts.map(r => (
            <div
              key={r.id}
              onClick={() => { setSelectedPoId(r.id); setReceivedQtyInput(r.received); }}
              className={`p-4 cursor-pointer transition-colors ${
                selectedPoId === r.id ? 'bg-slate-100 border-l-4 border-l-[var(--slate)]' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="mono font-semibold text-xs text-slate-900">{r.poId}</span>
                <span className={`badge ${r.status === 'verified' ? 'good' : r.status === 'discrepancy_flagged' ? 'bad' : 'warn'}`}>
                  {r.status === 'verified' ? 'VERIFIED' : r.status === 'discrepancy_flagged' ? 'DISCREPANCY' : 'AWAITING COUNT'}
                </span>
              </div>
              <div className="font-medium text-xs text-slate-800 mt-1">{r.mfg}</div>
              <div className="mono text-[11px] text-slate-500 mt-0.5">{r.sku} · Ordered: {r.ordered}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Column: Physical Verification Form */}
      <div className="lg:col-span-7 panel-card overflow-hidden">
        <div className="panel-header">
          <div>
            <span className="display font-semibold text-sm">Physical Goods Receipt Verification</span>
            <div className="mono text-xs text-[var(--slate)]">PO Ref: {selected.poId} · {selected.mfg}</div>
          </div>
          <ClipboardCheck size={18} className="text-slate-600" />
        </div>

        {successMessage && (
          <div className="p-4 bg-[var(--green-soft)] border-b border-emerald-200 text-[var(--green)] text-xs mono flex items-center gap-2">
            <CheckCircle size={16} />
            <span>{successMessage}</span>
          </div>
        )}

        <div className="p-6 space-y-6">
          <div className="space-y-1">
            <label className="mono text-[11px] uppercase text-slate-500 font-medium">Product Item</label>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-sm text-xs font-semibold text-slate-800">
              {selected.sku} — {selected.item}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mono text-[11px] uppercase text-slate-500 font-medium">Ordered Quantity (PO)</label>
              <input
                type="number"
                disabled
                value={selected.ordered}
                className="w-full mt-1 p-2.5 bg-slate-100 border border-slate-200 rounded-sm text-sm mono font-bold text-slate-700 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="mono text-[11px] uppercase text-slate-500 font-medium">Physically Received Quantity</label>
              <input
                type="number"
                value={receivedQtyInput}
                onChange={e => setReceivedQtyInput(Number(e.target.value))}
                className="w-full mt-1 p-2.5 border border-slate-300 rounded-sm text-sm mono font-bold focus:outline-none focus:border-[var(--slate)]"
              />
            </div>
          </div>

          {/* Discrepancy Auto-Computation */}
          <div className={`p-4 rounded-sm border ${discrepancy !== 0 ? 'bg-[var(--red-soft)] border-red-200' : 'bg-[var(--green-soft)] border-emerald-200'}`}>
            <div className="flex items-center justify-between">
              <span className="mono text-xs uppercase font-semibold text-slate-700">Computed Discrepancy</span>
              <span className={`badge ${discrepancy !== 0 ? 'bad' : 'good'}`}>
                {discrepancy === 0 ? 'MATCHED (0)' : `${discrepancy > 0 ? '+' : ''}${discrepancy} UNITS SHORT/OVER`}
              </span>
            </div>
            {discrepancy !== 0 && (
              <p className="text-xs text-[var(--red)] mt-2 leading-relaxed">
                ⚠️ Discrepancy detected: Physical count differs from Manufacturer Invoice by {Math.abs(discrepancy)} units. Stock ledger will only record {receivedQtyInput} received units.
              </p>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={handleConfirm}
              className="px-4 py-2.5 bg-[var(--ink)] text-white rounded-sm text-xs mono font-medium hover:opacity-90 transition-opacity"
            >
              CONFIRM_&_WRITE_STOCK_LEDGER →
            </button>
            {discrepancy !== 0 && (
              <button
                onClick={handleConfirm}
                className="px-4 py-2.5 border border-[var(--red)] text-[var(--red)] rounded-sm text-xs mono font-medium hover:bg-red-50"
              >
                FLAG_DISCREPANCY_TO_MFG
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
