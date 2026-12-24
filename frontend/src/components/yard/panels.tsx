import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ArrowRight, Check, Truck } from 'lucide-react';
import { fmtDate, rupees } from '../../workspace/ui';
import { Key } from '../Rise';
import { Stamp, type StampTone } from '../Stamp';
import { holds, isLow, type Order, type Person, type Product, type PurchaseOrder, type Shop } from './board';

/** What stands beside the picture: the details of the place the camera is at, and what can be done there. */

export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : more}`;
/** "60 Cinthol Soap, 12 Dabur Honey" */
export const goods = (items: { productId: string; qty: number }[], product: (id: string) => Product | undefined) => items.map((i) => `${i.qty} ${product(i.productId)?.name ?? 'items'}`).join(', ');

export const Panel: React.FC<{ title: string; link?: [text: string, open: () => void]; children: React.ReactNode }> = ({ title, link, children }) => (
  <section className="yard-panel ws-card" aria-label={title}>
    <header className="flex items-baseline justify-between gap-3 mb-3">
      <h2 className="yard-title display text-[17px] font-semibold m-0" tabIndex={-1}>
        {title}
      </h2>
      {link && <TextKey onClick={link[1]}>{link[0]}</TextKey>}
    </header>
    {children}
  </section>
);
const Quiet: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="m-0 text-[13px] leading-relaxed text-[var(--ink-soft)]">{children}</p>;
const TextKey: React.FC<{ onClick: () => void; bad?: boolean; children: React.ReactNode }> = ({ onClick, bad, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`text-left text-[12.5px] underline underline-offset-4 ${bad ? 'text-[var(--red)]' : 'text-[var(--ink-soft)] hover:text-[var(--ink)] decoration-[var(--line-strong)]'}`}
  >
    {children}
  </button>
);

/* ---------- The whole yard ---------- */

export interface Todo {
  title: string;
  text: string;
  open: () => void;
}
export const TodoPanel: React.FC<{ todos: Todo[]; children?: React.ReactNode }> = ({ todos, children }) => (
  <Panel title="What needs you now">
    {todos.length === 0 && <Quiet>Nothing is waiting for you.</Quiet>}
    <ul className="m-0 p-0 list-none -mx-2">
      {todos.map((t) => (
        <li key={t.title}>
          <button type="button" onClick={t.open} className="yard-todo">
            <span>
              <b>{t.title}</b>
              <span>{t.text}</span>
            </span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
    {children}
  </Panel>
);

export interface SetupStep extends Todo {
  done: boolean;
}
/** For a new owner: the yard is built step by step, and the picture shows every step. */
export const SetupPanel: React.FC<{ steps: SetupStep[] }> = ({ steps }) => {
  const next = steps.find((s) => !s.done);
  return (
    <Panel title="Build your yard">
      <Quiet>
        {steps.filter((s) => s.done).length} of {steps.length} done. Every step appears in the picture.
      </Quiet>
      <ol className="m-0 mt-3 p-0 list-none -mx-2">
        {steps.map((s, i) => (
          <li key={s.title}>
            <button type="button" onClick={s.open} className={`yard-todo yard-step ${s.done ? 'is-done' : s === next ? 'is-next' : ''}`}>
              <i aria-hidden="true">{s.done ? <Check size={13} /> : i + 1}</i>
              <span>
                <b>{s.title}</b>
                {!s.done && <span>{s.text}</span>}
                {s.done && <span className="sr-only">Done</span>}
              </span>
              {!s.done && <ArrowRight size={15} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
};

/* ---------- The gate ---------- */

export const GatePanel: React.FC<{
  /** Those that are due first, then those that are on their way or not sent yet. */
  trucks: { po: PurchaseOrder; due: boolean }[];
  today: string;
  chosen: string | null;
  maker: (id: string | null) => string | undefined;
  product: (id: string) => Product | undefined;
  onCheckIn: (id: string) => void;
  onOpen: () => void;
}> = ({ trucks, today, chosen, maker, product, onCheckIn, onOpen }) => (
  <Panel title="Gate" link={['Purchase orders', onOpen]}>
    <div className="space-y-3">
      {trucks.map(({ po, due }) => (
        <div key={po.id} className={`yard-item ${chosen === `truck:${po.id}` ? 'is-chosen' : ''}`}>
          <div className="display text-[15.5px] font-semibold leading-snug">{goods(po.items, product)}</div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
            From {maker(po.manufacturerId)}, <span className="mono">{po.number}</span>
          </div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-1.5 flex items-center gap-1.5">
            <Truck size={13} aria-hidden="true" />
            {due
              ? po.expectedDate === today ? 'Due today' : `Was due on ${fmtDate(po.expectedDate)}`
              : `${{ sent: 'Not accepted yet', accepted: 'Accepted, not sent yet' }[po.status as string] ?? 'On the road'}, expected ${fmtDate(po.expectedDate)}`}
          </div>
          <Key tone={due ? 'ink' : 'paper'} small={!due} className="mt-3 w-full" onClick={() => onCheckIn(po.id)}>
            {due ? `Check in ${po.items.reduce((t, i) => t + i.qty, 0)}` : 'It is already here'}
          </Key>
        </div>
      ))}
      {!trucks.length && <Quiet>No truck is coming. Order stock at a rack and one will.</Quiet>}
      {trucks.some((t) => t.due) && <TextKey onClick={onOpen}>Something is missing from the load</TextKey>}
    </div>
  </Panel>
);

/* ---------- The racks ---------- */

export const RackPanel: React.FC<{
  products: Product[];
  /** How many products there are, with those that have no rack here. */
  total: number;
  chosen: string | null;
  /** How much is already on its way. */
  coming: (id: string) => number;
  /** How many days the stock will last at the current pace, if anything was sold. */
  days: (p: Product) => number | null;
  maker: (id: string | null) => string | undefined;
  qty: number;
  most: number;
  onQty: (qty: number) => void;
  onChoose: (id: string | null) => void;
  onOrder: (p: Product, qty: number) => void;
  onOpen: () => void;
  onForecast: () => void;
}> = ({ products, total, chosen, coming, days, maker, qty, most, onQty, onChoose, onOrder, onOpen, onForecast }) => (
  <Panel title="Godown" link={['All products', onOpen]}>
    {!products.length && <Quiet>The godown is empty. Add your products and they get their own racks.</Quiet>}
    <ul className="m-0 p-0 list-none space-y-2">
      {products.map((p) => {
        const open = chosen === p.id;
        const full = holds(p);
        const left = days(p);
        const from = maker(p.manufacturerId);
        return (
          <li key={p.id} className={`yard-item ${open ? 'is-chosen' : ''}`}>
            <button type="button" aria-expanded={open} onClick={() => onChoose(open ? null : p.id)} className="w-full text-left block">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13.5px] font-medium">{p.name}</span>
                <span className={`mono text-[13px] whitespace-nowrap ${isLow(p) ? 'text-[var(--red)] font-semibold' : ''}`}>{p.stock.toLocaleString('en-IN')} left</span>
              </span>
              <span className="yard-level" aria-hidden="true">
                <i style={{ width: `${(p.stock / full) * 100}%` }} />
                {open && from && <i className="is-new" style={{ width: `${Math.min(1 - p.stock / full, qty / full) * 100}%` }} />}
                {p.reorderLevel > 0 && <em style={{ left: `${(p.reorderLevel / full) * 100}%` }} />}
              </span>
            </button>
            {open && (
              <div className="mt-2.5">
                <div className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                  {left !== null && `Lasts about ${many(left, 'day')}. `}
                  {p.reorderLevel > 0 && `Order again at ${p.reorderLevel}. `}
                  {coming(p.id) > 0 && `${coming(p.id)} more are ordered.`}
                </div>
                {from ? (
                  <>
                    <label className="block mt-3">
                      <span className="sr-only">How many {p.name} to order</span>
                      <input type="range" className="yard-range" min={10} max={most} step={10} value={qty} onChange={(e) => onQty(Number(e.target.value))} />
                    </label>
                    <Key tone="ink" className="mt-2.5 w-full" onClick={() => onOrder(p, qty)}>
                      Order {qty}
                    </Key>
                    <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12px] text-[var(--ink-soft)]">
                      <span>The order goes to {from.replace(/\.$/, '')}.</span>
                      <TextKey onClick={onForecast}>How many do I need?</TextKey>
                    </div>
                  </>
                ) : (
                  <div className="mt-2">
                    <TextKey onClick={onOpen}>Choose its manufacturer to order it from here</TextKey>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
    {total > products.length && <p className="m-0 mt-3 text-[12px] text-[var(--ink-soft)]">{products.length} of {total} products. Whatever runs low is always shown here.</p>}
  </Panel>
);

/* ---------- The desk ---------- */

/** What a shop owes, what this order adds, and where its limit is. */
const CreditGauge: React.FC<{ owes: number; adds: number; limit: number }> = ({ owes, adds, limit }) => {
  const full = Math.max(limit, owes + adds) * 1.05;
  return (
    <div className="mt-3" role="img" aria-label={`Owes ${rupees(owes)}. With this order ${rupees(owes + adds)}. The limit is ${rupees(limit)}.`}>
      <div className="yard-gauge">
        <i style={{ width: `${(owes / full) * 100}%` }} />
        <i className="is-new" style={{ width: `${(adds / full) * 100}%` }} />
        <em style={{ left: `${(limit / full) * 100}%` }} />
      </div>
      <div className="flex justify-between text-[11.5px] text-[var(--ink-soft)] mt-1.5">
        <span>Owes {rupees(owes)}</span>
        <span>
          Limit <span className="text-[var(--red)]">{rupees(limit)}</span>
        </span>
      </div>
    </div>
  );
};

export type Decision = 'approve' | 'hold';
const STAMPS: Record<Decision, [text: string, tone: StampTone]> = { approve: ['Approved', 'good'], hold: ['On hold', 'warn'] };
/** How far a slip has to be pulled to decide. */
const PULL = 96;

/** Everything on a slip, as it was when the slip came up. */
export interface Slip {
  order: Order;
  shop?: Shop;
  /** Why the rules hold it back. It can still be approved. */
  against: string[];
  /** Products the godown does not have enough of. It cannot be approved. */
  short: Product[];
}
interface DeskProps {
  /** The top slip first. */
  slips: Slip[];
  product: (id: string) => Product | undefined;
  /** Says whether it was done. */
  onDecide: (slip: Slip, decision: Decision) => Promise<boolean>;
  onCancel: (order: Order) => void;
  onRack: (id: string) => void;
  onOpen: () => void;
}
/** Lets the rubber stamp in the picture do what the button does. */
export interface DeskStamp {
  press: () => void;
}

export const DeskPanel = forwardRef<DeskStamp, DeskProps>(function DeskPanel({ slips, product, onDecide, onCancel, onRack, onOpen }, ref) {
  /** The slip that was just decided stays as it was until its stamp has landed. */
  const [deal, setDeal] = useState<{ slip: Slip; decision: Decision; stamped: boolean } | null>(null);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const shown = deal?.slip ?? slips[0];
  const gone = deal?.stamped ? deal : null;

  useEffect(() => {
    if (!deal?.stamped) return;
    const id = window.setTimeout(() => setDeal(null), 1050);
    return () => window.clearTimeout(id);
  }, [deal]);

  const decide = async (decision: Decision) => {
    if (deal || !shown || (decision === 'approve' && shown.short.length)) return setPull(0);
    setPull(0);
    setDeal({ slip: shown, decision, stamped: false });
    setDeal((await onDecide(shown, decision)) ? { slip: shown, decision, stamped: true } : null);
  };
  const hint: Decision | null = gone?.decision ?? (pull > 24 && !shown?.short.length ? 'approve' : pull < -24 ? 'hold' : null);
  const drop = () => {
    if (from.current === null) return;
    from.current = null;
    if (Math.abs(pull) > PULL) void decide(pull > 0 ? 'approve' : 'hold');
    else setPull(0);
  };
  useImperativeHandle(ref, () => ({ press: () => void decide('approve') }));

  if (!shown) {
    return (
      <Panel title="Desk" link={['All orders', onOpen]}>
        <Quiet>No order is waiting for a decision.</Quiet>
        <div className="py-7 text-center">
          <Stamp size={22}>Desk clear</Stamp>
        </div>
      </Panel>
    );
  }
  const { order, shop, against, short } = shown;
  const below = slips.filter((s) => s.order.id !== order.id).length;

  return (
    <Panel title="Desk" link={['All orders', onOpen]}>
      <div className="relative">
        {below > 0 && <div className="slip-under" aria-hidden="true" />}
        <article
          key={gone ? `${order.id} gone` : order.id}
          className={`slip-card ${gone ? `is-gone is-${gone.decision}` : ''} ${from.current !== null ? 'is-held' : ''}`}
          style={{ transform: pull ? `translateX(${pull}px) rotate(${pull / 28}deg)` : undefined }}
          onPointerDown={(e) => {
            if (deal || e.button) return;
            from.current = e.clientX - pull;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => from.current !== null && setPull(e.clientX - from.current)}
          onPointerUp={drop}
          onPointerCancel={() => {
            from.current = null;
            setPull(0);
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="display text-[17px] font-semibold leading-snug">{shop?.shopName}</div>
            <div className="mono text-[15px] font-semibold">{rupees(order.total)}</div>
          </div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5 leading-relaxed">
            <span className="mono">{order.number}</span>, {goods(order.items, product)}
          </div>
          {shop && shop.creditLimit > 0 && <CreditGauge owes={shop.outstanding} adds={order.total} limit={shop.creditLimit} />}
          {against.map((why) => (
            <div key={why} className="mt-2.5 text-[13px]">
              {why}
            </div>
          ))}
          {order.note && <blockquote className="slip-note">{order.note}</blockquote>}
          {hint && (
            <div className="slip-stamp" aria-hidden="true">
              <Stamp key={gone ? 'landed' : hint} tone={hint === 'approve' && against.length ? 'warn' : STAMPS[hint][1]} landing={Boolean(gone)} size={26} className={gone ? '' : 'opacity-60'}>
                {STAMPS[hint][0]}
              </Stamp>
            </div>
          )}
        </article>
      </div>
      {short.map((p) => (
        <div key={p.id} className="mt-3">
          <TextKey bad onClick={() => onRack(p.id)}>
            Only {p.stock} {p.name} in the godown. Order more first.
          </TextKey>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2.5 mt-4">
        <Key onClick={() => void decide('hold')}>
          Keep on hold
        </Key>
        <Key tone="ink" className={short.length ? 'is-off' : ''} aria-disabled={short.length > 0} onClick={() => void decide('approve')}>
          {against.length ? 'Approve anyway' : 'Approve'}
        </Key>
      </div>
      <p className="m-0 mt-3 text-[12px] leading-relaxed text-[var(--ink-soft)]">
        You can also pull the slip to the right or left, or press the rubber stamp.{below > 0 && ` ${many(below, 'more slip')} below.`} <TextKey onClick={() => onCancel(order)}>Cancel this order</TextKey>
      </p>
    </Panel>
  );
});

/* ---------- The loading bay ---------- */

export const BayPanel: React.FC<{
  ready: Order[];
  out: Order[];
  /** The orders that go with the next van. */
  picked: string[];
  agents: { person: Person; out: number }[];
  chosen: string | null;
  shop: (id: string) => Shop | undefined;
  product: (id: string) => Product | undefined;
  onPick: (orderId: string) => void;
  onSend: (staffId: string) => void;
  onDelivered: (order: Order) => void;
  onTeam: () => void;
  onOpen: () => void;
}> = ({ ready, out, picked, agents, chosen, shop, product, onPick, onSend, onDelivered, onTeam, onOpen }) => (
  <Panel title="Loading bay" link={['Plan routes', onOpen]}>
    <div className="space-y-3">
      {ready.map((o) => (
        <label key={o.id} className={`yard-item yard-crate ${picked.includes(o.id) ? 'is-chosen' : ''}`}>
          <input type="checkbox" checked={picked.includes(o.id)} onChange={() => onPick(o.id)} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-medium">{shop(o.retailerId)?.shopName}</span>
              <span className="mono text-[12.5px]">{rupees(o.total)}</span>
            </span>
            <span className="block text-[12.5px] text-[var(--ink-soft)] mt-0.5">{goods(o.items, product)}</span>
          </span>
        </label>
      ))}
      {ready.length > 0 && agents.length > 0 && (
        <div>
          <div className="text-[13px] font-medium mb-2">{picked.length ? `Send ${picked.length === ready.length && picked.length > 1 ? `all ${picked.length}` : many(picked.length, 'order')} with` : 'Choose what goes with the next van'}</div>
          <div className="flex flex-wrap gap-2">
            {agents.map(({ person, out: with_ }) => (
              <Key key={person.id} small className={picked.length ? '' : 'is-off'} disabled={!picked.length} onClick={() => onSend(person.id)} aria-label={`Send with ${person.name}`}>
                <Truck size={14} aria-hidden="true" /> {person.name.split(' ')[0]}
                {with_ > 0 && <span className="font-normal opacity-70">out with {with_}</span>}
              </Key>
            ))}
          </div>
          <p className="m-0 mt-2.5 text-[12px] text-[var(--ink-soft)]">You can also drag a crate onto a van.</p>
        </div>
      )}
      {!agents.length && <TextKey onClick={onTeam}>Add a delivery agent, and a van will stand here</TextKey>}
      {!ready.length && <Quiet>No crate is waiting. Approved orders come here from the desk.</Quiet>}
      {out.length > 0 && (
        <div className={`pt-1 ${chosen === 'shop' ? 'is-chosen' : ''}`}>
          <h3 className="text-[13px] font-medium m-0 mb-2">Out for delivery</h3>
          <ul className="m-0 p-0 list-none space-y-2.5">
            {out.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span className="text-[13px] leading-snug">
                  {agents.find((a) => a.person.id === o.deliveryStaffId)?.person.name.split(' ')[0] ?? 'A driver'} to {shop(o.retailerId)?.shopName}
                  <span className="block text-[12px] text-[var(--ink-soft)]">{goods(o.items, product)}</span>
                </span>
                <Key small onClick={() => onDelivered(o)} aria-label={`${o.number} is delivered`}>
                  Delivered
                </Key>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  </Panel>
);
