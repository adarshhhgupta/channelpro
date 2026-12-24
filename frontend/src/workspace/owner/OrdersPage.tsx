import React, { useMemo, useState } from 'react';
import { Check, Plus, ShoppingCart, Truck, X } from 'lucide-react';
import { Line, OrderBuilder } from '../OrderBuilder';
import { Card, Empty, Field, fmtDateTime, Modal, PageHeader, rupees, StatusBadge, Tabs, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';

type Tab = 'placed' | 'to_deliver' | 'out_for_delivery' | 'delivered' | 'cancelled';

export const OrdersPage: React.FC = () => {
  const { view, run, attempt, toast } = useOwner();
  const [tab, setTab] = useState<Tab>(view.orders.some((o) => o.status === 'placed') ? 'placed' : 'to_deliver');
  const [creating, setCreating] = useState(false);
  const [assign, setAssign] = useState<string | null>(null);
  const [override, setOverride] = useState<{ id: string; message: string } | null>(null);
  const confirm = useConfirm();
  const shop = (id: string) => view.retailers.find((r) => r.id === id);
  const product = (id: string) => view.products.find((p) => p.id === id);
  const staffName = (id: string | null) => view.accounts.find((a) => a.id === id)?.name;

  const groups: Record<Tab, typeof view.orders> = useMemo(
    () => ({
      placed: view.orders.filter((o) => o.status === 'placed'),
      to_deliver: view.orders.filter((o) => o.status === 'approved'),
      out_for_delivery: view.orders.filter((o) => o.status === 'out_for_delivery'),
      delivered: view.orders.filter((o) => o.status === 'delivered'),
      cancelled: view.orders.filter((o) => o.status === 'cancelled'),
    }),
    [view.orders]
  );
  const list = groups[tab];

  const approve = async (id: string, force = false) => {
    if (force) {
      if (await run('approveOrder', { id, override: true }, 'Approved with override')) setOverride(null);
      return;
    }
    const res = await attempt<{ number: string }>('approveOrder', { id });
    if (res.ok) return; // the stamped slip says it
    if (/override/i.test(res.error)) setOverride({ id, message: res.error });
    else toast(res.error, true);
  };

  const cancel = async (id: string, number: string) => {
    if (await confirm.ask(`Cancel ${number}? Stock goes back to the godown and the bill is removed.`)) await run('cancelOrder', { id }, `${number} cancelled`);
  };

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Approve to raise the bill and take stock out, then send with a delivery agent."
        actions={
          <button className="ws-btn ws-btn-primary" onClick={() => setCreating(true)}>
            <Plus size={15} /> New order
          </button>
        }
      />
      <Card>
        <div className="px-3 pt-1">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'placed', label: 'To approve', count: groups.placed.length },
              { id: 'to_deliver', label: 'To send', count: groups.to_deliver.length },
              { id: 'out_for_delivery', label: 'Out for delivery', count: groups.out_for_delivery.length },
              { id: 'delivered', label: 'Delivered' },
              { id: 'cancelled', label: 'Cancelled' },
            ]}
          />
        </div>
        {list.length === 0 ? (
          <Empty icon={<ShoppingCart size={18} />} title="No orders here" body={tab === 'placed' ? 'Orders booked by your salespeople or by shops themselves appear here for approval.' : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="ws-table ws-cards">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Shop</th>
                  <th>Items</th>
                  <th className="ws-num">Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((o) => (
                  <tr key={o.id}>
                    <td className="c-sub">
                      <div className="font-medium mono text-[12.5px] whitespace-nowrap">{o.number}</div>
                      <div className="text-[11.5px] ws-muted">{fmtDateTime(o.createdAt)}</div>
                    </td>
                    <td className="c-main">
                      <div className="font-medium">{shop(o.retailerId)?.shopName}</div>
                      <div className="text-[11.5px] ws-muted">by {o.createdByName}</div>
                    </td>
                    <td className="c-line text-[12.5px] sm:max-w-[260px]">
                      {o.items.map((i) => `${product(i.productId)?.name} × ${i.qty}`).join(', ')}
                      {o.note && <div className="text-[11.5px] ws-muted italic mt-0.5">“{o.note}”</div>}
                    </td>
                    <td className="c-side ws-num font-medium">{rupees(o.total)}</td>
                    <td className="c-state">
                      <StatusBadge status={o.status} />
                      {o.deliveryStaffId && <div className="text-[11.5px] ws-muted mt-1">{staffName(o.deliveryStaffId)}</div>}
                    </td>
                    <td className="c-acts text-right whitespace-nowrap space-x-1.5">
                      {o.status === 'placed' && (
                        <button className="ws-btn ws-btn-sm ws-btn-primary" onClick={() => void approve(o.id)}>
                          <Check size={13} /> Approve
                        </button>
                      )}
                      {(o.status === 'approved' || o.status === 'out_for_delivery') && (
                        <button className="ws-btn ws-btn-sm" onClick={() => setAssign(o.id)}>
                          <Truck size={13} /> {o.deliveryStaffId ? 'Reassign' : 'Send'}
                        </button>
                      )}
                      {o.status === 'out_for_delivery' && (
                        <button className="ws-btn ws-btn-sm" onClick={() => void run('markDelivered', { id: o.id }, `${o.number} delivered`)}>
                          Delivered
                        </button>
                      )}
                      {o.status !== 'delivered' && o.status !== 'cancelled' && (
                        <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => void cancel(o.id, o.number)} aria-label={`Cancel ${o.number}`}>
                          <X size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {creating && <NewOrderModal onClose={() => setCreating(false)} />}
      {assign && <AssignModal orderId={assign} onClose={() => setAssign(null)} />}
      {override && (
        <Modal
          title="Approve anyway?"
          onClose={() => setOverride(null)}
          footer={
            <>
              <button className="ws-btn" onClick={() => setOverride(null)}>Keep it waiting</button>
              <button className="ws-btn ws-btn-primary" onClick={() => void approve(override.id, true)}>Approve anyway</button>
            </>
          }
        >
          <p className="text-[13.5px]">{override.message.replace(/ Approve anyway to override\.?/, '')}</p>
          <p className="text-[12.5px] ws-muted">Approving records that you chose to extend credit beyond the shop's terms.</p>
        </Modal>
      )}
      {confirm.node}
    </div>
  );
};

export const NewOrderModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { view, run, attempt, toast } = useOwner();
  const [retailerId, setRetailerId] = useState(view.retailers[0]?.id || '');
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const r = view.retailers.find((x) => x.id === retailerId);

  const save = async (approveNow: boolean) => {
    setBusy(true);
    const order = await run<{ id: string; number: string }>('createOrder', { retailerId, items: lines, note }, (o) => `${o.number} created`);
    if (order && approveNow) {
      const res = await attempt('approveOrder', { id: order.id });
      if (!res.ok) toast(`${order.number} saved for approval: ${res.error.replace(/ Approve anyway to override\.?/, '')}`, true);
    }
    setBusy(false);
    if (order) onClose();
  };

  if (view.retailers.length === 0 || view.products.length === 0) {
    return (
      <Modal title="New order" onClose={onClose}>
        <Empty title="Add shops and products first" body="An order needs a shop to sell to and products with stock." />
      </Modal>
    );
  }

  return (
    <Modal
      title="New order"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="ws-btn" onClick={() => void save(false)} disabled={busy || !lines.length}>Save for approval</button>
          <button className="ws-btn ws-btn-primary" onClick={() => void save(true)} disabled={busy || !lines.length}>Create & approve</button>
        </>
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Shop">
          <select className="ws-input" value={retailerId} onChange={(e) => setRetailerId(e.target.value)}>
            {view.retailers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.shopName} {x.area ? `· ${x.area}` : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Note (optional)">
          <input className="ws-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. deliver before 11am" />
        </Field>
      </div>
      {r && (
        <div className="text-[12px] ws-muted">
          Owes {rupees(r.outstanding)}{r.overdue ? `, ${rupees(r.overdue)} overdue` : ''} · credit limit {r.creditLimit ? rupees(r.creditLimit) : 'none (cash only)'} · {r.creditDays} days
        </div>
      )}
      <OrderBuilder
        products={view.products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, price: p.sellingPrice, stock: p.stock }))}
        lines={lines}
        onChange={setLines}
        showStock
      />
    </Modal>
  );
};

const AssignModal: React.FC<{ orderId: string; onClose: () => void }> = ({ orderId, onClose }) => {
  const { view, run } = useOwner();
  const drivers = view.accounts.filter((a) => a.role === 'staff' && a.active && a.staffCategory === 'delivery');
  const order = view.orders.find((o) => o.id === orderId);
  const [staffId, setStaffId] = useState(order?.deliveryStaffId || drivers[0]?.id || '');
  const [date, setDate] = useState(view.today);
  return (
    <Modal
      title={`Send ${order?.number}`}
      onClose={onClose}
      footer={
        <button
          className="ws-btn ws-btn-primary"
          disabled={!staffId}
          onClick={async () => {
            if (await run('assignDelivery', { id: orderId, staffId, date }, 'Delivery assigned; the agent has been notified')) onClose();
          }}
        >
          Assign delivery
        </button>
      }
    >
      {drivers.length === 0 ? (
        <Empty title="No delivery agent yet" body="Add a staff member in the Delivery agent category from Team." />
      ) : (
        <>
          <Field label="Delivery agent">
            <select className="ws-input" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              {drivers.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Deliver on">
            <input className="ws-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <p className="text-[12.5px] ws-muted">It shows up in their task list with the shop's address and the amount to collect.</p>
        </>
      )}
    </Modal>
  );
};
