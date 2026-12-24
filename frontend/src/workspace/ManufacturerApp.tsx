import React, { useState } from 'react';
import { Bell, Boxes, Truck } from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import type { ManufacturerView } from './api';
import { NotificationList } from './Notifications';
import { Badge, Card, Empty, Field, fmtDate, Kpi, LogOutButton, Modal, rupees, StatusBadge, useWs } from './ui';

const useMfr = () => {
  const ws = useWs();
  return { ...ws, view: ws.view as ManufacturerView };
};

type Tab = 'pos' | 'stock' | 'alerts';

/** Portal for a manufacturer: purchase orders from this distributor and how their products are stocked. */
export const ManufacturerApp: React.FC = () => {
  const { view } = useMfr();
  const [tab, setTab] = useState<Tab>('pos');
  const unread = view.notifications.filter((n) => !n.read).length;
  const open = view.purchaseOrders.filter((p) => p.status === 'sent' || p.status === 'accepted');
  const low = view.products.filter((p) => p.reorderLevel > 0 && p.stock <= p.reorderLevel);
  const tabs: { id: Tab; label: string; icon: React.ReactNode; dot?: number }[] = [
    { id: 'pos', label: 'Purchase orders', icon: <Truck size={19} />, dot: open.length },
    { id: 'stock', label: 'Your products', icon: <Boxes size={19} />, dot: low.length },
    { id: 'alerts', label: 'Alerts', icon: <Bell size={19} />, dot: unread },
  ];
  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <header className="sticky top-[var(--bar,0px)] z-30 bg-[var(--panel)] [--logo-back:var(--panel)] border-b border-[var(--line)]">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
          <LogoMark size={34} />
          <div className="flex-1 min-w-0">
            <div className="text-[14px] font-semibold truncate">{view.manufacturer.name}</div>
            <div className="text-[11.5px] ws-muted truncate">Supplier portal · {view.tenant.companyName}</div>
          </div>
          <ThemeToggle compact />
          <LogOutButton />
        </div>
        <div className="max-w-5xl mx-auto px-4 hidden md:flex gap-1">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`ws-tab ${tab === t.id ? 'is-active' : ''}`}>{t.label}{t.dot ? ` (${t.dot})` : ''}</button>
          ))}
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-5 space-y-4 ws-page-in" key={tab}>
        {tab === 'pos' && <PosTab />}
        {tab === 'stock' && <StockTab />}
        {tab === 'alerts' && <Card title="Notifications"><NotificationList /></Card>}
      </main>
      <nav className="ws-bottom-nav md:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={tab === t.id ? 'is-active' : ''}>
            {t.icon}
            {t.label}
            {t.dot ? <span className="ws-dot">{t.dot}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  );
};

const PosTab: React.FC = () => {
  const { view, run } = useMfr();
  const [dispatch, setDispatch] = useState<string | null>(null);
  const [f, setF] = useState({ expectedDate: '', note: '' });
  const name = (id: string) => view.products.find((p) => p.id === id)?.name || 'Item';
  const value = view.purchaseOrders.filter((p) => p.status !== 'cancelled').reduce((t, p) => t + p.total, 0);
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Kpi label="New orders" value={String(view.purchaseOrders.filter((p) => p.status === 'sent').length)} tone="warn" hint="waiting for you to accept" />
        <Kpi label="To dispatch" value={String(view.purchaseOrders.filter((p) => p.status === 'accepted').length)} />
        <Kpi label="Order value (all time)" value={rupees(value)} />
      </div>
      {view.purchaseOrders.length === 0 ? (
        <Card><Empty icon={<Truck size={18} />} title="No purchase orders yet" body={`Orders from ${view.tenant.companyName} appear here with a notification.`} /></Card>
      ) : (
        view.purchaseOrders.map((po) => (
          <Card key={po.id} pad>
            <div className="flex justify-between items-start gap-2">
              <div>
                <div className="font-semibold mono text-[13px]">{po.number}</div>
                <div className="text-[12px] ws-muted">Ordered {fmtDate(po.createdAt)}{po.expectedDate ? ` · expected ${fmtDate(po.expectedDate)}` : ''}</div>
              </div>
              <StatusBadge status={po.status} />
            </div>
            <ul className="mt-3 text-[13px] space-y-0.5">
              {po.items.map((i) => (
                <li key={i.productId} className="flex justify-between">
                  <span>{name(i.productId)} × {i.qty}</span>
                  <span className="tabular-nums">{rupees(i.cost * i.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between font-semibold text-[13.5px] mt-2 pt-2 border-t border-[var(--line)]">
              <span>Total</span>
              <span>{rupees(po.total)}</span>
            </div>
            {po.note && <div className="text-[12.5px] ws-muted mt-2">Note: {po.note}</div>}
            <div className="flex gap-2 mt-3">
              {po.status === 'sent' && (
                <>
                  <button className="ws-btn ws-btn-primary" onClick={() => void run('updatePurchaseOrder', { id: po.id, status: 'accepted' }, `${po.number} accepted`)}>Accept</button>
                  <button className="ws-btn ws-btn-danger" onClick={() => void run('updatePurchaseOrder', { id: po.id, status: 'cancelled', note: 'Declined by supplier' }, `${po.number} declined`)}>Decline</button>
                </>
              )}
              {po.status === 'accepted' && (
                <button className="ws-btn ws-btn-primary" onClick={() => { setDispatch(po.id); setF({ expectedDate: po.expectedDate || view.today, note: '' }); }}>
                  <Truck size={14} /> Mark dispatched
                </button>
              )}
            </div>
          </Card>
        ))
      )}
      {dispatch && (
        <Modal
          title="Dispatch details"
          onClose={() => setDispatch(null)}
          footer={
            <button className="ws-btn ws-btn-primary" onClick={async () => (await run('updatePurchaseOrder', { id: dispatch, status: 'dispatched', ...f }, 'Marked dispatched; the distributor has been told')) && setDispatch(null)}>
              Confirm dispatch
            </button>
          }
        >
          <Field label="Expected arrival">
            <input className="ws-input" type="date" value={f.expectedDate} onChange={(e) => setF({ ...f, expectedDate: e.target.value })} />
          </Field>
          <Field label="Vehicle / LR number / note">
            <input className="ws-input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. KA-01-AB-1234, LR 55120" />
          </Field>
        </Modal>
      )}
    </>
  );
};

const StockTab: React.FC = () => {
  const { view } = useMfr();
  return (
    <Card title={`Your products at ${view.tenant.companyName}`}>
      {view.products.length === 0 ? (
        <Empty title="No products linked to you yet" />
      ) : (
        <div className="overflow-x-auto">
          <table className="ws-table ws-cards">
            <thead>
              <tr>
                <th>Product</th>
                <th className="ws-num">In stock</th>
                <th className="ws-num">Reorder at</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {view.products.map((p) => {
                const low = p.reorderLevel > 0 && p.stock <= p.reorderLevel;
                return (
                  <tr key={p.id}>
                    <td className="c-main">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[11.5px] ws-muted mono">{p.sku}</div>
                    </td>
                    <td data-l="In stock" className="c-side ws-num">{p.stock} {p.unit}</td>
                    <td data-l="Reorder at" className="ws-num ws-muted">{p.reorderLevel || '—'}</td>
                    <td>{low ? <Badge tone="warn">Running low, an order is likely soon</Badge> : <Badge tone="good">Healthy</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-5 py-3 text-[12px] ws-muted border-t border-[var(--line)]">Shared so you can plan production. You see only your own products, never the distributor's selling prices or other suppliers.</p>
    </Card>
  );
};
