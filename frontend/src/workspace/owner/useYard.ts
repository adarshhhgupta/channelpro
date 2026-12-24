import { useMemo, useState } from 'react';
import {
  agents, atTheBay, byStatus, deliveredToday, drivers, holders, isDue, isLow, isOpen, isOut, type Order, type Person, type Product, type PurchaseOrder, type Shop, type Station, type Step, type YardData,
} from '../../components/yard/board';
import type { Tag } from '../../components/yard/YardView';
import type { OwnerView } from '../api';
import { istDate } from '../engine';
import { fmtDate, rupees } from '../ui';
import type { Form } from './Forms';
import { type OwnerPage, useOwner } from './OwnerConsole';

/**
 * Everything the yard knows and has to do, worked out from the owner's data. The overview shows it, and the
 * yard's own page works with it.
 */

type Godown = OwnerView['warehouses'][number];
type Items = { productId: string; qty: number }[];

/** Where a task is done: at a place in the yard (`on` is the thing there), in a form, or on another page. */
export type Where = { at: Station; on?: string } | { form: Form } | { page: OwnerPage };
export interface Todo {
  title: string;
  text: string;
  to: Where;
}
export interface SetupStep extends Todo {
  step: Step;
  /** How many there are. */
  count: number;
}

/** An order that waits for a decision, and everything that speaks for or against it. */
export interface Slip {
  order: Order;
  shop?: Shop;
  /** Why the rules hold it back. The owner can still approve it. */
  against: string[];
  /** Products the godowns do not have enough of. It cannot be approved. */
  short: Product[];
  /** There is enough, but not in one godown: some has to be moved first. */
  apart: { product: Product; need: number; have: number; in: Godown; more: number; from: Godown } | null;
}
export const isFine = (s: Slip) => !s.against.length && !s.short.length && !s.apart;

export interface Truck {
  po: PurchaseOrder;
  /** Expected today or earlier: it stands at the gate. */
  due: boolean;
  units: number;
  godown?: Godown;
  /** Does its load still fit in there? */
  fits: boolean;
  /** Another godown with enough room, when it does not. */
  instead?: Godown;
}

export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : more}`;
const firstName = (p?: Person) => p?.name.split(' ')[0] ?? '';
const units = (items: Items) => items.reduce((t, i) => t + i.qty, 0);
const roomIn = (w: Godown) => (w.capacity > 0 ? w.capacity - w.used : Infinity);
const inTens = (n: number) => Math.max(10, Math.ceil(n / 10) * 10);

/** Slips that were put under the pile stay there while other pages are open. */
let kept: { owner: string; order: string[] } = { owner: '', order: [] };

const STEPS: Record<Step, { title: string; text: string; form: Form }> = {
  warehouse: { title: 'Add your godown', text: 'Its name, place and how much it holds', form: { kind: 'warehouse' } },
  manufacturer: { title: 'Add manufacturers', text: 'The companies you buy from', form: { kind: 'manufacturer' } },
  product: { title: 'Add products', text: 'Prices, and when to order again', form: { kind: 'product' } },
  stock: { title: 'Enter opening stock', text: 'What is in the godown today', form: { kind: 'stock' } },
  retailer: { title: 'Add retail shops', text: 'With their credit limits', form: { kind: 'retailer' } },
  staff: { title: 'Add your team', text: 'Everybody gets a login with a PIN', form: { kind: 'staff' } },
};
const ORDER = Object.keys(STEPS) as Step[];

export function useYard(asked?: string) {
  const { view } = useOwner();
  const { orders, products, purchaseOrders, retailers, warehouses, dashboard } = view;
  const [sorted, setSorted] = useState(() => (kept.owner === view.tenant.id ? kept.order : []));

  /** The waiting orders, the top one first. New ones go under the pile, so the slip being read never changes by itself. */
  const pile = useMemo(() => {
    const ids = byStatus(orders, 'placed').map((o) => o.id).reverse();
    return [...sorted.filter((id) => ids.includes(id)), ...ids.filter((id) => !sorted.includes(id))];
  }, [orders, sorted]);
  const data = useMemo<YardData>(() => ({ ...view, pile, asked }), [view, pile, asked]);
  /** Sold per day over the last four weeks. */
  const pace = useMemo(() => {
    const since = new Date(Date.now() - 28 * 86_400_000).toISOString();
    const sold = new Map<string, number>();
    for (const o of orders) if (o.status !== 'cancelled' && o.createdAt > since) for (const i of o.items) sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.qty / 28);
    return sold;
  }, [orders]);

  return useMemo(() => {
    const product = (id: string) => products.find((p) => p.id === id);
    const shop = (id: string) => retailers.find((r) => r.id === id);
    const maker = (id: string | null) => view.manufacturers.find((m) => m.id === id)?.name;
    /** "60 Cinthol Soap, 12 Dabur Honey" */
    const goods = (items: Items) => items.map((i) => `${i.qty} ${product(i.productId)?.name ?? 'items'}`).join(', ');
    const inGodown = (id: string, w: Godown) => product(id)?.byWarehouse.find((s) => s.warehouseId === w.id)?.qty ?? 0;

    /* The desk */
    const apart = (items: Items): Slip['apart'] => {
      const lacks = (w: Godown) => items.filter((i) => inGodown(i.productId, w) < i.qty);
      const best = [...warehouses].sort((a, b) => lacks(a).length - lacks(b).length)[0];
      const item = best && lacks(best)[0];
      if (!item) return null;
      const others = warehouses.filter((w) => w !== best).sort((a, b) => inGodown(item.productId, b) - inGodown(item.productId, a));
      return others[0] ? { product: product(item.productId)!, need: item.qty, have: inGodown(item.productId, best), in: best, more: inGodown(item.productId, others[0]), from: others[0] } : null;
    };
    const slips: Slip[] = pile.map((id) => {
      const order = orders.find((o) => o.id === id)!;
      const s = shop(order.retailerId);
      const over = s && s.creditLimit > 0 ? s.outstanding + order.total - s.creditLimit : 0;
      const short = order.items.flatMap((i) => ((product(i.productId)?.stock ?? 0) < i.qty ? [product(i.productId)!] : []));
      return {
        order,
        shop: s,
        against: [...(over > 0 ? [`${rupees(over)} above its credit limit.`] : []), ...(s?.overdue ? [`${rupees(s.overdue)} of its bills are overdue.`] : [])],
        short,
        apart: short.length ? null : apart(order.items),
      };
    });

    /* The gate and the racks */
    const open = purchaseOrders.filter(isOpen).map((po): Truck => {
      const [n, godown] = [units(po.items), warehouses.find((w) => w.id === po.warehouseId) ?? warehouses[0]];
      const fits = !godown || roomIn(godown) >= n;
      return { po, due: isDue(po, data), units: n, godown, fits, instead: fits ? undefined : warehouses.find((w) => roomIn(w) >= n) };
    });
    const due = open.filter((t) => t.due).reverse();
    const trucks = [...due, ...open.filter((t) => !t.due).sort((a, b) => (a.po.expectedDate ?? '').localeCompare(b.po.expectedDate ?? ''))];
    const onItsWay = (id: string) => open.reduce((t, { po }) => t + units(po.items.filter((i) => i.productId === id)), 0);
    const low = products.filter(isLow);
    /** What runs low, is not ordered yet, and can be ordered. */
    const toOrder = low.filter((p) => !onItsWay(p.id) && maker(p.manufacturerId));
    /** How many to order: enough for two weeks, and never less than the level at which it is ordered. */
    const suggest = (p: Product) => inTens(Math.max(p.reorderLevel, (pace.get(p.id) ?? 0) * 14));

    /* The loading bay and the shops */
    const [ready, out, delivered] = [atTheBay(orders), byStatus(orders, 'out_for_delivery'), deliveredToday(data).reverse()];
    const team = agents(data).filter((a) => a.active);
    const free = drivers(data).filter((a) => a.active && !isOut(data, a.id));
    const driver = (id: string | null) => view.accounts.find((a) => a.id === id);
    const late = retailers.filter((r) => r.overdue > 0).sort((a, b) => b.overdue - a.overdue);

    /* The bank */
    const cash = holders(data);
    const toBank = cash.reduce((t, h) => t + h.amount, 0);
    const notInBank = cash.reduce((t, h) => t + h.payments.length, 0);
    /** What reached the bank, the last first. Payments that were taken there together stand together. */
    const deposits = new Map<string, { ref: string; at: string; amount: number; count: number }>();
    const carried = (p: { mode: string }) => p.mode === 'cash' || p.mode === 'cheque';
    for (const p of view.payments) {
      if (p.status !== 'deposited' || !p.depositedAt || !p.depositRef || !carried(p)) continue;
      const key = `${p.depositRef} ${p.depositedAt}`;
      const was = deposits.get(key);
      deposits.set(key, { ref: p.depositRef, at: p.depositedAt, amount: (was?.amount ?? 0) + p.amount, count: (was?.count ?? 0) + 1 });
    }
    /** Paid by phone or bank transfer today, without anybody carrying it. */
    const direct = view.payments.filter((p) => p.status === 'deposited' && !carried(p) && istDate(p.at) === view.today).reduce((t, p) => t + p.amount, 0);
    const holder = (h: { id: string; name: string }) => (h.id === view.me.id ? 'You' : h.name.split(' ')[0]);

    /* What is still to be built, and what is to be done */
    const missing = ORDER.filter((s) => !dashboard.setup[s]);
    /** Until there is something to sell and somebody to sell it to, building comes first. */
    const building = missing.some((s) => s !== 'manufacturer' && s !== 'staff');
    const counts: Record<Step, number> = { warehouse: warehouses.length, manufacturer: view.manufacturers.length, product: products.length, stock: products.filter((p) => p.stock > 0).length, retailer: retailers.length, staff: view.accounts.filter((a) => a.role === 'staff' && a.active).length };
    const steps: SetupStep[] = ORDER.map((step) => ({ step, count: counts[step], title: STEPS[step].title, text: STEPS[step].text, to: { form: STEPS[step].form } }));
    const review = view.messages.filter((m) => m.status === 'needs_review' || m.status === 'unknown_sender').length;
    const todos: Todo[] = [
      ...due.map((t): Todo => ({ title: `Check in the truck from ${maker(t.po.manufacturerId)}`, text: goods(t.po.items), to: { at: 'gate', on: `truck:${t.po.id}` } })),
      ...(slips.length ? [{ title: `${many(slips.length, 'order')} ${slips.length === 1 ? 'waits' : 'wait'} for your decision`, text: `${rupees(slips.reduce((t, s) => t + s.order.total, 0))} altogether`, to: { at: 'desk' as const } }] : []),
      ...(ready.length ? [{ title: `${many(ready.length, 'order')} ready to load`, text: free.length ? `${free.map(firstName).join(' and ')} ${free.length === 1 ? 'is' : 'are'} free` : team.length ? 'All vans are out' : 'Nobody drives yet', to: { at: 'bay' as const } }] : []),
      ...low.filter((p) => !onItsWay(p.id)).slice(0, 3).map((p): Todo => ({ title: `${p.name} is running low`, text: `${p.stock} left, order again at ${p.reorderLevel}`, to: { at: 'racks', on: `rack:${p.id}` } })),
      ...(late.length ? [{ title: `${rupees(dashboard.overdue)} of bills are overdue`, text: many(late.length, 'shop'), to: { at: 'shops' as const } }] : []),
      ...(toBank ? [{ title: `${rupees(toBank)} has to go to the bank`, text: cash.map((h) => `${holder(h)} ${h.id === view.me.id ? 'have' : 'has'} ${rupees(h.amount)}`).join(', '), to: { at: 'bank' as const } }] : []),
      ...(review ? [{ title: `${many(review, 'WhatsApp message')} to look at`, text: 'They could not become an order by themselves', to: { page: 'whatsapp' as const } }] : []),
      ...steps.filter((s) => !s.count),
      ...(orders.length ? [] : [{ title: 'Take your first order', text: 'A shop with its own login can also order by itself', to: { form: { kind: 'order' as const } } }]),
    ];
    const places: { at: Station; name: string; short: string; count: number; text: string }[] = [
      { at: 'gate', name: 'Gate', short: 'Gate', count: due.length, text: due.length ? `${due.length === 1 ? 'truck' : 'trucks'} to check in` : open.length ? `${many(open.length, 'order')} on the way` : 'no truck coming' },
      { at: 'racks', name: 'Godown', short: 'Godown', count: low.length, text: 'running low' },
      { at: 'desk', name: 'Desk', short: 'Desk', count: slips.length, text: `${slips.length === 1 ? 'order waits' : 'orders wait'} for you` },
      { at: 'bay', name: 'Loading bay', short: 'Bay', count: ready.length, text: `${ready.length === 1 ? 'order' : 'orders'} to load, ${out.length} on the road` },
      { at: 'shops', name: 'Shops', short: 'Shops', count: late.length, text: late.length ? `late, ${rupees(dashboard.overdue)}` : 'late with a bill' },
      { at: 'bank', name: 'Bank', short: 'Bank', count: notInBank, text: notInBank ? `${notInBank === 1 ? 'payment' : 'payments'} to deposit, ${rupees(toBank)}` : 'payments to deposit' },
    ];

    /* What is written in the picture. Something without a tag cannot be pressed. */
    const tagOf = (key: string, station: Station, picked: string[] = []): Tag | null => {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      const whole = station === 'all';
      const task = (n: number, more: string): Partial<Tag> => (whole && n ? { always: true, short: true, tone: 'gold', text: String(n), more: ` ${more}` } : {});
      if (kind === 'plot') return { name: STEPS[id as Step].title, always: missing[0] === id && whole };
      if (building) return null;
      if (key === 'desk') return { name: 'Desk', text: slips.length ? `${many(slips.length, 'order')} waiting` : 'nothing waiting', ...task(slips.length, 'to approve') };
      if (key === 'stamp') {
        const top = station === 'desk' ? slips[0] : undefined;
        return !top || top.short.length || top.apart ? null : top.against.length ? { name: 'Approve anyway', tone: 'bad', always: true } : { name: 'Press to approve', always: true };
      }
      if (kind === 'zone') {
        const place = places.find((p) => p.at === id)!;
        const next = trucks[0];
        if (id === 'gate' && station === 'gate' && !due.length) return { name: 'No truck is waiting', text: next ? `next: ${fmtDate(next.po.expectedDate)}, ${maker(next.po.manufacturerId)}` : 'order stock and one will come', always: true };
        return { name: place.name, text: place.count ? `${place.count} ${place.text}` : place.text, ...(id === 'bay' ? task(ready.length, 'to load') : id === 'shops' ? task(late.length, 'late') : {}) };
      }
      if (kind === 'cash') {
        const h = cash.find((x) => x.id === id);
        return h ? { name: `${holder(h)} ${h.id === view.me.id ? 'have' : 'has'} ${rupees(h.amount)}`, text: `from ${many(h.payments.length, 'payment')}`, always: station === 'bank', ...(whole && h === cash[0] ? { always: true, short: true, tone: 'gold', text: rupees(toBank), more: ' to deposit' } : {}) } : null;
      }
      if (kind === 'rack') {
        const p = product(id);
        return p ? { name: p.name, text: String(p.stock), more: ' left', tone: isLow(p) ? 'bad' : undefined, always: station === 'racks' || (whole && isLow(p)), short: true } : null;
      }
      if (kind === 'truck') {
        const t = trucks.find(({ po }) => po.id === id);
        return t ? { name: goods(t.po.items), text: t.due ? 'to check in' : `on the road, ${fmtDate(t.po.expectedDate)}`, always: station === 'gate', ...(t === due[0] ? task(due.length, 'to check in') : {}) } : null;
      }
      if (kind === 'van') {
        const load = out.filter((o) => o.deliveryStaffId === id);
        const send = station === 'bay' && !load.length && picked.length > 0;
        return send
          ? { name: `Send with ${firstName(driver(id))}`, tone: 'gold', always: true }
          : { name: `${firstName(driver(id))}’s van`, text: load.length ? `with ${many(load.length, 'order')}` : 'free', always: station === 'shops' && load.length > 0 };
      }
      const o = orders.find((x) => x.id === id);
      return o ? { name: shop(o.retailerId)?.shopName ?? o.number, text: goods(o.items) } : null;
    };

    return {
      data, pile, slips, trucks, due, low, toOrder, ready, out, delivered, team, late, missing, building, steps, todos, places,
      cash, toBank, direct, deposits: [...deposits.values()].sort((a, b) => b.at.localeCompare(a.at)), holder,
      product, shop, maker, goods, driver, onItsWay, suggest, tagOf,
      /** How many days the stock will last at the current pace, if anything was sold. */
      days: (p: Product) => (pace.get(p.id) ? Math.floor(p.stock / pace.get(p.id)!) : null),
      /** The largest order that makes sense. */
      most: (p: Product) => inTens(Math.max(50, p.reorderLevel * 3, (pace.get(p.id) ?? 0) * 42)),
      /** Puts a slip on top of the pile, or under all the others. */
      sort(id: string, to: 'top' | 'bottom') {
        const others = pile.filter((x) => x !== id);
        const order = to === 'top' ? [id, ...others] : [...others, id];
        kept = { owner: view.tenant.id, order };
        setSorted(order);
      },
    };
  }, [view, data, pile, pace, orders, products, purchaseOrders, retailers, warehouses, dashboard]);
}
export type YardState = ReturnType<typeof useYard>;

/** Where a thing in the picture belongs. */
export function whereIs(key: string, yard: YardState): { at: Station; on?: string } {
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'zone') return { at: id as Station };
  if (kind === 'truck') return { at: 'gate', on: key };
  if (kind === 'rack') return { at: 'racks', on: key };
  if (kind === 'van') return yard.out.some((o) => o.deliveryStaffId === id) ? { at: 'shops' } : { at: 'bay' };
  if (kind === 'cash') return { at: 'bank' };
  if (kind === 'order') return yard.ready.some((o) => o.id === id) ? { at: 'bay' } : { at: 'shops' };
  return { at: 'desk' };
}
/** `/demo/yard?at=racks&on=rack:prd_1` */
export const yardAddress = (at: Station = 'all', on?: string | null) => `yard${at === 'all' ? '' : `?at=${at}${on ? `&on=${on}` : ''}`}`;
