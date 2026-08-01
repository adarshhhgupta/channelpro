import React from 'react';
import { PaymentGateStepper } from './PaymentGateStepper';

export const RetailerOrdersView: React.FC = () => {
  const myOrders = [
    { id: 'PO-2218', date: '2026-08-01 22:15', items: 'Cipla ORS 200ml (180 Units)', total: 6300, status: 'placed' as const, mode: 'Cash on Delivery' },
    { id: 'PO-2214', date: '2026-07-30 11:30', items: 'Cinthol Soap 75g (80 Packs)', total: 12400, status: 'approved' as const, mode: 'Credit Limit' },
    { id: 'PO-2202', date: '2026-07-28 09:15', items: 'Dabur Pure Honey 500g (50 Jars)', total: 12250, status: 'delivered' as const, mode: 'Credit Limit' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="display font-semibold text-lg">My Orders & Dispatch Stepper</h2>
          <p className="mono text-xs text-slate-500">Retailer: Sri Krishna Stores</p>
        </div>
        <span className="badge good mono">ACCOUNT IN GOOD STANDING</span>
      </div>

      <div className="panel-card overflow-hidden">
        <div className="divide-y divide-[var(--line)]">
          {myOrders.map(o => (
            <div key={o.id} className="p-5 space-y-3 hover:bg-slate-50 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="mono font-bold text-sm text-slate-900">{o.id}</span>
                    <span className="mono text-xs text-slate-400">({o.date})</span>
                  </div>
                  <div className="text-xs text-slate-700 font-medium mt-0.5">{o.items}</div>
                </div>
                <div className="mono font-bold text-base text-slate-900 sm:text-right">
                  ₹{o.total.toLocaleString()}
                </div>
              </div>

              {/* Signature Payment-Gate Stepper (Identical Component used on Distributor Orders screen) */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <PaymentGateStepper status={o.status} paymentMode={o.mode} />
                <span className={`badge ${o.status === 'approved' || o.status === 'delivered' ? 'good' : 'slate'}`}>
                  {o.status.toUpperCase()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
