import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import type { ExceptionRequest, Invoice, Order, Product, PurchaseOrder, Retailer, Staff } from '../../context/DistributorContext';
import { Key } from '../Rise';
import { Stamp, type StampTone } from '../Stamp';
import type { Station } from './board';

/** What stands beside the picture: the details of the place the camera is at, and what can be done there. */

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** A name before a full stop: "Amul Distribution Co." already has one. */
const ending = (name: string) => name.replace(/\.$/, '');
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export const Panel: React.FC<{ title: string; link?: [text: string, open: () => void]; children: React.ReactNode }> = ({ title, link, children }) => (
  <section className="yard-panel panel-card" aria-label={title}>
    <header className="flex items-baseline justify-between gap-3 mb-3">
      <h2 className="yard-title display text-[17px] font-semibold m-0" tabIndex={-1}>
        {title}
      </h2>
      {link && (
        <button type="button" onClick={link[1]} className="text-[12px] text-[var(--ink-soft)] hover:text-[var(--ink)] underline decoration-[var(--line-strong)] underline-offset-4">
          {link[0]}
        </button>
      )}
    </header>
    {children}
  </section>
);
const Quiet: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="m-0 text-[13px] leading-relaxed text-[var(--ink-soft)]">{children}</p>;

/* ---------- The whole yard ---------- */

export interface Todo {
  title: string;
  text: string;
  station: Station;
  chosen?: string;
}
export const TodoPanel: React.FC<{ todos: Todo[]; onGo: (station: Station, chosen?: string) => void; children?: React.ReactNode }> = ({ todos, onGo, children }) => (
  <Panel title="What needs you now">
    {todos.length === 0 && <Quiet>Nothing is waiting for you.</Quiet>}
    <ul className="m-0 p-0 list-none -mx-2">
      {todos.map((t) => (
        <li key={t.title}>
          <button type="button" onClick={() => onGo(t.station, t.chosen)} className="yard-todo">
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

/* ---------- The gate ---------- */

export const GatePanel: React.FC<{ arrived: PurchaseOrder[]; coming: PurchaseOrder[]; chosen: string | null; nameOf: (sku: string) => string; onCheckIn: (id: string) => void; onOpen: () => void }> = ({
  arrived,
  coming,
  chosen,
  nameOf,
  onCheckIn,
  onOpen,
}) => (
  <Panel title="Gate" link={['Goods receipt', onOpen]}>
    <div className="space-y-3">
      {arrived.map((po) => (
        <div key={po.id} className={`yard-item ${chosen === `truck:${po.id}` ? 'is-chosen' : ''}`}>
          <div className="display text-[16px] font-semibold leading-snug">
            {po.orderedQty} {nameOf(po.sku)}
          </div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
            From {po.manufacturer}, <span className="mono">{po.id}</span>
          </div>
          <Key tone="ink" className="mt-3 w-full" onClick={() => onCheckIn(po.id)}>
            Check in {po.orderedQty}
          </Key>
        </div>
      ))}
      {!arrived.length && <Quiet>No truck is waiting. Order stock at a rack and one will come.</Quiet>}
      {coming.length > 0 && (
        <div className="text-[13px] pt-1">
          <div className="flex items-center gap-2 font-medium">
            <Truck size={15} aria-hidden="true" /> On the road
          </div>
          <ul className="m-0 mt-1.5 p-0 list-none space-y-1 text-[var(--ink-soft)]">
            {coming.map((po) => (
              <li key={po.id}>
                {po.orderedQty} {nameOf(po.sku)} from {po.manufacturer}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  </Panel>
);

/* ---------- The racks ---------- */

export const RackPanel: React.FC<{
  products: Product[];
  chosen: string | null;
  /** How much is already on its way. */
  coming: (sku: string) => number;
  /** How many days the stock will last, if that is known. */
  days: (p: Product) => number | null;
  /** With real data the forecast on the server decides how much to order. */
  live: boolean;
  qty: number;
  onQty: (qty: number) => void;
  onChoose: (sku: string | null) => void;
  onOrder: (sku: string, qty: number) => void;
  onOpen: () => void;
}> = ({ products, chosen, coming, days, live, qty, onQty, onChoose, onOrder, onOpen }) => (
  <Panel title="Godown" link={['Stock ledger', onOpen]}>
    <ul className="m-0 p-0 list-none space-y-2">
      {products.map((p) => {
        const open = chosen === p.sku;
        const low = p.onHand <= p.reorder;
        const holds = Math.max(p.reorder * 3, p.onHand, 1);
        const left = days(p);
        const most = Math.max(10, Math.ceil((p.reorder * 3) / 10) * 10);
        return (
          <li key={p.sku} className={`yard-item ${open ? 'is-chosen' : ''}`}>
            <button type="button" aria-expanded={open} onClick={() => onChoose(open ? null : p.sku)} className="w-full text-left block">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13.5px] font-medium">{p.name}</span>
                <span className={`mono text-[13px] ${low ? 'text-[var(--red)] font-semibold' : ''}`}>{p.onHand} left</span>
              </span>
              <span className="yard-level" aria-hidden="true">
                <i style={{ width: `${(p.onHand / holds) * 100}%` }} />
                {open && !live && <i className="is-new" style={{ width: `${Math.min(1 - p.onHand / holds, qty / holds) * 100}%` }} />}
                <em style={{ left: `${(p.reorder / holds) * 100}%` }} />
              </span>
            </button>
            {open && (
              <div className="mt-2.5">
                <div className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                  {left !== null && `Lasts about ${many(left, 'day')}. `}Order again at {p.reorder}.{coming(p.sku) > 0 && ` ${coming(p.sku)} more are on their way.`}
                </div>
                {!live && (
                  <label className="block mt-3">
                    <span className="sr-only">How many {p.name} to order</span>
                    <input type="range" className="yard-range" min={10} max={most} step={10} value={Math.min(qty, most)} onChange={(e) => onQty(Number(e.target.value))} />
                  </label>
                )}
                <Key tone="ink" className="mt-2.5 w-full" onClick={() => onOrder(p.sku, Math.min(qty, most))}>
                  {live ? 'Order more' : `Order ${Math.min(qty, most)}`}
                </Key>
                <div className="text-[12px] text-[var(--ink-soft)] mt-2">
                  {live ? `The forecast decides how many. ${p.manufacturer} gets the order.` : `The order goes to ${ending(p.manufacturer)}.`}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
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

type Decision = 'approve' | 'paid' | 'hold';
const STAMPS: Record<Decision, [text: string, tone: StampTone]> = { approve: ['Approved', 'good'], paid: ['Paid', 'good'], hold: ['On hold', 'warn'] };
/** How far a slip has to be pulled to decide. */
const PULL = 96;

interface DeskProps {
  /** The top slip first. */
  slips: Order[];
  retailer: (id: string) => Retailer | undefined;
  product: (sku: string) => Product | undefined;
  invoice: (orderId: string) => Invoice | undefined;
  request: (orderId: string) => ExceptionRequest | undefined;
  onDecide: (order: Order, decision: Decision) => void;
  onOpen: () => void;
}
/** Lets the rubber stamp in the picture do what the button does. */
export interface DeskStamp {
  press: () => void;
}

export const DeskPanel = forwardRef<DeskStamp, DeskProps>(function DeskPanel({ slips, retailer, product, invoice, request, onDecide, onOpen }, ref) {
  /** A slip that was just decided stays as it was until its stamp has landed. */
  const [gone, setGone] = useState<{ order: Order; shop?: Retailer; bill?: Invoice; asked?: ExceptionRequest; decision: Decision } | null>(null);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const top = slips.find((o) => o.id !== gone?.order.id);
  const shown = gone?.order ?? top;

  useEffect(() => {
    if (!gone) return;
    const id = window.setTimeout(() => setGone(null), 1050);
    return () => window.clearTimeout(id);
  }, [gone]);

  const { shop, bill, asked } = gone ?? (shown ? { shop: retailer(shown.retailerId), bill: invoice(shown.id), asked: request(shown.id) } : {});
  const prepaid = shop?.mode === 'prepaid';
  const yes: Decision = prepaid && bill ? 'paid' : 'approve';
  const decide = (decision: Decision) => {
    if (gone || !shown) return;
    setPull(0);
    setGone({ order: shown, shop, bill, asked, decision });
    onDecide(shown, decision);
  };
  const hint: Decision | null = gone?.decision ?? (pull > 24 ? yes : pull < -24 ? 'hold' : null);
  const drop = () => {
    if (from.current === null) return;
    from.current = null;
    if (Math.abs(pull) > PULL) decide(pull > 0 ? yes : 'hold');
    else setPull(0);
  };
  useImperativeHandle(ref, () => ({ press: () => decide(yes) }));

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

  return (
    <Panel title="Desk" link={['All orders', onOpen]}>
      <div className="relative">
        {slips.length > 1 && <div className="slip-under" aria-hidden="true" />}
        <article
          key={gone ? `${shown.id} gone` : shown.id}
          className={`slip-card ${gone ? `is-gone is-${gone.decision}` : ''} ${from.current !== null ? 'is-held' : ''}`}
          style={{ transform: pull ? `translateX(${pull}px) rotate(${pull / 28}deg)` : undefined }}
          onPointerDown={(e) => {
            if (gone || e.button) return;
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
            <div>
              <div className="display text-[17px] font-semibold leading-snug">{shop?.name ?? shown.retailerId}</div>
              <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
                <span className="mono">{shown.id}</span>, {shown.qty} {product(shown.sku)?.name ?? shown.sku}
              </div>
            </div>
            <div className="mono text-[15px] font-semibold">{rupees(shown.amount)}</div>
          </div>
          {shop?.mode === 'credit' && <CreditGauge owes={shop.outstanding} adds={shown.amount} limit={shop.creditLimit} />}
          {prepaid && <div className="mt-3 text-[13px]">This shop pays before delivery{bill ? <>, and <span className="mono">{bill.id}</span> is not paid yet</> : ''}.</div>}
          {!prepaid && shown.heldReason && <div className="mt-2.5 text-[13px]">{shown.heldReason}</div>}
          {asked && <blockquote className="slip-note">{asked.reason}</blockquote>}
          {hint && (
            <div className="slip-stamp" aria-hidden="true">
              <Stamp key={gone ? 'landed' : hint} tone={STAMPS[hint][1]} landing={Boolean(gone)} size={26} className={gone ? '' : 'opacity-60'}>
                {STAMPS[hint][0]}
              </Stamp>
            </div>
          )}
        </article>
      </div>
      <div className="grid grid-cols-2 gap-2.5 mt-4">
        <Key onClick={() => decide('hold')} disabled={Boolean(gone)}>
          Keep on hold
        </Key>
        <Key tone="ink" onClick={() => decide(yes)} disabled={Boolean(gone)}>
          {yes === 'paid' ? 'Money received' : 'Approve'}
        </Key>
      </div>
      {yes === 'paid' && !gone && (
        <button type="button" onClick={() => decide('approve')} className="mt-3 text-[12.5px] text-[var(--ink-soft)] hover:text-[var(--ink)] underline decoration-[var(--line-strong)] underline-offset-4">
          Send it before they pay
        </button>
      )}
      <p className="m-0 mt-3 text-[12px] text-[var(--ink-soft)]">
        You can also pull the slip to the right or left, or press the rubber stamp.{slips.length > 1 && ` ${many(slips.length - 1, 'more slip')} below.`}
      </p>
    </Panel>
  );
});

/* ---------- The loading bay ---------- */

export const BayPanel: React.FC<{
  ready: Order[];
  out: Order[];
  /** Vans that stand at the platform, and whether there is any at all. */
  vans: Staff[];
  anyone: boolean;
  chosen: string | null;
  retailer: (id: string) => Retailer | undefined;
  product: (sku: string) => Product | undefined;
  driver: (id: string | null) => Staff | undefined;
  onLoad: (orderId: string, staffId: string) => void;
  onDelivered: (orderId: string) => void;
  onRack: (sku: string) => void;
  onOpen: () => void;
}> = ({ ready, out, vans, anyone, chosen, retailer, product, driver, onLoad, onDelivered, onRack, onOpen }) => (
  <Panel title="Loading bay" link={['Deliveries', onOpen]}>
    <div className="space-y-3">
      {ready.map((o) => {
        const p = product(o.sku);
        const short = p && p.onHand < o.qty;
        return (
          <div key={o.id} className={`yard-item ${chosen === `order:${o.id}` ? 'is-chosen' : ''}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-medium">{retailer(o.retailerId)?.name}</span>
              <span className="mono text-[12.5px]">{rupees(o.amount)}</span>
            </div>
            <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
              {o.qty} {p?.name ?? o.sku}
            </div>
            {short ? (
              <button type="button" onClick={() => onRack(o.sku)} className="mt-2 text-[12.5px] text-[var(--red)] underline underline-offset-4 text-left">
                Only {p.onHand} in the godown. Order more first.
              </button>
            ) : (
              vans.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  {vans.map((v) => (
                    <Key key={v.id} small onClick={() => onLoad(o.id, v.id)} aria-label={`Send ${o.id} with ${v.name}`}>
                      <Truck size={14} aria-hidden="true" /> {v.name.split(' ')[0]}
                    </Key>
                  ))}
                </div>
              )
            )}
          </div>
        );
      })}
      {ready.length > 0 && (vans.length > 0 ? <Quiet>Choose a van, or drag the crate onto one.</Quiet> : <Quiet>{anyone ? 'All vans are out. They come back when their orders are delivered.' : 'Nobody drives yet. Orders are sent from the Deliveries screen.'}</Quiet>)}
      {!ready.length && <Quiet>No crate is waiting. Approved orders come here from the desk.</Quiet>}
      {out.length > 0 && (
        <div className="pt-1">
          <h3 className="text-[13px] font-medium m-0 mb-2">Out for delivery</h3>
          <ul className="m-0 p-0 list-none space-y-2.5">
            {out.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3">
                <span className="text-[13px] leading-snug">
                  {driver(o.assignedStaff)?.name.split(' ')[0] ?? 'A driver'} to {retailer(o.retailerId)?.name}
                  <span className="block text-[12px] text-[var(--ink-soft)]">
                    {o.qty} {product(o.sku)?.name ?? o.sku}
                  </span>
                </span>
                <Key small onClick={() => onDelivered(o.id)} aria-label={`${o.id} is delivered`}>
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
