import React from 'react';
import { useDistributor } from '../context/DistributorContext';
import { AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

export const ExceptionsView: React.FC = () => {
  const { exceptions, orders, findRetailer, decideException } = useDistributor();

  const pendingExceptions = exceptions.filter(e => e.status === 'pending');
  const resolvedExceptions = exceptions.filter(e => e.status !== 'pending');

  return (
    <div className="space-y-6">
      {/* Pending Exception Override Requests */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600" />
            <h2 className="display text-sm font-semibold">Pending Credit Limit Exception Requests</h2>
          </div>
          <span className="mono text-xs text-slate-500">{pendingExceptions.length} pending</span>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          Manager override workflow. Every approval or rejection is logged with the decision maker and reason.
        </div>

        <div className="divide-y divide-[var(--line)] text-xs">
          {pendingExceptions.length === 0 ? (
            <div className="p-6 text-center text-slate-400 mono">
              No pending credit override requests.
            </div>
          ) : (
            pendingExceptions.map(ex => {
              const order = orders.find(o => o.id === ex.orderId);
              const retailer = order ? findRetailer(order.retailerId) : undefined;
              return (
                <div key={ex.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-semibold mono">
                      <span>{ex.id}</span>
                      <span>·</span>
                      <span>Order {ex.orderId}</span>
                      <span>(₹{order?.amount.toLocaleString('en-IN')})</span>
                    </div>
                    <div className="text-slate-700 font-medium">{retailer?.name}</div>
                    <div className="text-slate-600 italic">"Reason: {ex.reason}"</div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => decideException(ex.id, 'approved')}
                      className="px-3 py-1.5 bg-emerald-700 text-white text-xs mono rounded-sm hover:bg-emerald-800 flex items-center gap-1"
                    >
                      <CheckCircle size={13} />
                      Approve Exception
                    </button>
                    <button
                      onClick={() => decideException(ex.id, 'declined')}
                      className="px-3 py-1.5 bg-rose-700 text-white text-xs mono rounded-sm hover:bg-rose-800 flex items-center gap-1"
                    >
                      <XCircle size={13} />
                      Decline
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Exception Decision Log */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <h2 className="display text-sm font-semibold">Exception Decision Log</h2>
          <span className="mono text-xs text-slate-500">{resolvedExceptions.length} resolved</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">Exception ID</th>
                <th className="p-3.5">Order</th>
                <th className="p-3.5">Reason Submitted</th>
                <th className="p-3.5 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {resolvedExceptions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-slate-400 mono">
                    No exceptions resolved yet.
                  </td>
                </tr>
              ) : (
                resolvedExceptions.map(ex => (
                  <tr key={ex.id} className="hover:bg-slate-50">
                    <td className="p-3.5 mono font-semibold">{ex.id}</td>
                    <td className="p-3.5 mono">{ex.orderId}</td>
                    <td className="p-3.5 text-slate-600">{ex.reason}</td>
                    <td className="p-3.5 text-right">
                      <span className={`badge ${ex.status === 'approved' ? 'good' : 'bad'}`}>
                        {ex.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
