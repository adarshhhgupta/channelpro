import React, { useState } from 'react';
import { useDistributor } from '../context/DistributorContext';
import { InvoiceModal } from './InvoiceModal';
import { Truck, CheckCircle, FileText } from 'lucide-react';

export const DeliveriesView: React.FC = () => {
  const { orders, staff, invoices, findRetailer, findProduct, findStaff, assignDelivery, markDelivered } = useDistributor();
  const [selectedStaffMap, setSelectedStaffMap] = useState<Record<string, string>>({});
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);

  const clearedOrders = orders.filter(o => o.status === 'cleared');
  const dispatchedOrders = orders.filter(o => o.status === 'dispatched' || o.status === 'delivered');

  const handleAssign = (orderId: string) => {
    const staffId = selectedStaffMap[orderId] || staff[0]?.id;
    if (staffId) {
      assignDelivery(orderId, staffId);
    }
  };

  const activeInvoice = invoices.find(i => i.id === activeInvoiceId) || null;

  return (
    <div className="space-y-6">
      {/* Assign Delivery Section */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <div className="flex items-center gap-2">
            <Truck size={16} className="text-[var(--slate)]" />
            <h2 className="display text-sm font-semibold">Assign Delivery</h2>
          </div>
          <span className="mono text-xs text-slate-500">{clearedOrders.length} cleared order(s) pending assignment</span>
        </div>
        <div className="p-3 bg-[#FCFCFA] text-xs text-slate-600 border-b border-[var(--line)]">
          Assigning a staff member deducts stock immediately from inventory and marks the order out for delivery.
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">Order</th>
                <th className="p-3.5">Retailer</th>
                <th className="p-3.5">Product & Qty</th>
                <th className="p-3.5">Assign Staff</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              {clearedOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400 mono">
                    No cleared orders pending delivery assignment.
                  </td>
                </tr>
              ) : (
                clearedOrders.map(o => {
                  const r = findRetailer(o.retailerId);
                  const p = findProduct(o.sku);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3.5 mono font-semibold">{o.id}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{r?.name}</div>
                        <div className="mono text-[10px] text-slate-500">{r?.code}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium">{p?.name}</div>
                        <div className="mono text-[10px] text-slate-500">Qty: {o.qty} units</div>
                      </td>
                      <td className="p-3.5">
                        <select
                          value={selectedStaffMap[o.id] || staff[0]?.id}
                          onChange={e => setSelectedStaffMap({ ...selectedStaffMap, [o.id]: e.target.value })}
                          className="px-2.5 py-1.5 border border-[var(--line)] rounded-sm text-xs bg-white focus:outline-none"
                        >
                          {staff.map(s => (
                            <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3.5 text-right">
                        <button
                          onClick={() => handleAssign(o.id)}
                          className="px-3 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
                        >
                          Assign & Dispatch →
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dispatched & Delivered Orders */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <h2 className="display text-sm font-semibold">Out for Delivery & Completed</h2>
          <span className="mono text-xs text-slate-500">{dispatchedOrders.length} order(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                <th className="p-3.5">Order</th>
                <th className="p-3.5">Retailer</th>
                <th className="p-3.5">Assigned Staff</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              {dispatchedOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400 mono">
                    No orders currently dispatched or delivered.
                  </td>
                </tr>
              ) : (
                dispatchedOrders.map(o => {
                  const r = findRetailer(o.retailerId);
                  const s = findStaff(o.assignedStaff || '');
                  const inv = invoices.find(i => i.orderId === o.id);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3.5 mono font-semibold">{o.id}</td>
                      <td className="p-3.5">
                        <div className="font-medium">{r?.name}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium">{s?.name || '—'}</div>
                        <div className="mono text-[10px] text-slate-500">{s?.role}</div>
                      </td>
                      <td className="p-3.5">
                        <span className={`badge ${o.status === 'delivered' ? 'good' : 'slate'}`}>
                          {o.status === 'delivered' ? 'DELIVERED' : 'DISPATCHED'}
                        </span>
                      </td>
                      <td className="p-3.5 text-right space-x-2">
                        {o.status === 'dispatched' && (
                          <button
                            onClick={() => markDelivered(o.id)}
                            className="px-2.5 py-1 bg-emerald-700 text-white text-[11px] mono rounded-sm inline-flex items-center gap-1 hover:bg-emerald-800"
                          >
                            <CheckCircle size={12} />
                            Mark Delivered
                          </button>
                        )}
                        {inv && (
                          <button
                            onClick={() => setActiveInvoiceId(inv.id)}
                            className="px-2.5 py-1 border border-[var(--line)] text-[11px] mono rounded-sm inline-flex items-center gap-1 hover:bg-slate-100"
                          >
                            <FileText size={12} />
                            Invoice PDF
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

      <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoiceId(null)} />
    </div>
  );
};
