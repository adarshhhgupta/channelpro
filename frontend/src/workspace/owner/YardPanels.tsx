import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ArrowRight, Check, Play, Truck as TruckIcon } from 'lucide-react';
import { Key } from '../../components/Rise';
import { Stamp, type StampTone } from '../../components/Stamp';
import { holds, isLow, isOut, type Order, type Product, type Station } from '../../components/yard/board';
import { fmtDate, fmtTime, rupees, useWs } from '../ui';
import { isFine, many, type SetupStep, type Slip, type Todo, type Truck, type Where, type YardState } from './useYard';

/**
 * What stands beside the picture. Every place works the same way: on top is what is being worked on, below it
 * whatever else is there, and at the bottom, always in sight, what can be done.
 */

/** Everything that can be done in the yard. A list is done one after the other. */
export interface Hands {
  open: (to: Where) => void;
  checkIn: (trucks: Truck[]) => void;
  order: (items: [product: Product, qty: number][]) => void;
  /** Says whether it was done. */
  decide: (slip: Slip, decision: Decision) => Promise<boolean>;
  approve: (slips: Slip[]) => void;
  cancel: (order: Order) => void;
  move: (what: NonNullable<Slip['apart']>) => void;
  send: (orderIds: string[], staffId: string) => void;
  deliver: (orders: Order[]) => void;
  /** Says whether the money is in the bank. */
  deposit: (paymentIds: string[], reference: string) => Promise<boolean>;
}
interface Place {
  yard: YardState;
  hands: Hands;
}

const Panel: React.FC<{ title: string; link?: [text: string, open: () => void]; foot?: React.ReactNode; children: React.ReactNode }> = ({ title, link, foot, children }) => (
  <section className="yard-panel" aria-label={title}>
    <div className="yard-body">
      <header className="yard-head">
        <h2 className="yard-title display" tabIndex={-1}>
          {title}
        </h2>
        {link && <TextKey onClick={link[1]}>{link[0]}</TextKey>}
      </header>
      {children}
    </div>
    {foot && <footer className="yard-foot">{foot}</footer>}
  </section>
);
const Quiet: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="yard-quiet">{children}</p>;
const TextKey: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="yard-text-key">
    {children}
  </button>
);
/** Lines that can be pressed to work on them. */
const List: React.FC<{ title?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <div className="yard-list">
    {(title || action) && (
      <div className="yard-list-head">
        <h3>{title}</h3>
        {action}
      </div>
    )}
    <ul>{children}</ul>
  </div>
);
const Row: React.FC<{ title: string; text?: string; value?: React.ReactNode; bad?: boolean; onClick: () => void }> = ({ title, text, value, bad, onClick }) => (
  <li>
    <button type="button" onClick={onClick} className="yard-row">
      <span>
        <b>{title}</b>
        {text && <span>{text}</span>}
      </span>
      {value === undefined ? <ArrowRight size={15} aria-hidden="true" /> : <span className={`mono yard-row-value ${bad ? 'is-bad' : ''}`}>{value}</span>}
    </button>
  </li>
);
/** When everything here is done: the way to the next task. */
const Next: React.FC<Place & { at: Station }> = ({ yard, hands, at }) => {
  const next = yard.todos.find((t) => !('at' in t.to && t.to.at === at));
  return next ? (
    <Key tone="gold" onClick={() => hands.open(next.to)}>
      <span className="truncate">Next: {next.title}</span>
      <ArrowRight size={16} aria-hidden="true" className="shrink-0" />
    </Key>
  ) : (
    <Key onClick={() => hands.open({ at: 'all' })}>All done. Show the whole yard</Key>
  );
};

/* ---------- The whole yard ---------- */

export const TodoPanel: React.FC<{ todos: Todo[]; open: (to: Where) => void; foot?: React.ReactNode }> = ({ todos, open, foot }) => {
  const { day } = useWs();
  return (
    <Panel title="What needs you now" foot={foot}>
      {todos.length ? (
        <List>
          {todos.map((t) => (
            <Row key={('at' in t.to && t.to.on) || t.title} title={t.title} text={t.text} onClick={() => open(t.to)} />
          ))}
        </List>
      ) : (
        <Clear says="All done">Nothing is waiting for you.</Clear>
      )}
      {day?.state === 'before' && (
        <div className="yard-hint">
          Let a working day begin: orders come in one by one, trucks arrive and vans come back.
          <Key small tone="gold" onClick={day.press}>
            <Play size={13} aria-hidden="true" /> Start the day
          </Key>
        </div>
      )}
    </Panel>
  );
};
const Clear: React.FC<{ says: string; children: React.ReactNode }> = ({ says, children }) => (
  <>
    <Quiet>{children}</Quiet>
    <div className="py-7 text-center">
      <Stamp size={22}>{says}</Stamp>
    </div>
  </>
);

/** For a new owner: the yard is built step by step, and the picture shows every step. */
export const SetupPanel: React.FC<{ steps: SetupStep[]; open: (to: Where) => void }> = ({ steps, open }) => {
  const next = steps.find((s) => !s.count);
  return (
    <Panel
      title="Build your yard"
      foot={
        next && (
          <Key tone="gold" onClick={() => open(next.to)}>
            {next.title}
          </Key>
        )
      }
    >
      <Quiet>
        {steps.filter((s) => s.count).length} of {steps.length} done. Every step appears in the picture.
      </Quiet>
      <ol className="yard-steps">
        {steps.map((s, i) => (
          <li key={s.step}>
            <button type="button" onClick={() => open(s.to)} className={`yard-row yard-step ${s.count ? 'is-done' : s === next ? 'is-next' : ''}`}>
              <i aria-hidden="true">{s.count ? <Check size={13} /> : i + 1}</i>
              <span>
                <b>{s.title}</b>
                <span>{s.count ? `${s.step === 'stock' ? many(s.count, 'product') : s.count} added. Add more` : s.text}</span>
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
};

/* ---------- The gate ---------- */

export const GatePanel: React.FC<Place & { chosen: string | null }> = ({ yard, hands, chosen }) => {
  const { trucks, due, maker, goods } = yard;
  const truck = trucks.find((t) => `truck:${t.po.id}` === chosen) ?? trucks[0];
  /** One that is not expected yet only gets its buttons when somebody says that it has come. */
  const here = truck && (truck.due || `truck:${truck.po.id}` === chosen);
  const when = ({ po, due: here }: Truck) =>
    here
      ? po.expectedDate === yard.data.today ? 'Due today' : `Was due on ${fmtDate(po.expectedDate)}`
      : `${{ sent: 'Not accepted yet', accepted: 'Accepted, not sent yet' }[po.status as string] ?? 'On the road'}, expected ${fmtDate(po.expectedDate)}`;
  const room = truck?.godown && Math.max(0, truck.godown.capacity - truck.godown.used);
  return (
    <Panel
      title="Gate"
      link={['Purchase orders', () => hands.open({ page: 'purchases' })]}
      foot={
        here ? (
          <>
            <Key onClick={() => hands.open({ form: { kind: 'receive', id: truck.po.id } })}>Count first</Key>
            {truck.fits || truck.instead ? (
              <Key tone="ink" onClick={() => hands.checkIn([truck])}>
                {truck.instead ? `Check in to ${truck.instead.name}` : `Check in ${truck.units}`}
              </Key>
            ) : (
              <Key tone="ink" onClick={() => hands.open({ form: { kind: 'warehouse', id: truck.godown?.id } })}>
                Make more room
              </Key>
            )}
          </>
        ) : (
          <Next yard={yard} hands={hands} at="gate" />
        )
      }
    >
      {truck ? (
        <article className={`yard-item ${here ? 'is-chosen' : ''}`} key={truck.po.id}>
          <div className="display text-[16.5px] font-semibold leading-snug">{goods(truck.po.items)}</div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5">
            From {maker(truck.po.manufacturerId)}, <span className="mono">{truck.po.number}</span>
          </div>
          <div className="text-[12.5px] text-[var(--ink-soft)] mt-1.5 flex items-center gap-1.5">
            <TruckIcon size={13} aria-hidden="true" />
            {when(truck)}
          </div>
          {!here && (
            <div className="yard-links">
              <TextKey onClick={() => hands.open({ at: 'gate', on: `truck:${truck.po.id}` })}>It is already here</TextKey>
            </div>
          )}
          {!truck.fits && (
            <p className="yard-warning">
              {truck.godown?.name} has room for only {room?.toLocaleString('en-IN')}. {truck.instead ? `${truck.instead.name} has enough.` : 'Send goods out first, or write down that it holds more.'}
            </p>
          )}
        </article>
      ) : (
        <Quiet>No truck is coming. Order goods at a rack in the godown, and one will.</Quiet>
      )}
      {trucks.length > 1 && (
        <List
          title={due.length > 1 ? 'More trucks' : 'On the way'}
          action={
            due.length > 1 && (
              <Key small onClick={() => hands.checkIn(due)}>
                Check in all {due.length}
              </Key>
            )
          }
        >
          {trucks.filter((t) => t !== truck).map((t) => (
            <Row key={t.po.id} title={goods(t.po.items)} text={`${maker(t.po.manufacturerId)}. ${when(t)}`} onClick={() => hands.open({ at: 'gate', on: `truck:${t.po.id}` })} />
          ))}
        </List>
      )}
      {here && <Quiet>Something missing or broken? Count first, and only what is good goes into stock.</Quiet>}
    </Panel>
  );
};

/* ---------- The racks ---------- */

/** More lines than this are only found by searching. */
const MOST_LINES = 40;

export const RackPanel: React.FC<Place & { rack?: Product; qty: number; onQty: (qty: number) => void }> = ({ yard, hands, rack, qty, onQty }) => {
  const [search, setSearch] = useState('');
  const { products, warehouses } = yard.data;
  const sold = products.filter((p) => p.active);
  const from = rack && yard.maker(rack.manufacturerId);
  const wanted = search.trim().toLowerCase();
  const others = sold.filter((p) => p !== rack && `${p.name} ${p.sku}`.toLowerCase().includes(wanted)).sort((a, b) => Number(isLow(b)) - Number(isLow(a)));
  const show = (p: Product | null) => hands.open({ at: 'racks', on: p ? `rack:${p.id}` : undefined });
  return (
    <Panel
      title="Godown"
      link={['All products', () => hands.open({ page: 'inventory' })]}
      foot={
        rack && from ? (
          <div className="w-full">
            <label className="yard-amount">
              <span className="sr-only">How many {rack.name} to order</span>
              <input type="range" className="yard-range" min={10} max={yard.most(rack)} step={10} value={qty} onChange={(e) => onQty(Number(e.target.value))} />
            </label>
            <Key tone="ink" className="w-full" onClick={() => hands.order([[rack, qty]])}>
              Order {qty}
            </Key>
          </div>
        ) : rack ? (
          <Key tone="ink" onClick={() => hands.open({ form: { kind: 'product', id: rack.id } })}>
            Choose who makes it
          </Key>
        ) : yard.toOrder.length ? (
          <Key tone="ink" onClick={() => hands.order(yard.toOrder.map((p) => [p, yard.suggest(p)]))}>
            {yard.toOrder.length === 1 ? `Order ${yard.suggest(yard.toOrder[0])} ${yard.toOrder[0].name}` : `Order the ${yard.toOrder.length} that run low`}
          </Key>
        ) : (
          <Next yard={yard} hands={hands} at="racks" />
        )
      }
    >
      {rack && (
        <article className="yard-item is-chosen">
          <div className="flex items-baseline justify-between gap-3">
            <div className="display text-[16.5px] font-semibold leading-snug">{rack.name}</div>
            <div className={`mono text-[14px] whitespace-nowrap ${isLow(rack) ? 'text-[var(--red)] font-semibold' : ''}`}>{rack.stock.toLocaleString('en-IN')} left</div>
          </div>
          <Level product={rack} more={from ? qty : 0} />
          <p className="yard-quiet mt-2.5">
            {[
              yard.days(rack) !== null && `Lasts about ${many(yard.days(rack)!, 'day')}.`,
              rack.reorderLevel > 0 && `Order again at ${rack.reorderLevel.toLocaleString('en-IN')}.`,
              yard.onItsWay(rack.id) > 0 && `${yard.onItsWay(rack.id).toLocaleString('en-IN')} more are ordered.`,
              from && `${from.replace(/\.$/, '')} makes it.`,
              warehouses.length > 1 && rack.stock > 0 && `${rack.byWarehouse.filter((s) => s.qty > 0).map((s) => `${s.qty.toLocaleString('en-IN')} in ${warehouses.find((w) => w.id === s.warehouseId)?.name}`).join(', ')}.`,
            ].filter(Boolean).join(' ')}
          </p>
          <div className="yard-links">
            <TextKey onClick={() => hands.open({ form: { kind: 'stock', id: rack.id } })}>Add stock</TextKey>
            <TextKey onClick={() => hands.open({ form: { kind: 'product', id: rack.id } })}>Price and level</TextKey>
            <TextKey onClick={() => hands.open({ page: 'forecast' })}>How many do I need?</TextKey>
            <TextKey onClick={() => show(null)}>All racks</TextKey>
          </div>
        </article>
      )}
      <div className="yard-quick">
        {!rack && (
          <Key small onClick={() => hands.open({ form: { kind: 'stock' } })}>
            Add stock
          </Key>
        )}
        {warehouses.length > 1 && (
          <Key small onClick={() => hands.open({ form: { kind: 'move', start: { productId: rack?.id } } })}>
            Move stock
          </Key>
        )}
        <Key small onClick={() => hands.open({ form: { kind: 'product' } })}>
          New product
        </Key>
      </div>
      {sold.length > 8 && <input type="search" className="ws-input mt-3" placeholder="Search a product" aria-label="Search a product" value={search} onChange={(e) => setSearch(e.target.value)} />}
      <List>
        {others.slice(0, MOST_LINES).map((p) => (
          <Row key={p.id} title={p.name} text={yard.onItsWay(p.id) ? `${yard.onItsWay(p.id).toLocaleString('en-IN')} more are ordered` : isLow(p) ? `Order again at ${p.reorderLevel.toLocaleString('en-IN')}` : undefined} value={p.stock.toLocaleString('en-IN')} bad={isLow(p)} onClick={() => show(p)} />
        ))}
      </List>
      {others.length > MOST_LINES && <Quiet>{others.length - MOST_LINES} more. Search by name to find them.</Quiet>}
      {wanted && !others.length && <Quiet>No other product has this name.</Quiet>}
    </Panel>
  );
};

/** How full a rack is, what would come on top, and the level at which to order again. */
const Level: React.FC<{ product: Product; more: number }> = ({ product: p, more }) => {
  const share = (n: number) => `${(n / holds(p)) * 100}%`;
  return (
    <div className="yard-level" aria-hidden="true">
      <i style={{ width: share(p.stock) }} />
      <i className="is-new" style={{ width: share(Math.min(holds(p) - p.stock, more)) }} />
      {p.reorderLevel > 0 && <em style={{ left: share(p.reorderLevel) }} />}
    </div>
  );
};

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

/** Lets the rubber stamp in the picture do what the button does. */
export interface DeskStamp {
  press: () => void;
}

export const DeskPanel = forwardRef<DeskStamp, Place>(function DeskPanel({ yard, hands }, ref) {
  const { slips } = yard;
  /** The slip that was just decided stays as it was until its stamp has landed. */
  const [deal, setDeal] = useState<{ slip: Slip; decision: Decision; stamped: boolean } | null>(null);
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const shown = deal?.slip ?? slips[0];
  const gone = deal?.stamped ? deal : null;
  const blocked = Boolean(shown && (shown.short.length || shown.apart));

  useEffect(() => {
    if (!deal?.stamped) return;
    const id = window.setTimeout(() => setDeal(null), 1050);
    return () => window.clearTimeout(id);
  }, [deal]);

  const decide = async (decision: Decision) => {
    setPull(0);
    if (deal || !shown || (decision === 'approve' && blocked)) return;
    setDeal({ slip: shown, decision, stamped: false });
    setDeal((await hands.decide(shown, decision)) ? { slip: shown, decision, stamped: true } : null);
  };
  const hint: Decision | null = gone?.decision ?? (pull > 24 && !blocked ? 'approve' : pull < -24 ? 'hold' : null);
  const drop = () => {
    if (from.current === null) return;
    from.current = null;
    if (Math.abs(pull) > PULL) void decide(pull > 0 ? 'approve' : 'hold');
    else setPull(0);
  };
  useImperativeHandle(ref, () => ({ press: () => void decide('approve') }));

  const link: [string, () => void] = ['All orders', () => hands.open({ page: 'orders' })];
  if (!shown) {
    return (
      <Panel title="Desk" link={link} foot={<Next yard={yard} hands={hands} at="desk" />}>
        <Clear says="Desk clear">No order is waiting for a decision.</Clear>
        <NewOrder hands={hands} />
      </Panel>
    );
  }
  const { order, shop, against, short, apart } = shown;
  const others = slips.filter((s) => s.order.id !== order.id);
  const fine = slips.filter(isFine);

  return (
    <Panel
      title="Desk"
      link={link}
      foot={
        <>
          <Key onClick={() => void decide('hold')}>Keep on hold</Key>
          {short.length ? (
            <Key tone="ink" onClick={() => hands.open({ at: 'racks', on: `rack:${short[0].id}` })}>
              Order more
            </Key>
          ) : apart ? (
            <Key tone="ink" onClick={() => hands.move(apart)}>
              Move {Math.min(apart.need - apart.have, apart.more)}
            </Key>
          ) : (
            <Key tone="ink" onClick={() => void decide('approve')}>
              {against.length ? 'Approve anyway' : 'Approve'}
            </Key>
          )}
        </>
      }
    >
      <div className="relative">
        {others.length > 0 && <div className="slip-under" aria-hidden="true" />}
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
            <span className="mono">{order.number}</span>, {yard.goods(order.items)}
          </div>
          {shop && shop.creditLimit > 0 && <CreditGauge owes={shop.outstanding} adds={order.total} limit={shop.creditLimit} />}
          {against.map((why) => (
            <p key={why} className="yard-warning">
              {why}
            </p>
          ))}
          {short.map((p) => (
            <p key={p.id} className="yard-warning">
              Only {p.stock.toLocaleString('en-IN')} {p.name} in stock. Order more first.
            </p>
          ))}
          {apart && (
            <p className="yard-warning">
              {apart.in.name} has only {apart.have.toLocaleString('en-IN')} of the {apart.need.toLocaleString('en-IN')} {apart.product.name}. The rest is in {apart.from.name}: move it first.
            </p>
          )}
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
      <p className="yard-quiet mt-3">
        Or pull the slip: right to approve, left to keep on hold. <TextKey onClick={() => hands.cancel(order)}>Cancel this order</TextKey>
      </p>
      {others.length > 0 && (
        <List
          title="Also waiting"
          action={
            fine.length > 1 && (
              <Key small onClick={() => hands.approve(fine)}>
                Approve the {fine.length} that are fine
              </Key>
            )
          }
        >
          {others.map((s) => (
            <Row
              key={s.order.id}
              title={s.shop?.shopName ?? s.order.number}
              text={s.short.length ? 'Not enough stock' : s.apart ? 'Its goods are in two godowns' : s.against[0] ?? yard.goods(s.order.items)}
              value={rupees(s.order.total)}
              onClick={() => yard.sort(s.order.id, 'top')}
            />
          ))}
        </List>
      )}
      <NewOrder hands={hands} />
    </Panel>
  );
});
const NewOrder: React.FC<{ hands: Hands }> = ({ hands }) => (
  <div className="yard-quick">
    <Key small onClick={() => hands.open({ form: { kind: 'order' } })}>
      New order
    </Key>
  </div>
);

/* ---------- The loading bay ---------- */

export const BayPanel: React.FC<
  Place & {
    /** The orders that go with the next van. */
    picked: string[];
    onPick: (orderIds: string[]) => void;
  }
> = ({ yard, hands, picked, onPick }) => {
  const { ready, out, team } = yard;
  const all = ready.map((o) => o.id);
  const some = (n: number) => (n === ready.length && n > 1 ? (n === 2 ? 'both' : `all ${n}`) : many(n, 'order'));
  return (
    <Panel
      title="Loading bay"
      link={['Plan routes', () => hands.open({ page: 'routes' })]}
      foot={
        !ready.length ? (
          <Next yard={yard} hands={hands} at="bay" />
        ) : team.length ? (
          <div className="w-full min-w-0">
            <div className="text-[13px] font-medium mb-2.5">{picked.length ? `Send ${some(picked.length)} with` : 'Choose what goes with the next van'}</div>
            <div className="yard-vans">
              {team.map((a) => {
                const load = out.filter((o) => o.deliveryStaffId === a.id).length;
                return (
                  <Key key={a.id} tone={picked.length && !load ? 'ink' : 'paper'} className={picked.length ? '' : 'is-off'} disabled={!picked.length} onClick={() => hands.send(picked, a.id)} aria-label={`Send with ${a.name}`}>
                    <TruckIcon size={15} aria-hidden="true" /> {a.name.split(' ')[0]}
                    {load > 0 && <span className="font-normal opacity-70">out with {load}</span>}
                  </Key>
                );
              })}
            </div>
          </div>
        ) : (
          <Key tone="ink" onClick={() => hands.open({ form: { kind: 'staff' } })}>
            Add a delivery agent
          </Key>
        )
      }
    >
      {!ready.length && <Quiet>No crate is waiting. Approved orders come here from the desk.</Quiet>}
      <div className="space-y-2.5">
        {ready.map((o) => (
          <label key={o.id} className={`yard-item yard-crate ${picked.includes(o.id) ? 'is-chosen' : ''}`}>
            <input type="checkbox" checked={picked.includes(o.id)} onChange={() => onPick(picked.includes(o.id) ? picked.filter((id) => id !== o.id) : [...picked, o.id])} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-medium">{yard.shop(o.retailerId)?.shopName}</span>
                <span className="mono text-[12.5px]">{rupees(o.total)}</span>
              </span>
              <span className="block text-[12.5px] text-[var(--ink-soft)] mt-0.5">{yard.goods(o.items)}</span>
            </span>
          </label>
        ))}
      </div>
      {ready.length > 0 && (
        <p className="yard-quiet mt-3">
          {team.length ? 'You can also drag a crate onto a van in the picture. ' : 'With a delivery agent, a van will stand here. '}
          {ready.length > 1 && <TextKey onClick={() => onPick(picked.length === all.length ? [] : all)}>{picked.length === all.length ? 'Choose none' : 'Choose all'}</TextKey>}
        </p>
      )}
      {out.length > 0 && (
        <List>
          <Row title={`${many(out.length, 'order')} on the road`} text={[...new Set(out.map((o) => yard.driver(o.deliveryStaffId)?.name.split(' ')[0]))].join(', ')} onClick={() => hands.open({ at: 'shops' })} />
        </List>
      )}
    </Panel>
  );
};

/* ---------- The shops ---------- */

export const ShopsPanel: React.FC<Place> = ({ yard, hands }) => {
  const { out, late, delivered, data } = yard;
  const drivers = data.accounts.filter((a) => isOut(data, a.id));
  return (
    <Panel title="Shops" link={['All shops', () => hands.open({ page: 'shops' })]} foot={<Next yard={yard} hands={hands} at="shops" />}>
      {!out.length && !late.length && <Quiet>No van is out, and no shop is late with a bill.</Quiet>}
      {drivers.map((a) => {
        const load = out.filter((o) => o.deliveryStaffId === a.id);
        return (
          <div key={a.id} className="yard-item yard-round">
            <div className="yard-list-head">
              <h3>{a.name.split(' ')[0]} is on the road</h3>
              {load.length > 1 && (
                <Key small onClick={() => hands.deliver(load)}>
                  All {load.length} delivered
                </Key>
              )}
            </div>
            <ul>
              {load.map((o) => (
                <li key={o.id}>
                  <span>
                    <b>{yard.shop(o.retailerId)?.shopName}</b>
                    <span>{yard.goods(o.items)}</span>
                  </span>
                  <Key small onClick={() => hands.deliver([o])} aria-label={`${o.number} is delivered`}>
                    Delivered
                  </Key>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {late.length > 0 && (
        <>
          <List title="Late with a bill">
            {late.slice(0, MOST_LINES).map((r) => (
              <Row key={r.id} title={r.shopName} text={`Owes ${rupees(r.outstanding)} altogether`} value={rupees(r.overdue)} bad onClick={() => hands.open({ form: { kind: 'shop', id: r.id } })} />
            ))}
          </List>
          <Quiet>Press a shop to call it or to note a payment.</Quiet>
        </>
      )}
      {delivered.length > 0 && (
        <List title={`${many(delivered.length, 'order')} delivered today`}>
          {delivered.slice(0, 8).map((o) => (
            <Row key={o.id} title={yard.shop(o.retailerId)?.shopName ?? o.number} text={`${yard.goods(o.items)}, at ${fmtTime(o.deliveredAt)}`} value={rupees(o.total)} onClick={() => hands.open({ form: { kind: 'shop', id: o.retailerId } })} />
          ))}
        </List>
      )}
      <div className="yard-quick">
        <Key small onClick={() => hands.open({ form: { kind: 'retailer' } })}>
          New shop
        </Key>
      </div>
    </Panel>
  );
};

/* ---------- The bank ---------- */

const MODE: Record<string, string> = { cash: 'Cash', cheque: 'Cheque' };

export const BankPanel: React.FC<
  Place & {
    /** The payments that are taken to the bank now. */
    going: string[];
    onGoing: (paymentIds: string[]) => void;
  }
> = ({ yard, hands, going, onGoing }) => {
  const { cash, toBank, direct, deposits } = yard;
  const [slip, setSlip] = useState('');
  const [asked, setAsked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const amount = cash.flatMap((h) => h.payments).filter((p) => going.includes(p.id)).reduce((t, p) => t + p.amount, 0);
  const deposit = async () => {
    if (!slip.trim()) {
      setAsked(true);
      return field.current?.focus();
    }
    if (await hands.deposit(going, slip.trim())) {
      setSlip('');
      setAsked(false);
    }
  };
  const without = (ids: string[]) => going.filter((id) => !ids.includes(id));
  return (
    <Panel
      title="Bank"
      link={['Money and profit', () => hands.open({ page: 'money' })]}
      foot={
        toBank ? (
          <form
            className="w-full"
            onSubmit={(e) => {
              e.preventDefault();
              void deposit();
            }}
          >
            <label className="block mb-3">
              <span className="text-[13px] font-medium">Number of the bank slip</span>
              <input ref={field} className="ws-input mt-1.5" value={slip} maxLength={60} placeholder="SBI slip 44918" autoComplete="off" onChange={(e) => setSlip(e.target.value)} aria-invalid={asked && !slip.trim()} />
              {asked && !slip.trim() && <span className="block mt-1.5 text-[12.5px] text-[var(--red)]">Write down the number on the slip, so you can find the deposit again.</span>}
            </label>
            <Key type="submit" tone="ink" className={`w-full ${going.length ? '' : 'is-off'}`} disabled={!going.length}>
              {going.length ? `Deposit ${rupees(amount)}` : 'Choose what goes to the bank'}
            </Key>
          </form>
        ) : (
          <Next yard={yard} hands={hands} at="bank" />
        )
      }
    >
      {!toBank && <Clear says="All in the bank">Nobody has money of the shops any more.</Clear>}
      {cash.map((h) => {
        const ids = h.payments.map((p) => p.id);
        const all = ids.every((id) => going.includes(id));
        return (
          <div key={h.id} className={`yard-item yard-cash ${ids.some((id) => going.includes(id)) ? 'is-chosen' : ''}`}>
            <label className="yard-crate">
              <input type="checkbox" checked={all} onChange={() => onGoing(all ? without(ids) : [...without(ids), ...ids])} />
              <span className="min-w-0 flex-1 flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-medium">{yard.holder(h) === 'You' ? 'You have' : h.name}</span>
                <span className="mono text-[13.5px] font-semibold">{rupees(h.amount)}</span>
              </span>
            </label>
            <ul>
              {h.payments.map((p) => (
                <li key={p.id}>
                  <label>
                    {h.payments.length > 1 && <input type="checkbox" checked={going.includes(p.id)} onChange={() => onGoing(going.includes(p.id) ? without([p.id]) : [...going, p.id])} aria-label={`${p.number}, ${rupees(p.amount)}`} />}
                    <span className="min-w-0 flex-1">{yard.shop(p.retailerId)?.shopName ?? p.number}<span>{MODE[p.mode] ?? p.mode}, {fmtDate(p.date)}</span></span>
                    <span className="mono">{rupees(p.amount)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {direct > 0 && <p className="yard-quiet mt-3">{rupees(direct)} came straight into the bank today, by UPI or transfer.</p>}
      {deposits.length > 0 && (
        <List title="Taken to the bank before">
          {deposits.slice(0, 5).map((d) => (
            <Row key={d.ref + d.at} title={d.ref} text={`${many(d.count, 'payment')}, ${fmtDate(d.at)}`} value={rupees(d.amount)} onClick={() => hands.open({ page: 'money' })} />
          ))}
        </List>
      )}
    </Panel>
  );
};
