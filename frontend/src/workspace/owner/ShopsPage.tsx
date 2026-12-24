import React, { useState } from 'react';
import { Edit3, KeyRound, Phone, Plus, Store } from 'lucide-react';
import { Badge, Card, Empty, Field, fmtDate, Modal, PageHeader, PinReveal, rupees, StatusBadge, toPaise } from '../ui';
import { useOwner } from './OwnerConsole';
import { LocationField } from '../LocationField';

type Shop = ReturnType<typeof useOwner>['view']['retailers'][number];

export const ShopsPage: React.FC = () => {
  const { view } = useOwner();
  const [edit, setEdit] = useState<Shop | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const staffName = (id: string | null) => view.accounts.find((a) => a.id === id)?.name;
  const list = view.retailers.filter((r) => !q || `${r.shopName} ${r.area} ${r.ownerName} ${r.phone}`.toLowerCase().includes(q.toLowerCase()));
  const total = view.retailers.reduce((t, r) => t + r.outstanding, 0);

  return (
    <div>
      <PageHeader
        title="Retail shops"
        subtitle={`${view.retailers.length} shops · they owe you ${rupees(total)} in total`}
        actions={
          <button className="ws-btn ws-btn-primary" onClick={() => setEdit('new')}>
            <Plus size={15} /> Add shop
          </button>
        }
      />
      <Card>
        {view.retailers.length === 0 ? (
          <Empty icon={<Store size={18} />} title="No shops yet" body="Add the retail shops you supply, with their credit limit and how many days they get to pay." action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => setEdit('new')}>Add shop</button>} />
        ) : (
          <>
            <div className="p-3 border-b border-[var(--line)]">
              <input className="ws-input" style={{ maxWidth: 320, height: 34 }} placeholder="Search shop, area, owner or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search shops" />
            </div>
            <div className="overflow-x-auto">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th>Shop</th>
                    <th>Area</th>
                    <th className="ws-num">Credit</th>
                    <th className="ws-num">Owes</th>
                    <th>Collector</th>
                    <th>Login</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                      <td className="c-main">
                        <div className="font-medium">{r.shopName}</div>
                        <div className="text-[11.5px] ws-muted">{r.ownerName} · {r.phone}</div>
                      </td>
                      <td data-l="Area" className="text-[12.5px]">{r.area || '—'}</td>
                      <td data-l="Credit" className="ws-num text-[12.5px]">
                        {r.creditLimit ? rupees(r.creditLimit) : 'Cash'}
                        <div className="ws-muted text-[11px] max-sm:inline max-sm:ml-1">{r.creditDays} days</div>
                      </td>
                      <td data-l="Owes" className="c-side ws-num">
                        <span className="font-medium">{rupees(r.outstanding)}</span>
                        {r.overdue > 0 && <div><Badge tone="bad">{rupees(r.overdue)} late</Badge></div>}
                        {r.advance > 0 && <div><Badge tone="good">{rupees(r.advance)} advance</Badge></div>}
                      </td>
                      <td data-l="Collector" className="text-[12.5px]">{staffName(r.collectorId) || <span className="ws-faint">—</span>}</td>
                      <td data-l="Login">{r.hasLogin ? <Badge tone="good">Active</Badge> : <span className="text-[12px] ws-faint">None</span>}</td>
                      <td className="c-edit text-right">
                        <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={(e) => { e.stopPropagation(); setEdit(r); }} aria-label={`Edit ${r.shopName}`}>
                          <Edit3 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
      {edit && <ShopModal shop={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {open && <ShopDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
};

export const ShopModal: React.FC<{ shop: Shop | null; onClose: () => void }> = ({ shop, onClose }) => {
  const { view, run } = useOwner();
  const staff = (cats: string[]) => view.accounts.filter((a) => a.role === 'staff' && a.active && cats.includes(a.staffCategory || ''));
  const [f, setF] = useState({
    shopName: shop?.shopName || '',
    ownerName: shop?.ownerName || '',
    phone: shop?.phone || '',
    area: shop?.area || '',
    address: shop?.address || '',
    gstin: shop?.gstin || '',
    creditLimit: shop ? String(shop.creditLimit / 100) : '',
    creditDays: shop ? String(shop.creditDays) : '15',
    salesStaffId: shop?.salesStaffId || '',
    collectorId: shop?.collectorId || '',
  });
  const [at, setAt] = useState({ lat: shop?.lat ?? null, lng: shop?.lng ?? null });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const ok = await run('saveRetailer', { ...f, ...at, id: shop?.id, creditLimit: toPaise(f.creditLimit || '0') }, `${f.shopName} saved`);
    if (ok) onClose();
  };
  return (
    <Modal title={shop ? `Edit ${shop.shopName}` : 'Add shop'} onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={() => void save()}>Save shop</button>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shop name" className="col-span-2">
          <input className="ws-input" value={f.shopName} onChange={set('shopName')} autoFocus />
        </Field>
        <Field label="Owner name">
          <input className="ws-input" value={f.ownerName} onChange={set('ownerName')} />
        </Field>
        <Field label="Mobile">
          <input className="ws-input" inputMode="tel" value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="Area / route">
          <input className="ws-input" value={f.area} onChange={set('area')} placeholder="e.g. Jayanagar" />
        </Field>
        <Field label="GSTIN (optional)">
          <input className="ws-input mono uppercase" value={f.gstin} onChange={set('gstin')} maxLength={15} />
        </Field>
        <Field label="Address" className="col-span-2">
          <input className="ws-input" value={f.address} onChange={set('address')} />
        </Field>
        <div className="col-span-2">
          <LocationField value={at} onChange={setAt} hint="Needed to plan delivery routes. Your team can also pin it from the shop." />
        </div>
        <Field label="Credit limit (₹)" hint="0 means cash only">
          <input className="ws-input" inputMode="decimal" value={f.creditLimit} onChange={set('creditLimit')} />
        </Field>
        <Field label="Days to pay">
          <input className="ws-input" inputMode="numeric" value={f.creditDays} onChange={set('creditDays')} />
        </Field>
        <Field label="Salesperson">
          <select className="ws-input" value={f.salesStaffId} onChange={set('salesStaffId')}>
            <option value="">None</option>
            {staff(['sales']).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Collects payment">
          <select className="ws-input" value={f.collectorId} onChange={set('collectorId')}>
            <option value="">None</option>
            {staff(['collection', 'delivery']).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
};

export const ShopDetail: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { view, run } = useOwner();
  const r = view.retailers.find((x) => x.id === id);
  const [pay, setPay] = useState({ amount: '', mode: 'upi', reference: '' });
  const [pin, setPin] = useState<{ pin: string; phone: string | null } | null>(null);
  if (!r) return null;
  const invoices = view.invoices.filter((i) => i.retailerId === id);
  const payments = view.payments.filter((p) => p.retailerId === id);
  const orders = view.orders.filter((o) => o.retailerId === id).slice(0, 5);

  const record = async () => {
    const ok = await run('recordPayment', { retailerId: id, amount: toPaise(pay.amount || '0'), mode: pay.mode, reference: pay.reference }, 'Payment recorded against the oldest bills');
    if (ok) setPay({ amount: '', mode: 'upi', reference: '' });
  };
  const login = async () => {
    const res = await run<{ pin: string; account: { phone: string | null } }>('grantLogin', { role: 'retailer', refId: id });
    if (res) setPin({ pin: res.pin, phone: res.account.phone });
  };

  return (
    <Modal title={r.shopName} onClose={onClose} wide>
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="ws-card p-3">
          <div className="text-[11.5px] ws-muted">Owes</div>
          <div className="ws-kpi-value text-[19px]">{rupees(r.outstanding)}</div>
          {r.overdue > 0 && <div className="text-[11.5px] text-[var(--red)]">{rupees(r.overdue)} overdue</div>}
        </div>
        <div className="ws-card p-3">
          <div className="text-[11.5px] ws-muted">Credit</div>
          <div className="ws-kpi-value text-[19px]">{r.creditLimit ? rupees(r.creditLimit) : 'Cash only'}</div>
          <div className="text-[11.5px] ws-muted">{r.creditDays} days to pay</div>
        </div>
        <div className="ws-card p-3 space-y-1.5">
          <div className="text-[11.5px] ws-muted">Contact</div>
          <a href={`tel:${r.phone}`} className="flex items-center gap-1.5 text-[13px] font-medium"><Phone size={13} /> {r.phone}</a>
          <button className="ws-btn ws-btn-sm" onClick={() => void login()}>
            <KeyRound size={13} /> {r.hasLogin ? 'Reset shop PIN' : 'Give shop a login'}
          </button>
        </div>
      </div>

      <div className="ws-card p-3">
        <div className="text-[12.5px] font-medium mb-2">Record a payment</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input className="ws-input" placeholder="Amount ₹" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} aria-label="Amount" />
          <select className="ws-input" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} aria-label="Mode">
            <option value="upi">UPI</option>
            <option value="bank">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
          </select>
          <input className="ws-input" placeholder="Reference (optional)" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} aria-label="Reference" />
          <button className="ws-btn ws-btn-primary" onClick={() => void record()} disabled={!pay.amount}>Save payment</button>
        </div>
      </div>

      <div>
        <div className="text-[12.5px] font-medium mb-2">Bills</div>
        {invoices.length === 0 ? (
          <div className="text-[13px] ws-muted">No bills yet.</div>
        ) : (
          <div className="ws-card overflow-x-auto">
            <table className="ws-table ws-cards">
              <thead>
                <tr>
                  <th>Bill</th>
                  <th>Date</th>
                  <th>Due</th>
                  <th className="ws-num">Amount</th>
                  <th className="ws-num">Paid</th>
                  <th className="ws-num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td className="c-main mono text-[12.5px]">{i.number}</td>
                    <td data-l="Date" className="text-[12.5px]">{fmtDate(i.date)}</td>
                    <td data-l="Due" className={`text-[12.5px] ${i.daysOverdue && i.outstanding ? 'text-[var(--red)]' : ''}`}>
                      {fmtDate(i.dueDate)}
                      {i.daysOverdue > 0 && i.outstanding > 0 ? ` · ${i.daysOverdue}d late` : ''}
                    </td>
                    <td data-l="Amount" className="ws-num">{rupees(i.amount)}</td>
                    <td data-l="Paid" className="ws-num ws-muted">{rupees(i.paid)}</td>
                    <td className="c-side ws-num font-medium">{i.outstanding ? rupees(i.outstanding) : <Badge tone="good">Paid</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <div className="text-[12.5px] font-medium mb-2">Payments</div>
          <ul className="ws-card divide-y divide-[var(--line)]">
            {payments.length === 0 && <li className="p-3 text-[13px] ws-muted">None yet.</li>}
            {payments.slice(0, 8).map((p) => (
              <li key={p.id} className="p-3 flex justify-between text-[13px]">
                <span>
                  {fmtDate(p.date)} · {p.mode.toUpperCase()} · {p.collectedByName}
                </span>
                <span className="font-medium tabular-nums">{rupees(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="text-[12.5px] font-medium mb-2">Recent orders</div>
          <ul className="ws-card divide-y divide-[var(--line)]">
            {orders.length === 0 && <li className="p-3 text-[13px] ws-muted">None yet.</li>}
            {orders.map((o) => (
              <li key={o.id} className="p-3 flex justify-between items-center text-[13px]">
                <span className="mono">{o.number}</span>
                <span className="flex items-center gap-2">
                  {rupees(o.total)} <StatusBadge status={o.status} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {pin && <PinReveal name={r.shopName} phone={pin.phone} pin={pin.pin} code={view.tenant.code} onClose={() => setPin(null)} />}
    </Modal>
  );
};
