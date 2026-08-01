import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, XCircle, ShieldCheck, History } from 'lucide-react';

export const ExceptionsView: React.FC = () => {
  const [exceptions, setExceptions] = useState([
    { id: 'EX-401', orderId: 'PO-2216', retailer: 'Raghav Agencies', requestedBy: 'Raghavendra Rao (Retailer)', reason: '4-year loyal retailer, bank RTGS transfer initiated — transaction ID TXN998241', amount: 21000, status: 'pending', date: '2026-08-01 22:30' },
    { id: 'EX-398', orderId: 'PO-2202', retailer: 'Sri Krishna Stores', requestedBy: 'Krishna Kumar', reason: 'Urgent festival stock requirement — cash deposit receipt attached', amount: 15400, status: 'approved', date: '2026-07-28 11:15', approvedBy: 'Manager Ramesh' },
  ]);

  const handleApprove = (id: string) => {
    setExceptions(prev => prev.map(e => e.id === id ? { ...e, status: 'approved', approvedBy: 'Manager Ramesh (Distributor)' } : e));
  };

  const handleDecline = (id: string) => {
    setExceptions(prev => prev.map(e => e.id === id ? { ...e, status: 'declined', approvedBy: 'Manager Ramesh (Distributor)' } : e));
  };

  return (
    <div className="space-y-6">
      {/* Header Info Banner */}
      <div className="p-4 bg-[var(--amber-soft)] border border-amber-200 rounded-sm flex items-start gap-3">
        <AlertTriangle size={20} className="text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 leading-relaxed">
          <span className="font-semibold">Controlled Exception Path Protocol:</span> Exception approvals bypass standard payment gates or credit limit caps. Every approval logs a permanent audit entry (who, when, why) and feeds into P&L risk analysis. Quota: Max 2 exception overrides per retailer per quarter.
        </div>
      </div>

      {/* Exception List */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Exception Request Queue</span>
          <span className="mono text-xs text-slate-500">Audit Trail Enabled</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {exceptions.map(ex => (
            <div key={ex.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="mono font-bold text-xs text-slate-900">{ex.id}</span>
                  <span className="mono text-xs text-slate-500">({ex.orderId})</span>
                  <span className="font-semibold text-sm text-slate-800">{ex.retailer}</span>
                  <span className={`badge ${ex.status === 'approved' ? 'good' : ex.status === 'declined' ? 'bad' : 'warn'}`}>
                    {ex.status.toUpperCase()}
                  </span>
                </div>
                <div className="mono text-xs text-slate-600 font-semibold">Amount: ₹{ex.amount.toLocaleString()}</div>
                <p className="text-xs text-slate-700 italic bg-amber-50/60 p-2 border border-amber-100 rounded-sm">
                  "{ex.reason}"
                </p>
                <div className="mono text-[10px] text-slate-400">
                  Requested by {ex.requestedBy} on {ex.date} {ex.approvedBy ? `· Reviewed by ${ex.approvedBy}` : ''}
                </div>
              </div>

              {ex.status === 'pending' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleApprove(ex.id)}
                    className="px-3.5 py-2 bg-[var(--green)] text-white rounded-sm text-xs mono font-medium hover:opacity-90 flex items-center gap-1"
                  >
                    <CheckCircle size={14} /> APPROVE_OVERRIDE
                  </button>
                  <button
                    onClick={() => handleDecline(ex.id)}
                    className="px-3.5 py-2 border border-slate-300 text-slate-700 rounded-sm text-xs mono font-medium hover:bg-slate-100 flex items-center gap-1"
                  >
                    <XCircle size={14} /> DECLINE
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
