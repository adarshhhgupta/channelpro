import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Map as MapIcon, Maximize, X } from 'lucide-react';
import { Key } from '../../components/Rise';
import { reducedMotion } from '../../components/ScrollEffects';
import { isOut, moreBoxes, type Station } from '../../components/yard/board';
import { YardView } from '../../components/yard/YardView';
import { useAddress } from '../../lib/address';
import type { WsCommand } from '../engine';
import { useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';
import { many, useYard, type Where, whereIs, yardAddress } from './useYard';
import { BankPanel, BayPanel, DeskPanel, type DeskStamp, GatePanel, type Hands, RackPanel, SetupPanel, ShopsPanel, TodoPanel } from './YardPanels';

const STATIONS: Station[] = ['gate', 'racks', 'desk', 'bay', 'shops', 'bank'];
/** What was pressed is often gone a moment later, and something else stands in its place. A press this soon is not meant for that. */
const TOO_SOON = 400;

/** Follows a media query. */
function useMedia(query: string): boolean {
  const watch = useCallback(
    (then: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', then);
      return () => media.removeEventListener('change', then);
    },
    [query]
  );
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}

/** Gives the yard the whole screen. The browser itself ends that with Esc. */
function useFullScreen(): [full: boolean, toggle: () => void] {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  const toggle = () => {
    setFull(!full);
    if (!full) void document.documentElement.requestFullscreen?.().catch(() => undefined); // an iPhone cannot, but the yard still fills the window
    else if (document.fullscreenElement) void document.exitFullscreen();
  };
  return [full, toggle];
}

/** The yard with a page of its own: the picture to move around in, and beside it everything that can be done there. */
export const YardPage: React.FC<{ go: (to: string, replace?: boolean) => void; open: (to: Where) => void }> = ({ go, open: elsewhere }) => {
  const { view, run, attempt, toast, foreseen } = useOwner();
  // The place, and the thing there that is worked on, are part of the address.
  const { query } = useAddress();
  const at = query.get('at') as Station;
  const chosen = query.get('on');
  const rackId = at === 'racks' && chosen?.startsWith('rack:') ? chosen.slice(5) : undefined;
  const yard = useYard(rackId);
  const station: Station = !yard.building && STATIONS.includes(at) ? at : 'all';
  const rack = yard.data.products.find((p) => p.id === rackId && p.active);
  const [amount, setAmount] = useState({ id: '', qty: 0 });
  const qty = rack ? Math.min(yard.most(rack), amount.id === rack.id ? amount.qty : yard.suggest(rack)) : 0;
  /** Crates that stay when the next van leaves. */
  const [staying, setStaying] = useState<string[]>([]);
  const picked = yard.ready.map((o) => o.id).filter((id) => !staying.includes(id));
  /** Payments that are not taken to the bank this time. */
  const [later, setLater] = useState<string[]>([]);
  const cash = yard.cash.flatMap((h) => h.payments.map((p) => p.id));
  const going = cash.filter((id) => !later.includes(id));
  /** The cash boxes that go along with everything in them. */
  const boxes = yard.cash.filter((h) => h.payments.every((p) => going.includes(p.id))).map((h) => `cash:${h.id}`);
  const stamp = useRef<DeskStamp>(null);
  const page = useRef<HTMLDivElement>(null);
  const confirm = useConfirm();
  const [asked, toggleFull] = useFullScreen();
  /** A phone on its side has no room for anything else. */
  const sideways = useMedia('(orientation: landscape) and (max-height: 500px)');
  const full = asked || sideways;

  /** From the whole yard to one of its places is a step that Back undoes. From there on, the address only changes. */
  const visit = (to: Station, on?: string | null) => go(yardAddress(to, on), station !== 'all' && to !== 'all');
  const quietUntil = useRef(Date.now() + TOO_SOON);
  const tooSoon = () => Date.now() < quietUntil.current;
  const settle = () => (quietUntil.current = Date.now() + TOO_SOON);
  const open = (to: Where) => {
    if (tooSoon()) return;
    settle();
    if ('at' in to) visit(to.at, to.on);
    else elsewhere(to);
  };
  // Esc is a step back: out of the full window, and then to the whole yard.
  const back = asked ? toggleFull : station === 'all' ? null : () => visit('all');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && !(e.target instanceof HTMLInputElement) && !document.querySelector('.ws-overlay') && back?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // What was pressed is in the picture and on top of the panel, so both are shown from the top.
  useEffect(() => {
    page.current?.scrollTo?.({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    page.current?.querySelector('.yard-body')?.scrollTo?.({ top: 0 });
  }, [station, chosen]);
  /** What the keyboard was on. When that is gone, because the crate it belonged to has left, it goes on from the panel. */
  const focused = useRef<Element | null>(null);
  useEffect(() => {
    if (focused.current && !focused.current.isConnected && document.activeElement === document.body) page.current?.querySelector<HTMLElement>('.yard-title')?.focus({ preventScroll: true });
  });

  /* What can be done, one thing at a time. */
  const busy = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const once = async <T,>(what: () => Promise<T>): Promise<T | null> => {
    if (busy.current || tooSoon()) return null;
    busy.current = true;
    const slow = window.setTimeout(() => setWaiting(true), 300);
    try {
      return await what();
    } finally {
      window.clearTimeout(slow);
      setWaiting(false);
      busy.current = false;
      settle();
    }
  };
  /** When it is on the screen at once, the next thing can be done before the server has answered. */
  const quick = async <T,>(what: () => Promise<T>): Promise<T | null> => {
    if (busy.current || tooSoon()) return null;
    settle();
    return what();
  };
  const one = (name: WsCommand, body: object, done?: string) => (foreseen(name, body) ? quick : once)(() => run(name, body, done));
  /** One thing gets its stamped slip. For several, a line at the end says how it went. */
  const all = (name: WsCommand, bodies: object[], done: string) => {
    if (bodies.length === 1) return void one(name, bodies[0], name === 'createPurchaseOrder' ? done : undefined);
    const atOnce = bodies.every((body) => foreseen(name, body));
    void (atOnce ? quick : once)(async () => {
      const answers = atOnce ? await Promise.all(bodies.map((body) => attempt(name, body, true))) : [];
      if (!atOnce) for (const body of bodies) answers.push(await attempt(name, body, true));
      const refused = answers.flatMap((a) => (a.ok ? [] : [a.error]));
      toast(refused.length ? `${bodies.length - refused.length} of ${bodies.length} done. ${refused[0]}` : done, refused.length > 0);
    });
  };
  const first = (id: string) => yard.driver(id)?.name.split(' ')[0];
  const hands: Hands = {
    open,
    checkIn: (trucks) => all('updatePurchaseOrder', trucks.map((t) => ({ id: t.po.id, status: 'received', ...(t.instead ? { warehouseId: t.instead.id } : {}) })), `${many(trucks.length, 'truck')} checked in`),
    order: (items) => {
      const makers = [...new Set(items.map(([p]) => p.manufacturerId))];
      const bodies = makers.map((manufacturerId) => ({ manufacturerId, items: items.filter(([p]) => p.manufacturerId === manufacturerId).map(([p, n]) => ({ productId: p.id, qty: n })) }));
      all('createPurchaseOrder', bodies, `${items.map(([p, n]) => `${n} ${p.name}`).join(', ')} ordered from ${makers.map((id) => yard.maker(id)).join(' and ')}`);
    },
    decide: async ({ order, against }, decision) => {
      if (decision === 'hold') {
        yard.sort(order.id, 'bottom');
        return true;
      }
      const body = { id: order.id, ...(against.length ? { override: true } : {}) };
      const approve = async () => {
        const done = await attempt('approveOrder', body, true);
        if (!done.ok) toast(done.error, true);
        return done.ok;
      };
      if (!foreseen('approveOrder', body)) return Boolean(await once(approve));
      if (busy.current || tooSoon()) return false;
      void quick(approve);
      return true;
    },
    approve: (slips) => all('approveOrder', slips.map((s) => ({ id: s.order.id })), `${many(slips.length, 'order')} approved`),
    cancel: async (o) => {
      if (await confirm.ask(`Cancel ${o.number} from ${yard.shop(o.retailerId)?.shopName}? The shop is told.`)) await run('cancelOrder', { id: o.id }, `${o.number} cancelled`);
    },
    move: ({ product, need, have, more, in: to, from }) => {
      const n = Math.min(need - have, more);
      void one('transferStock', { productId: product.id, fromId: from.id, toId: to.id, qty: n }, `${n} ${product.name} moved to ${to.name}`);
    },
    send: (ids, staffId) => {
      if (ids.length === 1) all('assignDelivery', [{ id: ids[0], staffId }], '');
      else if (ids.length) void one('dispatchRoutes', { routes: [{ staffId, orderIds: ids }] }, `${ids.length} orders are on ${first(staffId)}’s van`);
    },
    deliver: (orders) => all('markDelivered', orders.map((o) => ({ id: o.id })), `${many(orders.length, 'order')} delivered`),
    deposit: async (paymentIds, reference) => Boolean(await one('depositPayments', { paymentIds, reference })),
  };
  const takeAlong = (ids: string[]) => setLater(cash.filter((id) => !ids.includes(id)));
  const pickCrates = (ids: string[]) => setStaying(yard.ready.map((o) => o.id).filter((id) => !ids.includes(id)));

  /** Something in the picture was pressed. */
  const pick = (key: string) => {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (kind === 'plot') return open(yard.steps.find((s) => s.step === id)!.to);
    if (key === 'stamp' && station === 'desk') return stamp.current?.press();
    if (station === 'bay' && kind === 'order' && yard.ready.some((o) => o.id === id)) return pickCrates(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    if (station === 'bay' && kind === 'van' && picked.length && !isOut(yard.data, id)) return hands.send(picked, id);
    if (station === 'bank' && kind === 'cash') {
      const mine = yard.cash.find((h) => h.id === id)?.payments.map((p) => p.id) ?? [];
      return takeAlong(boxes.includes(key) ? going.filter((x) => !mine.includes(x)) : [...going, ...mine]);
    }
    const to = whereIs(key, yard);
    visit(to.at, to.on === chosen && to.at === station ? null : to.on);
  };

  const place = { yard, hands };
  return (
    <div className={`yard-room ${full ? 'is-full' : ''}`} onFocus={(e) => (focused.current = e.target)}>
      <div ref={page} className="yard-page">
        <div className="yard-sheet">
          <div className={`yard-side ${waiting ? 'is-waiting' : ''}`} aria-busy={waiting}>
            {!yard.building && (
              <div className="yard-tabs" role="group" aria-label="Go to a place in the yard">
                <button type="button" className="yard-tab" aria-pressed={station === 'all'} onClick={() => visit('all')}>
                  <MapIcon size={17} aria-hidden="true" />
                  All
                </button>
                {yard.places.map((p) => (
                  <button key={p.at} type="button" className="yard-tab" aria-pressed={station === p.at} aria-label={`${p.name}: ${p.count} ${p.text}`} onClick={() => visit(p.at)}>
                    <b key={p.count} className={`display yard-count ${p.count ? 'is-open' : ''}`}>
                      {p.count}
                    </b>
                    {p.short}
                  </button>
                ))}
              </div>
            )}
            {station === 'all' && yard.building && <SetupPanel steps={yard.steps} open={open} />}
            {station === 'all' && !yard.building && (
              <TodoPanel
                todos={yard.todos}
                open={open}
                foot={
                  <>
                    <Key onClick={() => open({ form: { kind: 'stock' } })}>Add stock</Key>
                    <Key tone="ink" onClick={() => open({ form: { kind: 'order' } })}>
                      New order
                    </Key>
                  </>
                }
              />
            )}
            {station === 'gate' && <GatePanel {...place} chosen={chosen} />}
            {station === 'racks' && <RackPanel {...place} rack={rack} qty={qty} onQty={(n) => setAmount({ id: rack!.id, qty: n })} />}
            {station === 'desk' && <DeskPanel ref={stamp} {...place} />}
            {station === 'bay' && <BayPanel {...place} picked={picked} onPick={pickCrates} />}
            {station === 'shops' && <ShopsPanel {...place} />}
            {station === 'bank' && <BankPanel {...place} going={going} onGoing={takeAlong} />}
          </div>
          <div className="yard-stage">
            <YardView
              free
              data={yard.data}
              owner={view.tenant.id}
              station={station}
              chosen={chosen}
              picked={station === 'bay' ? picked.map((id) => `order:${id}`) : station === 'bank' ? boxes : []}
              ghost={rack && yard.maker(rack.manufacturerId) ? { product: rack.id, more: moreBoxes(rack, yard.onItsWay(rack.id) + qty) - moreBoxes(rack, yard.onItsWay(rack.id)) } : null}
              missing={yard.missing}
              tagOf={(key) => yard.tagOf(key, station, picked)}
              onPick={pick}
              onLoad={(orderId, staffId) => hands.send([orderId], staffId)}
              onWhole={() => station !== 'all' && visit('all')}
            >
              {sideways && !asked ? (
                <button type="button" className="yard-tool" aria-label="Back to the overview" title="Back to the overview" onClick={() => elsewhere({ page: 'overview' })}>
                  <X size={18} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="yard-tool" aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} onClick={toggleFull}>
                  {full ? <X size={18} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
                </button>
              )}
            </YardView>
          </div>
        </div>
      </div>
      {confirm.node}
    </div>
  );
};
