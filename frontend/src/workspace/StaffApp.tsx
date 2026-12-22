import React, { useState } from 'react';
import { Bell, Briefcase, CheckCircle2, Circle, Clock, FileText, LogIn, LogOut, MapPin, Phone, PlayCircle, Sun } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import type { StaffView } from './api';
import { NotificationList } from './Notifications';
import { Line, OrderBuilder } from './OrderBuilder';
import { Avatar, Badge, Card, CATEGORY_LABEL, Empty, Field, fmtDate, fmtTime, greeting, Modal, rupees, StatusBadge, toPaise, useWs } from './ui';
import { currentPosition } from './LocationField';

const useStaff = () => {
  const ws = useWs();
  return { ...ws, view: ws.view as StaffView };
};

type Tab = 'today' | 'work' | 'report' | 'alerts';

const WORK_LABEL: Record<string, string> = {
  delivery: 'Deliveries',
  collection: 'Collect',
  sales: 'Book orders',
  banking: 'Deposits',
  labour: 'Godown',
  supervisor: 'Godown',
};

/** Phone-first app for staff: attendance, today's work, their category's job, and the day report. */
export const StaffApp: React.FC = () => {
  const { view, logout, run } = useStaff();
  const [tab, setTab] = useState<Tab>('today');
  const unread = view.notifications.filter((n) => !n.read).length;
  const cat = view.category || 'labour';

  const tabs: { id: Tab; label: string; icon: React.ReactNode; dot?: number }[] = [
    { id: 'today', label: 'Today', icon: <Sun size={19} /> },
    { id: 'work', label: WORK_LABEL[cat], icon: <Briefcase size={19} /> },
    { id: 'report', label: 'Report', icon: <FileText size={19} /> },
    { id: 'alerts', label: 'Alerts', icon: <Bell size={19} />, dot: unread },
  ];

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 bg-[var(--panel)]/95 backdrop-blur border-b border-[var(--line)]">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center gap-3">
          <Avatar name={view.me.name} size={32} />
          <div className="flex-1 min-w-0">
            <div className="text-[14px] font-semibold truncate">{view.me.name}</div>
            <div className="text-[11.5px] ws-muted truncate">
              {CATEGORY_LABEL[cat]} · {view.tenant.companyName}
            </div>
          </div>
          <ThemeToggle compact />
          <button className="ws-btn ws-btn-ghost ws-btn-sm" onClick={logout} aria-label="Log out">
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <main className="max-w-xl mx-auto px-4 py-4 space-y-4 ws-fade-in" key={tab}>
        {tab === 'today' && <TodayTab goWork={() => setTab('work')} />}
        {tab === 'work' && <WorkTab />}
        {tab === 'report' && <ReportTab />}
        {tab === 'alerts' && (
          <Card title="Notifications" action={unread ? <button className="ws-btn ws-btn-sm" onClick={() => void run('readNotifications', {})}>Mark read</button> : undefined}>
            <NotificationList />
          </Card>
        )}
      </main>
      <nav className="ws-bottom-nav" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={tab === t.id ? 'is-active' : ''} aria-current={tab === t.id ? 'page' : undefined}>
            {t.icon}
            {t.label}
            {t.dot ? <span className="ws-dot">{t.dot}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  );
};

/* -------------------------------- Today -------------------------------- */

const TodayTab: React.FC<{ goWork: () => void }> = ({ goWork }) => {
  const { view, run } = useStaff();
  const att = view.attendance.find((a) => a.date === view.today);
  const mine = view.tasks.filter((t) => t.dueDate <= view.today && (t.status !== 'done' || t.completedAt?.slice(0, 10) === view.today || t.dueDate === view.today));
  const open = mine.filter((t) => t.status !== 'done');
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const s = view.daySummary;

  return (
    <>
      <div>
        <h1 className="ws-h1">{greeting()}, {view.me.name.split(' ')[0]}</h1>
        <p className="text-[13px] ws-muted mt-0.5">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}
        </p>
      </div>

      <Card pad>
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-full flex items-center justify-center ${att?.checkIn ? 'bg-[var(--green-soft)] text-[var(--green)]' : 'bg-[var(--amber-soft)] text-[var(--amber)]'}`}>
            <Clock size={20} />
          </div>
          <div className="flex-1">
            <div className="font-semibold text-[14px]">{att?.checkIn ? (att.checkOut ? 'Day finished' : 'You are checked in') : 'Mark your attendance'}</div>
            <div className="text-[12.5px] ws-muted">
              {att?.checkIn ? `In at ${fmtTime(att.checkIn)}${att.checkOut ? ` · out at ${fmtTime(att.checkOut)}` : ''}` : 'Check in when you start work'}
            </div>
          </div>
          {!att?.checkIn && (
            <button className="ws-btn ws-btn-primary" onClick={() => void run('checkIn', {}, 'Checked in. Have a good day!')}>
              <LogIn size={15} /> Check in
            </button>
          )}
          {att?.checkIn && !att.checkOut && (
            <button className="ws-btn" onClick={() => void run('checkOut', {}, 'Checked out')}>
              Check out
            </button>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Tasks left" value={String(open.length)} />
        <MiniStat label="Delivered" value={String(s.deliveries.length)} />
        <MiniStat label={view.myCollections.length || view.category === 'collection' ? 'Collected' : 'Booked'} value={view.myCollections.length || view.category === 'collection' ? rupees(s.collectedTotal) : String(s.ordersBooked.length)} />
      </div>
      {s.cashInHand > 0 && (
        <div className="rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)] px-4 py-3 text-[13px]">
          You are holding <b>{rupees(s.cashInHand)}</b> in cash/cheques. Hand it to banking or deposit it today.
        </div>
      )}

      <Card title={`Today's work · ${open.length} left`} action={<button className="ws-btn ws-btn-sm" onClick={goWork}>{WORK_LABEL[view.category || 'labour']}</button>}>
        {mine.length === 0 ? (
          <Empty icon={<CheckCircle2 size={18} />} title="No tasks yet" body="Your owner's tasks for you will appear here with a notification." />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {mine.map((t) => {
              const shop = view.retailers.find((r) => r.id === t.retailerId);
              const late = t.status !== 'done' && t.dueDate < view.today;
              return (
                <li key={t.id} className="px-4 py-3.5 flex gap-3">
                  <button
                    onClick={() => {
                      if (t.status === 'done') return;
                      setNoteFor(t.id);
                      setNote(t.note);
                    }}
                    aria-label={t.status === 'done' ? 'Done' : `Finish ${t.title}`}
                    className="mt-0.5"
                  >
                    {t.status === 'done' ? <CheckCircle2 size={22} className="text-[var(--green)]" /> : t.status === 'in_progress' ? <PlayCircle size={22} className="text-[var(--slate)]" /> : <Circle size={22} className="ws-faint" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-[14px] font-medium leading-snug ${t.status === 'done' ? 'line-through ws-muted' : ''}`}>{t.title}</div>
                    {t.details && <div className="text-[12.5px] ws-muted mt-0.5">{t.details}</div>}
                    {shop && (
                      <div className="text-[12px] ws-muted mt-1 flex flex-wrap gap-x-3">
                        <span className="inline-flex items-center gap-1"><MapPin size={11} /> {shop.shopName}, {shop.area}</span>
                        <a href={`tel:${shop.phone}`} className="inline-flex items-center gap-1 text-[var(--ink)]"><Phone size={11} /> Call</a>
                      </div>
                    )}
                    {late && <div className="text-[11.5px] text-[var(--red)] mt-1">Was due {fmtDate(t.dueDate)}</div>}
                    {t.status === 'todo' && !t.orderId && (
                      <button className="ws-btn ws-btn-sm mt-2" onClick={() => void run('updateTask', { id: t.id, status: 'in_progress' }, 'Started')}>
                        Start
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {noteFor && (
        <Modal
          title="Mark as done"
          onClose={() => setNoteFor(null)}
          footer={
            <button className="ws-btn ws-btn-primary" onClick={async () => (await run('updateTask', { id: noteFor, status: 'done', note }, 'Task done. Your owner has been told.')) && setNoteFor(null)}>
              Done
            </button>
          }
        >
          <Field label="Anything to tell the owner? (optional)">
            <textarea className="ws-input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 3 jars broken, kept aside" />
          </Field>
        </Modal>
      )}
    </>
  );
};

const MiniStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="ws-card p-3 text-center">
    <div className="text-[11px] ws-muted">{label}</div>
    <div className="font-semibold text-[16px] mt-0.5 tabular-nums">{value}</div>
  </div>
);

/* --------------------------------- Work --------------------------------- */

const WorkTab: React.FC = () => {
  const { view } = useStaff();
  switch (view.category) {
    case 'delivery':
      return <Deliveries />;
    case 'collection':
      return <Collect />;
    case 'sales':
      return <Sales />;
    case 'banking':
      return <Banking />;
    default:
      return <Godown />;
  }
};

const PaymentModal: React.FC<{ retailerId: string; suggested?: number; onClose: () => void }> = ({ retailerId, suggested, onClose }) => {
  const { view, run } = useStaff();
  const shop = view.retailers.find((r) => r.id === retailerId);
  const [f, setF] = useState({ amount: suggested ? String(suggested / 100) : '', mode: 'cash', reference: '', note: '' });
  return (
    <Modal
      title={`Payment from ${shop?.shopName}`}
      onClose={onClose}
      footer={
        <button
          className="ws-btn ws-btn-primary ws-btn-lg w-full"
          disabled={!f.amount}
          onClick={async () => (await run('recordPayment', { retailerId, ...f, amount: toPaise(f.amount) }, 'Payment saved. The shop gets a receipt.')) && onClose()}
        >
          Save payment
        </button>
      }
    >
      {shop?.outstanding !== undefined && <div className="text-[13px] ws-muted">Shop owes {rupees(shop.outstanding)} in total.</div>}
      <Field label="Amount received (₹)">
        <input className="ws-input ws-btn-lg" style={{ fontSize: 18 }} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} autoFocus />
      </Field>
      <div className="grid grid-cols-4 gap-1.5">
        {(['cash', 'upi', 'cheque', 'bank'] as const).map((m) => (
          <button key={m} type="button" onClick={() => setF({ ...f, mode: m })} className={`ws-btn ${f.mode === m ? 'ws-btn-primary' : ''}`}>
            {m === 'upi' ? 'UPI' : m === 'bank' ? 'Bank' : m[0].toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
      {f.mode !== 'cash' && (
        <Field label={f.mode === 'cheque' ? 'Cheque number' : 'UPI / transaction reference'}>
          <input className="ws-input" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        </Field>
      )}
      <Field label="Note (optional)">
        <input className="ws-input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
    </Modal>
  );
};

/** Saves where the shop really is, while the delivery agent is standing in front of it. */
const PinShop: React.FC<{ id: string }> = ({ id }) => {
  const { run, toast } = useStaff();
  const [busy, setBusy] = useState(false);
  const pin = async () => {
    setBusy(true);
    try {
      const at = await currentPosition();
      await run('setShopLocation', { id, ...at }, 'Shop pinned on the map. Thank you!');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read your location', true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="ws-btn w-full mt-2" disabled={busy} onClick={() => void pin()}>
      <MapPin size={14} /> {busy ? 'Finding you…' : "I'm at the shop: save its location"}
    </button>
  );
};

const Deliveries: React.FC = () => {
  const { view, run } = useStaff();
  const [collect, setCollect] = useState<{ retailerId: string; amount: number } | null>(null);
  const pending = view.deliveries.filter((d) => d.status !== 'delivered');
  const done = view.deliveries.filter((d) => d.status === 'delivered').slice(0, 10);
  const pname = (id: string) => view.products.find((p) => p.id === id);
  return (
    <>
      <h2 className="ws-h1 text-[19px]">Deliveries · {pending.length} to go</h2>
      {pending.length === 0 && <Card><Empty title="No deliveries right now" body="New deliveries come with a notification." /></Card>}
      {pending.map((d) => {
        const shop = view.retailers.find((r) => r.id === d.retailerId);
        return (
          <Card key={d.id} pad>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-[15px]">{d.routeSeq ? <span className="ws-badge ws-badge-ink mr-2">Stop {d.routeSeq}</span> : null}{shop?.shopName}</div>
                <div className="text-[12.5px] ws-muted">{shop?.address || shop?.area}</div>
              </div>
              <span className="mono text-[12px] ws-muted">{d.number}</span>
            </div>
            <ul className="mt-3 text-[13.5px] space-y-1">
              {d.items.map((i) => (
                <li key={i.productId} className="flex justify-between">
                  <span>{pname(i.productId)?.name}</span>
                  <span className="font-medium">× {i.qty} {pname(i.productId)?.unit}</span>
                </li>
              ))}
            </ul>
            {d.amountDue > 0 && <div className="mt-3 text-[13px]">Bill to collect: <b>{rupees(d.amountDue)}</b></div>}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <a href={`tel:${shop?.phone}`} className="ws-btn"><Phone size={14} /> Call</a>
              <a href={shop?.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}` : `https://maps.google.com/?q=${encodeURIComponent(`${shop?.address || ''} ${shop?.area || ''}`)}`} target="_blank" rel="noreferrer" className="ws-btn"><MapPin size={14} /> Map</a>
              <button className="ws-btn" onClick={() => setCollect({ retailerId: d.retailerId, amount: d.amountDue })}>₹ Collect</button>
            </div>
            {shop && shop.lat == null && <PinShop id={shop.id} />}
            <button className="ws-btn ws-btn-primary ws-btn-lg w-full mt-2" onClick={() => void run('markDelivered', { id: d.id }, `${d.number} delivered`)}>
              <CheckCircle2 size={16} /> Mark delivered
            </button>
          </Card>
        );
      })}
      {done.length > 0 && (
        <Card title="Delivered">
          <ul className="divide-y divide-[var(--line)]">
            {done.map((d) => (
              <li key={d.id} className="px-4 py-2.5 flex justify-between text-[13px]">
                <span>{view.retailers.find((r) => r.id === d.retailerId)?.shopName}</span>
                <span className="ws-muted">{d.deliveredAt ? fmtTime(d.deliveredAt) : ''}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {collect && <PaymentModal retailerId={collect.retailerId} suggested={collect.amount} onClose={() => setCollect(null)} />}
    </>
  );
};

const Collect: React.FC = () => {
  const { view } = useStaff();
  const [shop, setShop] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const owing = view.retailers.filter((r) => (r.outstanding || 0) > 0 && (!q || `${r.shopName} ${r.area}`.toLowerCase().includes(q.toLowerCase())));
  const mine = owing.filter((r) => r.mine);
  const others = owing.filter((r) => !r.mine);
  const today = view.myCollections.filter((p) => p.date === view.today);
  const List = ({ rows }: { rows: typeof owing }) => (
    <ul className="divide-y divide-[var(--line)]">
      {rows.map((r) => (
        <li key={r.id} className="px-4 py-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="font-medium text-[14px] truncate">{r.shopName}</div>
            <div className="text-[12px] ws-muted">{r.area} · <a href={`tel:${r.phone}`}>{r.phone}</a></div>
          </div>
          <div className="text-right">
            <div className="font-semibold tabular-nums">{rupees(r.outstanding || 0)}</div>
            <button className="ws-btn ws-btn-sm ws-btn-primary mt-1" onClick={() => setShop(r.id)}>Collect</button>
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <h2 className="ws-h1 text-[19px]">Collections</h2>
      <input className="ws-input" placeholder="Search shop or area" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search shops" />
      <Card title={`My shops · ${mine.length}`}>{mine.length ? <List rows={mine} /> : <Empty title="None of your shops owe money" />}</Card>
      {others.length > 0 && <Card title="Other shops that owe">{<List rows={others} />}</Card>}
      <Card title={`Collected today · ${rupees(today.reduce((t, p) => t + p.amount, 0))}`}>
        {today.length === 0 ? (
          <div className="p-4 text-[13px] ws-muted">Nothing yet.</div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {today.map((p) => (
              <li key={p.id} className="px-4 py-2.5 flex justify-between text-[13px]">
                <span>{view.retailers.find((r) => r.id === p.retailerId)?.shopName} · {p.mode.toUpperCase()}</span>
                <span className="font-medium">{rupees(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {shop && <PaymentModal retailerId={shop} onClose={() => setShop(null)} />}
    </>
  );
};

const Sales: React.FC = () => {
  const { view, run } = useStaff();
  const [shopId, setShopId] = useState(view.retailers.find((r) => r.mine)?.id || view.retailers[0]?.id || '');
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const [addShop, setAddShop] = useState(false);
  const [collect, setCollect] = useState(false);
  const [f, setF] = useState({ shopName: '', ownerName: '', phone: '', area: '', address: '' });
  const pname = (id: string) => view.products.find((p) => p.id === id)?.name;
  return (
    <>
      <h2 className="ws-h1 text-[19px]">Book an order</h2>
      <Card pad>
        <Field label="Shop">
          <select className="ws-input" value={shopId} onChange={(e) => setShopId(e.target.value)}>
            {view.retailers.map((r) => (
              <option key={r.id} value={r.id}>{r.shopName} · {r.area}{r.mine ? ' (yours)' : ''}</option>
            ))}
          </select>
        </Field>
        <div className="flex gap-2 mt-2">
          <button className="ws-btn ws-btn-sm" onClick={() => setAddShop(true)}>+ New shop</button>
          <button className="ws-btn ws-btn-sm" onClick={() => setCollect(true)} disabled={!shopId}>₹ Record payment</button>
        </div>
        <div className="mt-4">
          <OrderBuilder products={view.products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit }))} lines={lines} onChange={setLines} />
        </div>
        <Field label="Note (optional)" className="mt-3">
          <input className="ws-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. send with tomorrow's van" />
        </Field>
        <button
          className="ws-btn ws-btn-primary ws-btn-lg w-full mt-3"
          disabled={!lines.length || !shopId}
          onClick={async () => {
            if (await run<{ number: string }>('createOrder', { retailerId: shopId, items: lines, note }, (o) => `${o.number} sent to the owner for approval`)) {
              setLines([]);
              setNote('');
            }
          }}
        >
          Send order for approval
        </button>
        <p className="text-[11.5px] ws-muted mt-2">Prices are set by the owner when the order is approved.</p>
      </Card>
      <Card title="Orders I booked">
        {view.ordersBooked.length === 0 ? (
          <div className="p-4 text-[13px] ws-muted">None yet.</div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {view.ordersBooked.slice(0, 15).map((o) => (
              <li key={o.id} className="px-4 py-3">
                <div className="flex justify-between items-center">
                  <span className="font-medium text-[13.5px]">{view.retailers.find((r) => r.id === o.retailerId)?.shopName}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="text-[12px] ws-muted mt-0.5">{o.number} · {fmtDate(o.createdAt)} · {o.items.map((i) => `${pname(i.productId)} × ${i.qty}`).join(', ')}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {addShop && (
        <Modal
          title="Add a new shop"
          onClose={() => setAddShop(false)}
          footer={
            <button
              className="ws-btn ws-btn-primary"
              onClick={async () => {
                const r = await run<{ id: string }>('saveRetailer', f, 'Shop added. The owner will set its credit terms.');
                if (r) {
                  setShopId(r.id);
                  setAddShop(false);
                }
              }}
            >
              Add shop
            </button>
          }
        >
          {(['shopName', 'ownerName', 'phone', 'area', 'address'] as const).map((k) => (
            <Field key={k} label={{ shopName: 'Shop name', ownerName: 'Owner name', phone: 'Mobile', area: 'Area', address: 'Address' }[k]}>
              <input className="ws-input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode={k === 'phone' ? 'tel' : undefined} />
            </Field>
          ))}
        </Modal>
      )}
      {collect && <PaymentModal retailerId={shopId} onClose={() => setCollect(false)} />}
    </>
  );
};

const Banking: React.FC = () => {
  const { view, run } = useStaff();
  const [sel, setSel] = useState<string[]>([]);
  const [ref, setRef] = useState('');
  const pending = view.pendingDeposits;
  const total = pending.filter((p) => sel.includes(p.id)).reduce((t, p) => t + p.amount, 0);
  return (
    <>
      <h2 className="ws-h1 text-[19px]">Deposit to bank</h2>
      <p className="text-[13px] ws-muted -mt-2">Collect the cash and cheques from staff, deposit them, then record the slip number here.</p>
      <Card title={`With staff · ${rupees(pending.reduce((t, p) => t + p.amount, 0))}`}>
        {pending.length === 0 ? (
          <Empty title="Nothing waiting" body="All collected cash and cheques are already in the bank." />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {pending.map((p) => (
              <li key={p.id}>
                <label className="px-4 py-3 flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-medium">{p.collectedByName} · {p.mode.toUpperCase()}</span>
                    <span className="block text-[12px] ws-muted">{view.retailers.find((r) => r.id === p.retailerId)?.shopName} · {p.number} · {fmtDate(p.date)}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{rupees(p.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {pending.length > 0 && (
        <Card pad>
          <Field label="Bank slip / reference number">
            <input className="ws-input" value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <button
            className="ws-btn ws-btn-primary ws-btn-lg w-full mt-3"
            disabled={!sel.length || !ref.trim()}
            onClick={async () => {
              if (await run('depositPayments', { paymentIds: sel, reference: ref }, `${rupees(total)} recorded as deposited`)) {
                setSel([]);
                setRef('');
              }
            }}
          >
            Deposited {sel.length ? rupees(total) : ''}
          </button>
        </Card>
      )}
      <Card title="My deposits">
        {view.daySummary.depositsMade.length === 0 ? (
          <div className="p-4 text-[13px] ws-muted">None today.</div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {view.daySummary.depositsMade.map((d) => (
              <li key={d.number} className="px-4 py-2.5 flex justify-between text-[13px]">
                <span>{d.number} · {d.ref}</span>
                <span className="font-medium">{rupees(d.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
};

const Godown: React.FC = () => {
  const { view, run } = useStaff();
  const [adj, setAdj] = useState<{ productId: string; mode: 'in' | 'adjust' } | null>(null);
  const [f, setF] = useState({ warehouseId: view.warehouses[0]?.id || '', qty: '', reason: '' });
  const [q, setQ] = useState('');
  const products = view.products.filter((p) => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));
  const pname = (id: string) => view.products.find((p) => p.id === id)?.name;
  return (
    <>
      <h2 className="ws-h1 text-[19px]">Godown</h2>
      {view.purchaseOrdersToReceive.length > 0 && (
        <Card title="Goods arriving">
          <ul className="divide-y divide-[var(--line)]">
            {view.purchaseOrdersToReceive.map((po) => (
              <li key={po.id} className="px-4 py-3">
                <div className="flex justify-between items-center">
                  <span className="font-medium text-[14px]">{po.manufacturer}</span>
                  <StatusBadge status={po.status} />
                </div>
                <div className="text-[12.5px] ws-muted mt-0.5">{po.number} · expected {fmtDate(po.expectedDate)}</div>
                <div className="text-[13px] mt-1">{po.items.map((i) => `${pname(i.productId)} × ${i.qty}`).join(', ')}</div>
                <button className="ws-btn ws-btn-sm ws-btn-primary mt-2" onClick={() => void run('updatePurchaseOrder', { id: po.id, status: 'received' }, 'Received and added to stock')}>
                  Received in full
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <input className="ws-input" placeholder="Search product" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
      <Card title="Stock">
        <ul className="divide-y divide-[var(--line)]">
          {products.map((p) => (
            <li key={p.id} className="px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-medium truncate">{p.name}</div>
                <div className="text-[12px] ws-muted">{p.sku}</div>
              </div>
              <div className="text-right">
                <div className={`font-semibold tabular-nums ${p.reorderLevel && p.stock <= p.reorderLevel ? 'text-[var(--amber)]' : ''}`}>
                  {p.stock} {p.unit}
                </div>
                <div className="flex gap-1 mt-1">
                  <button className="ws-btn ws-btn-sm" onClick={() => setAdj({ productId: p.id, mode: 'in' })}>+ In</button>
                  <button className="ws-btn ws-btn-sm" onClick={() => setAdj({ productId: p.id, mode: 'adjust' })}>Fix count</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {adj && (
        <Modal
          title={`${adj.mode === 'in' ? 'Stock in' : 'Correct the count'}: ${pname(adj.productId)}`}
          onClose={() => setAdj(null)}
          footer={
            <button
              className="ws-btn ws-btn-primary"
              onClick={async () => {
                const ok =
                  adj.mode === 'in'
                    ? await run('stockIn', { productId: adj.productId, warehouseId: f.warehouseId, qty: Number(f.qty), reason: f.reason || 'Stock in' }, 'Stock added; the owner has been told')
                    : await run('adjustStock', { productId: adj.productId, warehouseId: f.warehouseId, delta: Number(f.qty), reason: f.reason }, 'Count corrected; the owner has been told');
                if (ok) {
                  setAdj(null);
                  setF({ ...f, qty: '', reason: '' });
                }
              }}
            >
              Save
            </button>
          }
        >
          <Field label="Godown">
            <select className="ws-input" value={f.warehouseId} onChange={(e) => setF({ ...f, warehouseId: e.target.value })}>
              {view.warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </Field>
          <Field label={adj.mode === 'in' ? 'Quantity received' : 'Change (+ found extra, − missing or broken)'}>
            <input className="ws-input" inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} autoFocus placeholder={adj.mode === 'adjust' ? 'e.g. -3' : ''} />
          </Field>
          <Field label="Reason">
            <input className="ws-input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={adj.mode === 'adjust' ? 'e.g. 3 jars broken while unloading' : 'e.g. Return from shop'} />
          </Field>
        </Modal>
      )}
    </>
  );
};

/* -------------------------------- Report -------------------------------- */

const ReportTab: React.FC = () => {
  const { view, run } = useStaff();
  const s = view.daySummary;
  const sent = view.reports.find((r) => r.date === view.today);
  const [notes, setNotes] = useState(sent?.notes || '');
  return (
    <>
      <div>
        <h2 className="ws-h1 text-[19px]">End-of-day report</h2>
        <p className="text-[13px] ws-muted mt-0.5">Filled in from today's work. Check it, add notes, and send it to the owner.</p>
      </div>
      {sent && <div className="rounded-xl bg-[var(--green-soft)] text-[var(--green)] px-4 py-3 text-[13px]">Sent at {fmtTime(sent.submittedAt)}. You can send it again if anything changes.</div>}
      <Card pad>
        <div className="grid grid-cols-2 gap-2">
          <MiniStat label="Hours" value={s.hoursWorked !== null ? String(s.hoursWorked) : '—'} />
          <MiniStat label="Tasks done" value={`${s.tasksDone.length}/${s.tasksDone.length + s.tasksPending.length}`} />
          <MiniStat label="Delivered" value={String(s.deliveries.length)} />
          <MiniStat label="Collected" value={rupees(s.collectedTotal)} />
        </div>
        {s.collections.length > 0 && (
          <div className="mt-4">
            <div className="ws-label">Collections</div>
            {s.collections.map((c) => (
              <div key={c.number} className="flex justify-between text-[13px] py-0.5">
                <span>{c.shopName} · {c.mode.toUpperCase()}</span>
                <span className="font-medium">{rupees(c.amount)}</span>
              </div>
            ))}
            {s.cashInHand > 0 && <div className="text-[12.5px] text-[var(--amber)] mt-1">Cash/cheques still with you: {rupees(s.cashInHand)}</div>}
          </div>
        )}
        {s.outstandingAtShops.length > 0 && (
          <div className="mt-4">
            <div className="ws-label">Bills still outstanding at your shops</div>
            {s.outstandingAtShops.map((o) => (
              <div key={o.shopName} className="flex justify-between text-[13px] py-0.5">
                <span>{o.shopName}</span>
                <span>{rupees(o.outstanding)}</span>
              </div>
            ))}
          </div>
        )}
        {s.tasksPending.length > 0 && (
          <div className="mt-4">
            <div className="ws-label">Not finished</div>
            {s.tasksPending.map((t) => (
              <div key={t.id} className="text-[13px] text-[var(--red)]">• {t.title}</div>
            ))}
          </div>
        )}
        <Field label="Notes for the owner" className="mt-4">
          <textarea className="ws-input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Problems, shop requests, stock issues…" />
        </Field>
        <button className="ws-btn ws-btn-primary ws-btn-lg w-full mt-3" onClick={() => void run('submitReport', { notes }, 'Report sent. Thank you!')}>
          {sent ? 'Send updated report' : 'Send report & check out'}
        </button>
      </Card>
      {view.reports.filter((r) => r.date !== view.today).length > 0 && (
        <Card title="Earlier reports">
          <ul className="divide-y divide-[var(--line)]">
            {view.reports.filter((r) => r.date !== view.today).slice(0, 10).map((r) => (
              <li key={r.id} className="px-4 py-2.5 flex justify-between text-[13px]">
                <span>{fmtDate(r.date)}</span>
                <span className="ws-muted">{r.summary.tasksDone.length} tasks · {rupees(r.summary.collectedTotal)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Badge>Attendance this month: {view.attendance.filter((a) => a.date.slice(0, 7) === view.today.slice(0, 7) && a.checkIn).length} days</Badge>
    </>
  );
};
