import React, { useState } from 'react';
import { Edit3, KeyRound, PackageCheck, Plus, Truck } from 'lucide-react';
import { Line, OrderBuilder } from '../OrderBuilder';
import { Badge, Card, Empty, Field, fmtDate, Modal, PageHeader, PinReveal, rupees, StatusBadge, Tabs, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';

type Mfr = ReturnType<typeof useOwner>['view']['manufacturers'][number];

export const PurchasesPage: React.FC = () => {
  const { view, run } = useOwner();
  const [tab, setTab] = useState<'pos' | 'makers'>(view.manufacturers.length ? 'pos' : 'makers');
  const [edit, setEdit] = useState<Mfr | 'new' | null>(null);
  const [newPo, setNewPo] = useState<string | null>(null);
  const [receive, setReceive] = useState<string | null>(null);
  const [pin, setPin] = useState<{ name: string; phone: string | null; pin: string } | null>(null);
  const confirm = useConfirm();
  const name = (id: string) => view.manufacturers.find((m) => m.id === id)?.name || '';
  const product = (id: string) => view.products.find((p) => p.id === id);
  const hasLogin = (id: string) => view.accounts.some((a) => a.role === 'manufacturer' && a.refId === id && a.active);
  const low = view.dashboard.lowStock;

  const login = async (m: Mfr) => {
    const res = await run<{ pin: string; account: { phone: string | null } }>('grantLogin', { role: 'manufacturer', refId: m.id });
    if (res) setPin({ name: m.name, phone: res.account.phone, pin: res.pin });
  };

  return (
    <div>
      <PageHeader
        title="Manufacturers"
        subtitle="Send purchase orders, track dispatch, and receive goods straight into a godown."
        actions={
          <>
            <button className="ws-btn" onClick={() => setEdit('new')}>
              <Plus size={15} /> Add manufacturer
            </button>
            <button className="ws-btn ws-btn-primary" onClick={() => setNewPo('')} disabled={!view.manufacturers.length || !view.products.length}>
              <Truck size={15} /> New purchase order
            </button>
          </>
        }
      />
      {low.length > 0 && (
        <div className="ws-card p-3 mb-4 flex flex-wrap items-center gap-2 text-[13px]">
          <Badge tone="warn">Running low</Badge>
          {low.map((p) => (
            <span key={p.id} className="ws-muted">
              {p.name} ({p.stock} left)
            </span>
          ))}
        </div>
      )}
      <Card>
        <div className="px-3 pt-1">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'pos', label: 'Purchase orders', count: view.purchaseOrders.filter((p) => p.status !== 'received' && p.status !== 'cancelled').length },
              { id: 'makers', label: 'Manufacturers', count: view.manufacturers.length },
            ]}
          />
        </div>
        {tab === 'makers' &&
          (view.manufacturers.length === 0 ? (
            <Empty title="No manufacturers yet" body="Add the companies you buy from. You can give them a login to accept your orders and update dispatch." action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => setEdit('new')}>Add manufacturer</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th>Manufacturer</th>
                    <th>Contact</th>
                    <th className="ws-num">Lead time</th>
                    <th className="ws-num">Products</th>
                    <th>Portal login</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {view.manufacturers.map((m) => (
                    <tr key={m.id}>
                      <td className="c-main font-medium">{m.name}</td>
                      <td className="c-line text-[12.5px]">{m.contactName || '—'}{m.phone ? ` · ${m.phone}` : ''}</td>
                      <td data-l="Lead time" className="ws-num">{m.leadDays} days</td>
                      <td data-l="Products" className="ws-num">{view.products.filter((p) => p.manufacturerId === m.id).length}</td>
                      <td data-l="Login">{hasLogin(m.id) ? <Badge tone="good">Active</Badge> : <span className="text-[12px] ws-faint">None</span>}</td>
                      <td className="c-acts text-right whitespace-nowrap space-x-1">
                        <button className="ws-btn ws-btn-sm" onClick={() => setNewPo(m.id)}>Order</button>
                        <button className="ws-btn ws-btn-sm" onClick={() => void login(m)} disabled={!m.phone} title={m.phone ? '' : 'Add a phone number first'}>
                          <KeyRound size={13} /> {hasLogin(m.id) ? 'New PIN' : 'Login'}
                        </button>
                        <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => setEdit(m)} aria-label={`Edit ${m.name}`}>
                          <Edit3 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        {tab === 'pos' &&
          (view.purchaseOrders.length === 0 ? (
            <Empty icon={<Truck size={18} />} title="No purchase orders yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th>PO</th>
                    <th>Manufacturer</th>
                    <th>Items</th>
                    <th className="ws-num">Value</th>
                    <th>Expected</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {view.purchaseOrders.map((po) => (
                    <tr key={po.id}>
                      <td className="c-sub">
                        <div className="mono text-[12.5px] font-medium whitespace-nowrap">{po.number}</div>
                        <div className="text-[11.5px] ws-muted">{fmtDate(po.createdAt)}</div>
                      </td>
                      <td className="c-main">{name(po.manufacturerId)}</td>
                      <td className="c-line text-[12.5px]">{po.items.map((i) => `${product(i.productId)?.name} × ${i.qty}`).join(', ')}</td>
                      <td className="c-side ws-num">{rupees(po.total)}</td>
                      <td data-l="Expected" className="c-line text-[12.5px]">{fmtDate(po.expectedDate)}</td>
                      <td className="c-state">
                        <StatusBadge status={po.status} />
                        {po.note && <div className="text-[11px] ws-muted mt-1">{po.note}</div>}
                      </td>
                      <td className="c-acts text-right whitespace-nowrap space-x-1">
                        {(po.status === 'dispatched' || po.status === 'accepted' || po.status === 'sent') && (
                          <button className="ws-btn ws-btn-sm ws-btn-primary" onClick={() => setReceive(po.id)}>
                            <PackageCheck size={13} /> Receive
                          </button>
                        )}
                        {(po.status === 'sent' || po.status === 'accepted') && (
                          <button
                            className="ws-btn ws-btn-sm"
                            onClick={async () => (await confirm.ask(`Cancel ${po.number}?`)) && run('updatePurchaseOrder', { id: po.id, status: 'cancelled' }, `${po.number} cancelled`)}
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </Card>
      {edit && <MfrModal mfr={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {newPo !== null && <PoModal manufacturerId={newPo} onClose={() => setNewPo(null)} />}
      {receive && <ReceiveModal id={receive} onClose={() => setReceive(null)} />}
      {pin && <PinReveal name={pin.name} phone={pin.phone} pin={pin.pin} code={view.tenant.code} onClose={() => setPin(null)} />}
      {confirm.node}
    </div>
  );
};

export const MfrModal: React.FC<{ mfr: Mfr | null; onClose: () => void }> = ({ mfr, onClose }) => {
  const { run } = useOwner();
  const [f, setF] = useState({ name: mfr?.name || '', contactName: mfr?.contactName || '', phone: mfr?.phone || '', email: mfr?.email || '', leadDays: String(mfr?.leadDays ?? 7) });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal
      title={mfr ? `Edit ${mfr.name}` : 'Add manufacturer'}
      onClose={onClose}
      footer={<button className="ws-btn ws-btn-primary" onClick={async () => (await run('saveManufacturer', { ...f, id: mfr?.id }, `${f.name} saved`)) && onClose()}>Save</button>}
    >
      <Field label="Company name">
        <input className="ws-input" value={f.name} onChange={set('name')} autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Contact person">
          <input className="ws-input" value={f.contactName} onChange={set('contactName')} />
        </Field>
        <Field label="Mobile">
          <input className="ws-input" inputMode="tel" value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="Email">
          <input className="ws-input" type="email" value={f.email} onChange={set('email')} />
        </Field>
        <Field label="Days to deliver" hint="Used to set the expected date">
          <input className="ws-input" inputMode="numeric" value={f.leadDays} onChange={set('leadDays')} />
        </Field>
      </div>
    </Modal>
  );
};

const PoModal: React.FC<{ manufacturerId: string; onClose: () => void }> = ({ manufacturerId, onClose }) => {
  const { view, run } = useOwner();
  const [mfr, setMfr] = useState(manufacturerId || view.manufacturers[0]?.id || '');
  const [wh, setWh] = useState(view.warehouses[0]?.id || '');
  const [lines, setLines] = useState<Line[]>([]);
  const products = view.products.filter((p) => !p.manufacturerId || p.manufacturerId === mfr);
  return (
    <Modal
      title="New purchase order"
      wide
      onClose={onClose}
      footer={
        <button
          className="ws-btn ws-btn-primary"
          disabled={!lines.length}
          onClick={async () => (await run<{ number: string }>('createPurchaseOrder', { manufacturerId: mfr, warehouseId: wh, items: lines }, (p) => `${p.number} sent`)) && onClose()}
        >
          Send purchase order
        </button>
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Manufacturer">
          <select className="ws-input" value={mfr} onChange={(e) => { setMfr(e.target.value); setLines([]); }}>
            {view.manufacturers.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Deliver to godown">
          <select className="ws-input" value={wh} onChange={(e) => setWh(e.target.value)}>
            {view.warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name} ({(w.capacity - w.used).toLocaleString('en-IN')} free)</option>
            ))}
          </select>
        </Field>
      </div>
      <OrderBuilder products={products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, price: p.costPrice, stock: p.stock }))} lines={lines} onChange={setLines} showStock />
      <p className="text-[12px] ws-muted">Prices shown are your cost prices. The manufacturer is notified if they have a login.</p>
    </Modal>
  );
};

export const ReceiveModal: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { view, run } = useOwner();
  const po = view.purchaseOrders.find((p) => p.id === id);
  const [wh, setWh] = useState(po?.warehouseId || view.warehouses[0]?.id || '');
  const [qty, setQty] = useState<string[]>(po?.items.map((i) => String(i.qty)) || []);
  if (!po) return null;
  return (
    <Modal
      title={`Receive ${po.number}`}
      onClose={onClose}
      footer={
        <button className="ws-btn ws-btn-primary" onClick={async () => (await run('updatePurchaseOrder', { id, status: 'received', warehouseId: wh, receivedQty: qty.map(Number) }, 'Goods received into stock')) && onClose()}>
          Add to stock
        </button>
      }
    >
      <Field label="Into godown">
        <select className="ws-input" value={wh} onChange={(e) => setWh(e.target.value)}>
          {view.warehouses.map((w) => (
            <option key={w.id} value={w.id}>{w.name} ({(w.capacity - w.used).toLocaleString('en-IN')} free)</option>
          ))}
        </select>
      </Field>
      <div className="space-y-2">
        <div className="ws-label">Count what actually arrived</div>
        {po.items.map((i, idx) => (
          <div key={i.productId} className="flex items-center gap-3">
            <span className="flex-1 text-[13px]">
              {view.products.find((p) => p.id === i.productId)?.name} <span className="ws-muted">(ordered {i.qty})</span>
            </span>
            <input className="ws-input" style={{ width: 90 }} inputMode="numeric" value={qty[idx]} onChange={(e) => setQty(qty.map((q, j) => (j === idx ? e.target.value : q)))} aria-label="Received quantity" />
          </div>
        ))}
      </div>
    </Modal>
  );
};
