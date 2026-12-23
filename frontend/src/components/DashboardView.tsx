import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Map as MapIcon, Pause, Play } from 'lucide-react';
import { type Order, useDistributor } from '../context/DistributorContext';
import { api } from '../lib/api';
import { demoForecasts } from '../lib/demoInsights';
import { BooksDashboardStrip } from './books/BooksDashboardStrip';
import { Key } from './Rise';
import { drivers, isOut, PLACES, racks, type Station, waiting } from './yard/board';
import { BayPanel, DeskPanel, type DeskStamp, GatePanel, many, RackPanel, rupees, type Todo, TodoPanel } from './yard/panels';
import { DAY, useDay } from './yard/useDay';
import { type Tag, YardView } from './yard/YardView';

interface Props {
  onNavigate: (view: string) => void;
}

/** How far an order has come. */
const STEPS = ['At the desk', 'Ready to load', 'On the van', 'Delivered'];
const stepOf = (o: Order) => ({ held: 0, blocked: 0, cleared: 1, dispatched: 2, delivered: 3 })[o.status];

/** Weekly sales per product, to say how long the stock will last. */
function useWeekly(): (sku: string) => number | undefined {
  const { products, dataMode } = useDistributor();
  const [real, setReal] = useState<Record<string, number>>({});
  useEffect(() => {
    if (dataMode !== 'live') return;
    let gone = false;
    api
      .getForecasts()
      .then(({ forecasts }) => !gone && setReal(Object.fromEntries(forecasts.map((f) => [f.sku, f.avgWeeklyForecast]))))
      .catch(() => undefined); // without a forecast the line is left out
    return () => {
      gone = true;
    };
  }, [dataMode]);
  const sample = useMemo(() => (dataMode === 'live' ? {} : Object.fromEntries(demoForecasts(products).map((f) => [f.sku, f.avgWeeklyForecast]))), [products, dataMode]);
  return (sku) => (dataMode === 'live' ? real[sku] : sample[sku]);
}

export const DashboardView: React.FC<Props> = ({ onNavigate }) => {
  const app = useDistributor();
  const { orders, products, pos, returns, exceptions, tasks, staff, retailers, invoices, dataMode, findRetailer, findProduct, findStaff } = app;
  const [station, setStation] = useState<Station>('all');
  const [chosen, setChosen] = useState<string | null>(null);
  const [qty, setQty] = useState(100);
  /** The slips in the order that was chosen here. New ones go under the pile, so the slip being read never changes by itself. */
  const [sorted, setSorted] = useState<string[]>([]);
  const stamp = useRef<DeskStamp>(null);
  const day = useDay();
  const weekly = useWeekly();

  const pile = useMemo(() => {
    const ids = orders.filter(waiting).map((o) => o.id).reverse();
    return [...sorted.filter((id) => ids.includes(id)), ...ids.filter((id) => !sorted.includes(id))];
  }, [orders, sorted]);
  const data = useMemo(() => ({ products, pos, orders, staff, retailers, pile }), [products, pos, orders, staff, retailers, pile]);

  const slips = pile.map((id) => orders.find((o) => o.id === id)!);
  // Oldest first, so that a new one never moves the button under your finger.
  const oldest = [...orders].reverse();
  const ready = oldest.filter((o) => o.status === 'cleared');
  const out = oldest.filter((o) => o.status === 'dispatched');
  const arrived = pos.filter((p) => p.status === 'arrived').reverse();
  const coming = pos.filter((p) => p.status === 'transit');
  const low = products.filter((p) => p.onHand <= p.reorder);
  const vans = drivers(data).filter((s) => !isOut(data, s.id));
  const shelves = racks(products);
  const stockValue = products.reduce((t, p) => t + p.onHand * p.price, 0);
  const rackSku = station === 'racks' && chosen?.startsWith('rack:') ? chosen.slice(5) : null;
  const nameOf = (sku: string) => findProduct(sku)?.name ?? sku;
  const onItsWay = (sku: string) => pos.filter((p) => p.sku === sku && p.status !== 'received').reduce((t, p) => t + p.orderedQty, 0);

  const visited = useRef(station);
  useEffect(() => {
    if (visited.current === station) return;
    visited.current = station;
    // The button that was pressed may be gone: then the keyboard goes on from the new panel.
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.yard-title')?.focus({ preventScroll: true });
  }, [station]);

  const go = (to: Station, what: string | null = null) => {
    setStation(to);
    setChosen(what);
    if (what?.startsWith('rack:')) setQty(Math.max(10, Math.ceil((findProduct(what.slice(5))?.reorder ?? 100) / 10) * 10));
  };
  const load = (orderId: string, staffId: string) => {
    app.assignDelivery(orderId, staffId);
    setChosen(null);
  };
  const pick = (key: string) => {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (key === 'stamp' && station === 'desk') stamp.current?.press();
    else if (key === 'desk' || key === 'stamp') go('desk');
    else if (key === 'shop') go('bay', 'shop');
    else if (kind === 'truck') go('gate', key);
    else if (kind === 'rack') go('racks', key === chosen && station === 'racks' ? null : key);
    else if (kind === 'order') go('bay', orders.find((o) => o.id === id)?.status === 'cleared' ? key : 'shop');
    // A crate was chosen before: the van takes it.
    else if (isOut(data, id)) go('bay', 'shop');
    else if (chosen?.startsWith('order:') && ready.some((o) => `order:${o.id}` === chosen)) load(chosen.slice(6), id);
    else go('bay');
  };
  /** Shows where an order is right now. */
  const find = (o: Order) => {
    if (waiting(o)) {
      setSorted([o.id, ...pile.filter((id) => id !== o.id)]);
      go('desk');
    } else go('bay', o.status === 'cleared' ? `order:${o.id}` : 'shop');
    document.querySelector('.yard')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const tagOf = (key: string): Tag | null => {
    const id = key.slice(key.indexOf(':') + 1);
    if (key === 'desk') return { name: 'Desk', text: slips.length ? `${many(slips.length, 'order')} waiting` : 'nothing waiting' };
    if (key === 'stamp') return station === 'desk' && slips.length ? { name: 'Press to approve', text: findRetailer(slips[0].retailerId)?.name } : null;
    if (key === 'shop') return { name: 'Shops', text: `${many(orders.filter((o) => o.status === 'delivered').length, 'order')} delivered` };
    if (key.startsWith('rack:')) {
      const p = findProduct(id);
      return p ? { name: p.name, text: `${p.onHand} left`, tone: p.onHand <= p.reorder ? 'bad' : undefined, always: station === 'racks', short: true } : null;
    }
    if (key.startsWith('truck:')) {
      const po = pos.find((p) => p.id === id);
      return po ? { name: `${po.orderedQty} ${nameOf(po.sku)}`, text: po.status === 'arrived' ? 'at the gate' : 'on the road', always: station === 'gate' } : null;
    }
    if (key.startsWith('van:')) {
      const load = out.filter((o) => o.assignedStaff === id);
      const name = findStaff(id)?.name.split(' ')[0] ?? 'Driver';
      return { name: `${name}’s van`, text: load.length ? `at ${findRetailer(load[0].retailerId)?.name ?? 'the shop'}` : 'free' };
    }
    const o = orders.find((x) => x.id === id);
    return o ? { name: findRetailer(o.retailerId)?.name ?? o.id, text: `${o.qty} ${nameOf(o.sku)}`, always: key === chosen && station === 'bay' } : null;
  };

  const todos: Todo[] = [
    ...arrived.map((p): Todo => ({ title: `${p.orderedQty} ${nameOf(p.sku)} at the gate`, text: `Check in the truck from ${p.manufacturer}`, station: 'gate', chosen: `truck:${p.id}` })),
    ...(slips.length ? [{ title: `${many(slips.length, 'order')} ${slips.length === 1 ? 'waits' : 'wait'} for your decision`, text: `${rupees(slips.reduce((t, o) => t + o.amount, 0))} altogether`, station: 'desk' as const }] : []),
    ...(ready.length ? [{ title: `${many(ready.length, 'order')} ready to load`, text: vans.length ? `${vans.map((v) => v.name.split(' ')[0]).join(' and ')} ${vans.length === 1 ? 'is' : 'are'} free` : 'All vans are out', station: 'bay' as const }] : []),
    ...low.filter((p) => !onItsWay(p.sku)).map((p): Todo => ({ title: `${p.name} is running low`, text: `${p.onHand} left, order again at ${p.reorder}`, station: 'racks', chosen: `rack:${p.sku}` })),
  ];
  const keys: { station: Station; name: string; count: number; text: string }[] = [
    { station: 'gate', name: 'Gate', count: arrived.length, text: arrived.length ? `${arrived.length === 1 ? 'truck' : 'trucks'} to check in` : 'no truck waiting' },
    { station: 'racks', name: 'Godown', count: low.length, text: `running low, ${rupees(stockValue)} in stock` },
    { station: 'desk', name: 'Desk', count: slips.length, text: `${slips.length === 1 ? 'order waits' : 'orders wait'} for you` },
    { station: 'bay', name: 'Loading bay', count: ready.length, text: `${ready.length === 1 ? 'order' : 'orders'} to load` },
  ];
  const openReturns = returns.filter((r) => r.status === 'reported' || r.status === 'verified').length;
  const openRequests = exceptions.filter((e) => e.status === 'pending').length;
  const openTasks = tasks.filter((t) => t.status === 'assigned').length;
  const today = orders.filter((o) => day.orders.includes(o.id));
  const sent = today.filter((o) => stepOf(o) >= 2);

  const ghost = rackSku && dataMode !== 'live' ? { sku: rackSku, more: ghostBoxes(products.find((p) => p.sku === rackSku), qty) } : null;

  return (
    <div className="space-y-5">
      <div>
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

        <div className="yard-front">
          <YardView data={data} station={station} chosen={chosen} ghost={ghost} tagOf={tagOf} onPick={pick} onLoad={load}>
            {station !== 'all' && (
              <Key small className="yard-back" onClick={() => go('all')}>
                <MapIcon size={14} aria-hidden="true" /> Whole yard
              </Key>
            )}
            {day.available && (
              <div className="yard-day">
                {day.state !== 'before' && <span className="mono yard-clock">{day.state === 'over' ? '6:00 pm' : day.clock}</span>}
                <Key small tone={day.state === 'before' || day.state === 'over' ? 'gold' : 'paper'} onClick={day.press}>
                  {day.state === 'running' ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                  {{ before: 'Start the day', running: 'Pause', paused: 'Go on', over: 'Another day' }[day.state]}
                </Key>
              </div>
            )}
          </YardView>

          {station === 'all' && (
            <TodoPanel todos={todos} onGo={go}>
              {day.available && day.state === 'before' && (
                <p className="yard-hint">
                  Press <b>Start the day</b> and {DAY.length} orders come in, one by one. You approve them, load the vans and order stock.
                </p>
              )}
              {day.state === 'over' && (
                <p className="yard-hint">
                  The day is over. {many(today.length, 'order')} came in and {sent.length} went out, worth {rupees(sent.reduce((t, o) => t + o.amount, 0))}.
                </p>
              )}
            </TodoPanel>
          )}
          {station === 'gate' && <GatePanel arrived={arrived} coming={coming} chosen={chosen} nameOf={nameOf} onCheckIn={app.receivePO} onOpen={() => onNavigate('goods_receipt')} />}
          {station === 'racks' && (
            <RackPanel
              products={shelves.map((r) => r.product)}
              chosen={rackSku}
              coming={onItsWay}
              days={(p) => (weekly(p.sku) ? Math.floor(p.onHand / (weekly(p.sku)! / 7)) : null)}
              live={dataMode === 'live'}
              qty={qty}
              onQty={setQty}
              onChoose={(sku) => go('racks', sku && `rack:${sku}`)}
              onOrder={(sku, n) => {
                app.orderStock(sku, n);
                if (dataMode !== 'live') app.showToast(`${n} ${nameOf(sku)} ordered. The truck is on its way.`);
              }}
              onOpen={() => onNavigate('stock_ledger')}
            />
          )}
          {station === 'desk' && (
            <DeskPanel
              ref={stamp}
              slips={slips}
              retailer={findRetailer}
              product={findProduct}
              invoice={(id) => invoices.find((i) => i.orderId === id && i.status !== 'paid')}
              request={(id) => exceptions.find((e) => e.orderId === id && e.status === 'pending')}
              onDecide={(o, decision) => {
                const bill = invoices.find((i) => i.orderId === o.id && i.status !== 'paid');
                if (decision === 'hold') setSorted([...pile.filter((id) => id !== o.id), o.id]);
                else if (decision === 'paid' && bill) app.payInvoice(bill.id);
                else app.approveAnyway(o.id);
              }}
              onOpen={() => onNavigate('orders')}
            />
          )}
          {station === 'bay' && (
            <BayPanel
              ready={ready}
              out={out}
              vans={vans}
              anyone={drivers(data).length > 0}
              chosen={chosen}
              retailer={findRetailer}
              product={findProduct}
              driver={(id) => (id ? findStaff(id) : undefined)}
              onLoad={load}
              onDelivered={app.markDelivered}
              onRack={(sku) => go('racks', `rack:${sku}`)}
              onOpen={() => onNavigate('deliveries')}
            />
          )}
        </div>
      </div>

      <BooksDashboardStrip onNavigate={onNavigate} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <section className="lg:col-span-2 panel-card overflow-hidden" aria-label="Recent orders">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold m-0">Recent orders</h2>
            <button type="button" onClick={() => onNavigate('orders')} className="text-xs text-[var(--ink-soft)] hover:text-[var(--ink)] flex items-center gap-1">
              All orders <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
          {orders.length === 0 && <p className="m-0 p-6 text-center text-[13px] text-[var(--ink-soft)]">No orders yet. Place the first one on the Orders screen.</p>}
          <ul className="m-0 p-0 list-none divide-y divide-[var(--line)]">
            {orders.slice(0, 7).map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => find(o)} className="yard-order" title="Show where it is">
                  <span className="min-w-0">
                    <b>{findRetailer(o.retailerId)?.name ?? o.retailerId}</b>
                    <span>
                      <span className="mono">{o.id}</span>, {o.qty} {nameOf(o.sku)}
                    </span>
                  </span>
                  <span className="mono yard-amount">{rupees(o.amount)}</span>
                  <span className={`yard-way ${o.status === 'blocked' ? 'is-bad' : o.status === 'held' ? 'is-warn' : o.status === 'delivered' ? 'is-done' : ''}`}>
                    <span aria-hidden="true">
                      {STEPS.map((s, i) => (
                        <i key={s} className={i <= stepOf(o) ? 'is-on' : ''} />
                      ))}
                    </span>
                    {o.status === 'blocked' ? 'Over its limit' : o.status === 'held' ? 'Not paid yet' : STEPS[stepOf(o)]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel-card overflow-hidden" aria-label="Also open">
          <div className="panel-header">
            <h2 className="display text-sm font-semibold m-0">Also open</h2>
          </div>
          <ul className="m-0 p-0 list-none divide-y divide-[var(--line)]">
            {(
              [
                ['Damage returns to check', openReturns, 'returns'],
                ['Requests to go over a limit', openRequests, 'exceptions'],
                ['Tasks your staff still have', openTasks, 'staff'],
                ['Products to reorder', low.length, 'reorder'],
              ] as const
            ).map(([text, n, view]) => (
              <li key={view}>
                <button type="button" onClick={() => onNavigate(view)} className="yard-more">
                  <span>{text}</span>
                  <b className={`mono ${n ? '' : 'text-[var(--ink-faint)]'}`}>{n}</b>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
};

/** How many more boxes the rack would show after `qty` arrive. */
function ghostBoxes(p: { onHand: number; reorder: number } | undefined, qty: number): number {
  if (!p) return 0;
  const holds = Math.max(p.reorder * 3, p.onHand, 1);
  const boxes = (n: number) => Math.min(PLACES, Math.ceil((n / holds) * PLACES));
  return boxes(p.onHand + qty) - boxes(p.onHand);
}
