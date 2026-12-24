import React, { useEffect, useState } from 'react';
import { Bell, Package, Phone, Receipt, ShoppingBag } from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { RetailerView, smartApi } from './api';
import { NotificationList } from './Notifications';
import { Line, OrderBuilder } from './OrderBuilder';
import { Badge, Card, Empty, Field, fmtDate, fmtDateTime, Kpi, LogOutButton, rupees, StatusBadge, useConfirm, useWs } from './ui';

const useRetailer = () => {
  const ws = useWs();
  return { ...ws, view: ws.view as RetailerView };
};

type Tab = 'shop' | 'orders' | 'bills' | 'alerts';

/** Portal for a retail shop: order from the distributor, track orders, see bills and payments. */
export const RetailerApp: React.FC = () => {
  const { view, toast, refresh } = useRetailer();
  const back = new URLSearchParams(window.location.search).get('paid');
  const [tab, setTab] = useState<Tab>(back ? 'bills' : 'shop');
  useEffect(() => {
    if (!back) return;
    window.history.replaceState(null, '', window.location.pathname);
    // The bank's confirmation usually reaches us a few seconds after the shop returns.
    toast('Checking your payment. This bill will show as paid in a moment.');
    const timers = [3000, 8000, 20000].map((ms) => window.setTimeout(() => void refresh(), ms));
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const unread = view.notifications.filter((n) => !n.read).length;
  const tabs: { id: Tab; label: string; icon: React.ReactNode; dot?: number }[] = [
    { id: 'shop', label: 'Order', icon: <ShoppingBag size={19} /> },
    { id: 'orders', label: 'My orders', icon: <Package size={19} /> },
    { id: 'bills', label: 'Bills', icon: <Receipt size={19} /> },
    { id: 'alerts', label: 'Alerts', icon: <Bell size={19} />, dot: unread },
  ];
  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <header className="sticky top-[var(--bar,0px)] z-30 bg-[var(--panel)] [--logo-back:var(--panel)] border-b border-[var(--line)]">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center gap-3">
          <LogoMark size={34} />
          <div className="flex-1 min-w-0">
            <div className="text-[14px] font-semibold truncate">{view.shop.shopName}</div>
            <div className="text-[11.5px] ws-muted truncate">Supplied by {view.tenant.companyName}</div>
          </div>
          <a href={`tel:${view.tenant.phone}`} className="ws-btn ws-btn-sm hidden sm:inline-flex"><Phone size={13} /> Call distributor</a>
          <ThemeToggle compact />
          <LogOutButton />
        </div>
        <div className="max-w-4xl mx-auto px-4 hidden md:flex gap-1">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`ws-tab ${tab === t.id ? 'is-active' : ''}`}>{t.label}{t.dot ? ` (${t.dot})` : ''}</button>
          ))}
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-5 space-y-4 ws-page-in" key={tab}>
        {tab === 'shop' && <OrderTab done={() => setTab('orders')} />}
        {tab === 'orders' && <OrdersTab />}
        {tab === 'bills' && <BillsTab />}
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

const OrderTab: React.FC<{ done: () => void }> = ({ done }) => {
  const { view, run } = useRetailer();
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const s = view.shop;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Kpi label="You owe" value={rupees(s.outstanding)} hint={s.overdue ? `${rupees(s.overdue)} past due` : 'nothing overdue'} tone={s.overdue ? 'bad' : 'good'} />
        <Kpi label="Credit" value={s.creditLimit ? rupees(s.creditLimit) : 'Cash'} hint={`${s.creditDays} days to pay`} />
      </div>
      <Card title="Place an order" pad>
        <OrderBuilder products={view.catalog.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, price: p.price, inStock: p.inStock }))} lines={lines} onChange={setLines} />
        <Field label="Note for the distributor (optional)" className="mt-3">
          <input className="ws-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button
          className="ws-btn ws-btn-primary ws-btn-lg w-full mt-3"
          disabled={!lines.length}
          onClick={async () => {
            if (await run<{ number: string }>('createOrder', { items: lines, note }, (o) => `Order ${o.number} sent. You'll be notified when it's approved.`)) {
              setLines([]);
              setNote('');
              done();
            }
          }}
        >
          Send order
        </button>
        <p className="text-[11.5px] ws-muted mt-2">Prices include GST. The bill is raised when {view.tenant.companyName} approves the order.</p>
      </Card>
    </>
  );
};

const OrdersTab: React.FC = () => {
  const { view, run } = useRetailer();
  const confirm = useConfirm();
  const name = (id: string) => view.catalog.find((p) => p.id === id)?.name || 'Item';
  if (view.orders.length === 0) return <Card><Empty icon={<Package size={18} />} title="No orders yet" /></Card>;
  return (
    <>
      {view.orders.map((o) => (
        <Card key={o.id} pad>
          <div className="flex justify-between items-start gap-2">
            <div>
              <div className="font-semibold mono text-[13px]">{o.number}</div>
              <div className="text-[12px] ws-muted">{fmtDateTime(o.createdAt)}</div>
            </div>
            <StatusBadge status={o.status} />
          </div>
          <Steps status={o.status} />
          <ul className="mt-3 text-[13px] space-y-0.5">
            {o.items.map((i) => (
              <li key={i.productId} className="flex justify-between">
                <span>{name(i.productId)} × {i.qty}</span>
                <span className="tabular-nums">{rupees(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between font-semibold text-[13.5px] mt-2 pt-2 border-t border-[var(--line)]">
            <span>Total</span>
            <span>{rupees(o.total)}</span>
          </div>
          {o.status === 'placed' && (
            <button className="ws-btn ws-btn-sm ws-btn-danger mt-3" onClick={async () => (await confirm.ask(`Cancel ${o.number}?`)) && run('cancelOrder', { id: o.id }, 'Order cancelled')}>
              Cancel order
            </button>
          )}
        </Card>
      ))}
      {confirm.node}
    </>
  );
};

const Steps: React.FC<{ status: string }> = ({ status }) => {
  if (status === 'cancelled') return null;
  const steps = ['placed', 'approved', 'out_for_delivery', 'delivered'];
  const at = steps.indexOf(status);
  const labels = ['Sent', 'Approved', 'On the way', 'Delivered'];
  return (
    <div className="flex items-center gap-1 mt-3" aria-label={`Progress: ${labels[at]}`}>
      {steps.map((s, i) => (
        <React.Fragment key={s}>
          <div className="flex flex-col items-center gap-1 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full ${i <= at ? 'bg-[var(--green)]' : 'bg-[var(--line-strong)]'}`} />
            <span className={`text-[10.5px] ${i <= at ? '' : 'ws-faint'}`}>{labels[i]}</span>
          </div>
          {i < steps.length - 1 && <div className={`flex-1 h-0.5 mb-4 ${i < at ? 'bg-[var(--green)]' : 'bg-[var(--line)]'}`} />}
        </React.Fragment>
      ))}
    </div>
  );
};

const BillsTab: React.FC = () => {
  const { view, toast } = useRetailer();
  const [paying, setPaying] = useState<string | null>(null);
  const pay = async (invoiceId: string) => {
    setPaying(invoiceId);
    try {
      window.location.assign((await smartApi.payLink(invoiceId)).url);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not open the payment page', true);
      setPaying(null);
    }
  };
  return (
    <>
      <Card title="Bills">
        {view.invoices.length === 0 ? (
          <Empty title="No bills yet" />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {view.invoices.map((i) => (
              <li key={i.id} className="px-4 py-3 flex items-center gap-3">
                <div className="flex-1">
                  <div className="font-medium mono text-[13px]">{i.number}</div>
                  <div className={`text-[12px] ${i.daysOverdue && i.outstanding ? 'text-[var(--red)]' : 'ws-muted'}`}>
                    {fmtDate(i.date)} · due {fmtDate(i.dueDate)}{i.daysOverdue && i.outstanding ? ` · ${i.daysOverdue} days late` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="tabular-nums text-[13px]">{rupees(i.amount)}</div>
                  {i.outstanding ? <div className="text-[12px] font-semibold">{rupees(i.outstanding)} due</div> : <Badge tone="good">Paid</Badge>}
                </div>
                {view.onlinePay && i.outstanding > 0 && (
                  <button className="ws-btn ws-btn-primary ws-btn-sm" disabled={paying !== null} onClick={() => void pay(i.id)} aria-label={`Pay ${i.number}`}>
                    {paying === i.id ? 'Opening…' : 'Pay now'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Payments">
        {view.payments.length === 0 ? (
          <div className="p-4 text-[13px] ws-muted">No payments yet.</div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {view.payments.map((p) => (
              <li key={p.id} className="px-4 py-3 flex justify-between text-[13px]">
                <span>
                  {fmtDate(p.date)} · {p.mode.toUpperCase()} · received by {p.collectedByName}
                  <span className="block text-[11.5px] ws-muted">{p.number}</span>
                </span>
                <span className="font-semibold">{rupees(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
};
