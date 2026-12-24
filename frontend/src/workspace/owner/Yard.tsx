import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, Play } from 'lucide-react';
import { Key } from '../../components/Rise';
import { agents, atTheBay, byStatus, deliveredToday, drivers, isDue, isLow, isOpen, isOut, moreBoxes, type Order, racks, type Station, type Step } from '../../components/yard/board';
import { BayPanel, type Decision, DeskPanel, type DeskStamp, GatePanel, goods, many, RackPanel, SetupPanel, type SetupStep, type Slip, type Todo, TodoPanel } from '../../components/yard/panels';
import { type Tag, YardView } from '../../components/yard/YardView';
import { rupees, useConfirm } from '../ui';
import { type OwnerPage, useOwner } from './OwnerConsole';

const STEPS: Record<Step, { title: string; text: string; page: OwnerPage }> = {
  warehouse: { title: 'Add your godown', text: 'Its name, place and how much it holds', page: 'inventory' },
  manufacturer: { title: 'Add manufacturers', text: 'The companies you buy from', page: 'purchases' },
  product: { title: 'Add products', text: 'Prices, and when to order again', page: 'inventory' },
  stock: { title: 'Enter opening stock', text: 'What is in the godown today', page: 'inventory' },
  retailer: { title: 'Add retail shops', text: 'With their credit limits', page: 'shops' },
  staff: { title: 'Add your team', text: 'Everybody gets a login with a PIN', page: 'team' },
};
const ORDER = Object.keys(STEPS) as Step[];

/** The owner's yard: where goods and orders are right now, and what can be done about it. */
export const Yard: React.FC<{ go: (page: OwnerPage) => void }> = ({ go: openPage }) => {
  const { view, run, attempt, toast, day } = useOwner();
  const { orders, products, purchaseOrders, retailers, today, dashboard } = view;
  const [station, setStation] = useState<Station>('all');
  const [chosen, setChosen] = useState<string | null>(null);
  const [qty, setQty] = useState(100);
  /** Crates that stay when the next van leaves. */
  const [staying, setStaying] = useState<string[]>([]);
  /** The slips in the order that was chosen here. New ones go under the pile, so the slip being read never changes by itself. */
  const [sorted, setSorted] = useState<string[]>([]);
  const stamp = useRef<DeskStamp>(null);
  const confirm = useConfirm();

  const pile = useMemo(() => {
    const ids = byStatus(orders, 'placed').map((o) => o.id).reverse();
    return [...sorted.filter((id) => ids.includes(id)), ...ids.filter((id) => !sorted.includes(id))];
  }, [orders, sorted]);
  const rackId = station === 'racks' && chosen?.startsWith('rack:') ? chosen.slice(5) : undefined;
  const data = useMemo(() => ({ ...view, pile, asked: rackId }), [view, pile, rackId]);
  const missing = useMemo(() => ORDER.filter((s) => !dashboard.setup[s]), [dashboard]);
  /** Until there is something to sell and somebody to sell it to, building comes first. */
  const building = missing.some((s) => s !== 'manufacturer' && s !== 'staff');

  const product = (id: string) => products.find((p) => p.id === id);
  const shop = (id: string) => retailers.find((r) => r.id === id);
  const maker = (id: string | null) => view.manufacturers.find((m) => m.id === id)?.name;
  const slips: Slip[] = pile.map((id) => {
    const order = orders.find((o) => o.id === id)!;
    const s = shop(order.retailerId);
    const over = s && s.creditLimit > 0 ? s.outstanding + order.total - s.creditLimit : 0;
    return {
      order,
      shop: s,
      against: [...(over > 0 ? [`${rupees(over)} above its credit limit.`] : []), ...(s?.overdue ? [`${rupees(s.overdue)} of its bills are overdue.`] : [])],
      short: order.items.flatMap((i) => (product(i.productId)!.stock < i.qty ? [product(i.productId)!] : [])),
    };
  });
  const ready = useMemo(() => atTheBay(orders), [orders]);
  const out = byStatus(orders, 'out_for_delivery');
  const picked = ready.map((o) => o.id).filter((id) => !staying.includes(id));
  const team = agents(data);
  const free = drivers(data).filter((a) => !isOut(data, a.id));
  const open = purchaseOrders.filter(isOpen).map((po) => ({ po, due: isDue(po, data) }));
  const trucks = [...open.filter((t) => t.due).reverse(), ...open.filter((t) => !t.due)];
  const due = open.filter((t) => t.due);
  const low = products.filter(isLow);
  const shelves = racks(data);
  const onItsWay = (id: string) => open.reduce((t, { po }) => t + po.items.filter((i) => i.productId === id).reduce((n, i) => n + i.qty, 0), 0);
  /** Sold per day over the last four weeks. */
  const pace = useMemo(() => {
    const since = new Date(Date.now() - 28 * 86_400_000).toISOString();
    const sold = new Map<string, number>();
    for (const o of orders) if (o.status !== 'cancelled' && o.createdAt > since) for (const i of o.items) sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.qty / 28);
    return sold;
  }, [orders]);
  const rack = rackId ? product(rackId) : undefined;
  const most = rack ? Math.max(50, Math.ceil(Math.max(rack.reorderLevel * 3, (pace.get(rack.id) ?? 0) * 42) / 10) * 10) : 50;

  /** What the keyboard was on. When that is gone, because the crate it belonged to has left, it goes on from the panel. */
  const focused = useRef<Element | null>(null);
  useEffect(() => {
    if (focused.current && !focused.current.isConnected && document.activeElement === document.body) document.querySelector<HTMLElement>('.yard-title')?.focus({ preventScroll: true });
  });

  const go = (to: Station, what: string | null = null) => {
    setStation(to);
    setChosen(what);
    const p = what?.startsWith('rack:') ? product(what.slice(5)) : undefined;
    if (p) setQty(Math.max(10, Math.ceil(Math.max(p.reorderLevel, (pace.get(p.id) ?? 0) * 14) / 10) * 10));
  };
  const send = (ids: string[], staffId: string) => {
    const name = team.find((a) => a.id === staffId)?.name.split(' ')[0];
    if (ids.length === 1) void run('assignDelivery', { id: ids[0], staffId });
    else if (ids.length) void run('dispatchRoutes', { routes: [{ staffId, orderIds: ids }] }, `${ids.length} orders are on ${name}’s van`);
    setChosen(null);
  };
  const decide = async ({ order, against }: Slip, decision: Decision) => {
    if (decision === 'hold') {
      setSorted([...pile.filter((id) => id !== order.id), order.id]);
      return true;
    }
    const done = await attempt('approveOrder', { id: order.id, ...(against.length ? { override: true } : {}) }, true);
    if (!done.ok) toast(done.error.replace(/ Approve anyway to override\.?/, ''), true);
    return done.ok;
  };
  const toggle = (id: string) => setStaying(staying.includes(id) ? staying.filter((x) => x !== id) : [...staying, id]);
  const pick = (key: string) => {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (kind === 'plot') openPage(STEPS[id as Step].page);
    else if (key === 'stamp' && station === 'desk') stamp.current?.press();
    else if (key === 'desk' || key === 'stamp') go('desk');
    else if (key === 'shop') go('bay', 'shop');
    else if (kind === 'truck') go('gate', key);
    else if (kind === 'rack') go('racks', key === chosen && station === 'racks' ? null : key);
    else if (kind === 'order' && ready.some((o) => o.id === id)) station === 'bay' ? toggle(id) : go('bay');
    else if (kind === 'order') go('bay', 'shop');
    else if (station === 'bay' && picked.length) send(picked, id);
    else go('bay', isOut(data, id) ? 'shop' : null);
  };

  const tagOf = (key: string): Tag | null => {
    const id = key.slice(key.indexOf(':') + 1);
    if (key.startsWith('plot:')) return { name: STEPS[id as Step].title, always: missing[0] === id && station === 'all' };
    if (key === 'desk') return building ? null : { name: 'Desk', text: slips.length ? `${many(slips.length, 'order')} waiting` : 'nothing waiting' };
    if (key === 'stamp') return station === 'desk' && slips.length && !slips[0].short.length ? { name: 'Press to approve', text: slips[0].shop?.shopName } : null;
    if (key === 'shop') return { name: 'Shops', text: `${many(deliveredToday(data).length, 'order')} delivered today` };
    if (key.startsWith('rack:')) {
      const p = product(id);
      return p ? { name: p.name, text: `${p.stock}`, more: ' left', tone: isLow(p) ? 'bad' : undefined, always: station === 'racks', short: true } : null;
    }
    if (key.startsWith('truck:')) {
      const t = trucks.find(({ po }) => po.id === id);
      return t ? { name: goods(t.po.items, product), text: t.due ? 'to check in' : 'on the road', always: station === 'gate' } : null;
    }
    if (key.startsWith('van:')) {
      const load = out.filter((o) => o.deliveryStaffId === id);
      return { name: `${team.find((a) => a.id === id)?.name.split(' ')[0]}’s van`, text: load.length ? `with ${many(load.length, 'order')}` : 'free' };
    }
    const o = orders.find((x) => x.id === id);
    return o ? { name: shop(o.retailerId)?.shopName ?? o.number, text: goods(o.items, product) } : null;
  };

  const review = view.messages.filter((m) => m.status === 'needs_review' || m.status === 'unknown_sender').length;
  const steps: SetupStep[] = ORDER.map((s) => ({ ...STEPS[s], done: !missing.includes(s), open: () => openPage(STEPS[s].page) }));
  const todos: Todo[] = [
    ...due.map(({ po }): Todo => ({ title: `Check in the truck from ${maker(po.manufacturerId)}`, text: goods(po.items, product), open: () => go('gate', `truck:${po.id}`) })),
    ...(slips.length ? [{ title: `${many(slips.length, 'order')} ${slips.length === 1 ? 'waits' : 'wait'} for your decision`, text: `${rupees(slips.reduce((t, s) => t + s.order.total, 0))} altogether`, open: () => go('desk') }] : []),
    ...(ready.length ? [{ title: `${many(ready.length, 'order')} ready to load`, text: free.length ? `${free.map((a) => a.name.split(' ')[0]).join(' and ')} ${free.length === 1 ? 'is' : 'are'} free` : team.length ? 'All vans are out' : 'Nobody drives yet', open: () => go('bay') }] : []),
    ...low.filter((p) => !onItsWay(p.id)).slice(0, 4).map((p): Todo => ({ title: `${p.name} is running low`, text: `${p.stock} left, order again at ${p.reorderLevel}`, open: () => go('racks', `rack:${p.id}`) })),
    ...(review ? [{ title: `${many(review, 'WhatsApp message')} to look at`, text: 'They could not become an order by themselves', open: () => openPage('whatsapp') }] : []),
    ...(dashboard.overdue ? [{ title: `${rupees(dashboard.overdue)} of bills are overdue`, text: many(retailers.filter((r) => r.overdue > 0).length, 'shop'), open: () => openPage('shops') }] : []),
    ...steps.filter((s) => !s.done),
    ...(orders.length ? [] : [{ title: 'Take your first order', text: 'A shop with its own login can also order by itself', open: () => openPage('orders') }]),
  ];
  const keys: { station: Station; name: string; count: number; text: string }[] = [
    { station: 'gate', name: 'Gate', count: due.length, text: due.length ? `${due.length === 1 ? 'truck' : 'trucks'} to check in` : open.length ? `${many(open.length, 'order')} on the way` : 'no truck coming' },
    { station: 'racks', name: 'Godown', count: low.length, text: `running low, ${rupees(dashboard.stockValue)} in stock` },
    { station: 'desk', name: 'Desk', count: slips.length, text: `${slips.length === 1 ? 'order waits' : 'orders wait'} for you` },
    { station: 'bay', name: 'Loading bay', count: ready.length, text: `${ready.length === 1 ? 'order' : 'orders'} to load, ${out.length} on the road` },
  ];

  return (
    <div onFocus={(e) => (focused.current = e.target)}>
      {!building && (
        <div className="yard-keys" role="group" aria-label="Go to a place in the yard">
          {keys.map((k, i) => (
            <Key key={k.station} order={i} className="yard-key" aria-pressed={station === k.station} onClick={() => (station === k.station ? go('all') : go(k.station))}>
              <span key={k.count} className={`display yard-count ${k.count ? 'is-open' : ''}`}>
                {k.count}
              </span>
              <span className="min-w-0 text-left">
                <span className="block font-semibold">{k.name}</span>
                <span className="yard-key-text">{k.text}</span>
              </span>
            </Key>
          ))}
        </div>
      )}
      <div className="yard-front">
        <YardView
          data={data}
          owner={view.tenant.id}
          station={station}
          chosen={chosen}
          picked={station === 'bay' ? picked.map((id) => `order:${id}`) : []}
          ghost={rack && maker(rack.manufacturerId) ? { product: rack.id, more: moreBoxes(rack, qty) } : null}
          missing={missing}
          tagOf={tagOf}
          onPick={pick}
          onLoad={(orderId, staffId) => send([orderId], staffId)}
        >
          {station !== 'all' && (
            <Key small className="yard-back" onClick={() => go('all')}>
              <MapIcon size={14} aria-hidden="true" /> Whole yard
            </Key>
          )}
        </YardView>

        {station === 'all' && building && <SetupPanel steps={steps} />}
        {station === 'all' && !building && (
          <TodoPanel todos={todos}>
            {day?.state === 'before' && (
              <div className="yard-hint">
                Let a working day begin: orders come in one by one, trucks arrive and vans come back.
                <Key small tone="gold" onClick={day.press}>
                  <Play size={13} aria-hidden="true" /> Start the day
                </Key>
              </div>
            )}
          </TodoPanel>
        )}
        {station === 'gate' && (
          <GatePanel trucks={trucks} today={today} chosen={chosen} maker={maker} product={product} onCheckIn={(id) => void run('updatePurchaseOrder', { id, status: 'received' })} onOpen={() => openPage('purchases')} />
        )}
        {station === 'racks' && (
          <RackPanel
            products={shelves.map((r) => r.product)}
            total={products.filter((p) => p.active).length}
            chosen={rackId ?? null}
            coming={onItsWay}
            days={(p) => (pace.get(p.id) ? Math.floor(p.stock / pace.get(p.id)!) : null)}
            maker={maker}
            qty={Math.min(qty, most)}
            most={most}
            onQty={setQty}
            onChoose={(id) => go('racks', id && `rack:${id}`)}
            onOrder={(p, n) => void run<{ number: string }>('createPurchaseOrder', { manufacturerId: p.manufacturerId, items: [{ productId: p.id, qty: n }] }, (po) => `${po.number}: ${n} ${p.name} ordered from ${maker(p.manufacturerId)}`)}
            onOpen={() => openPage('inventory')}
            onForecast={() => openPage('forecast')}
          />
        )}
        {station === 'desk' && (
          <DeskPanel
            ref={stamp}
            slips={slips}
            product={product}
            onDecide={decide}
            onCancel={async (o: Order) => {
              if (await confirm.ask(`Cancel ${o.number} from ${shop(o.retailerId)?.shopName}? The shop is told.`)) await run('cancelOrder', { id: o.id }, `${o.number} cancelled`);
            }}
            onRack={(id) => go('racks', `rack:${id}`)}
            onOpen={() => openPage('orders')}
          />
        )}
        {station === 'bay' && (
          <BayPanel
            ready={ready}
            out={out}
            picked={picked}
            agents={team.filter((a) => a.active).map((person) => ({ person, out: out.filter((o) => o.deliveryStaffId === person.id).length }))}
            chosen={chosen}
            shop={shop}
            product={product}
            onPick={toggle}
            onSend={(staffId) => send(picked, staffId)}
            onDelivered={(o) => void run('markDelivered', { id: o.id })}
            onTeam={() => openPage('team')}
            onOpen={() => openPage('routes')}
          />
        )}
      </div>
      {confirm.node}
    </div>
  );
};
