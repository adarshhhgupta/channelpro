import { useEffect, useRef, useState } from 'react';
import { demo } from './demo';
import type { WsCommand, WsData } from './engine';

/**
 * A working day for the live demo: the shops' orders come in one after another, manufacturers send what was
 * ordered, and drivers finish their deliveries. The decisions stay with the visitor.
 */

/** Which shop orders what, and when. Some will need a decision: over the limit, late with a bill, or short of stock. */
export const DAY: { clock: string; shop: string; items: [sku: string, qty: number][] }[] = [
  { clock: '9:10 am', shop: 'Sri Krishna Stores', items: [['GC-SOAP-75', 48], ['DB-HONEY-500', 12]] },
  { clock: '9:50 am', shop: 'Annapurna Bazaar', items: [['CP-ORS-200', 60]] },
  { clock: '10:30 am', shop: 'New Milan Traders', items: [['GC-HIT-400', 24]] },
  { clock: '11:15 am', shop: 'Venkatesh Enterprises', items: [['GC-SOAP-75', 60], ['DB-HONEY-500', 24]] },
  { clock: '12:05 pm', shop: 'Sri Krishna Stores', items: [['DB-CHYA-1K', 12]] },
  { clock: '1:40 pm', shop: 'Raghav Agencies', items: [['CP-ORS-200', 120], ['CP-NICO-4', 15]] },
  { clock: '2:25 pm', shop: 'Annapurna Bazaar', items: [['GC-SOAP-75', 40]] },
  { clock: '3:10 pm', shop: 'Venkatesh Enterprises', items: [['GC-HIT-400', 36]] },
  { clock: '4:20 pm', shop: 'Sri Krishna Stores', items: [['GC-SOAP-75', 60], ['DB-HONEY-500', 30]] },
  { clock: '5:30 pm', shop: 'New Milan Traders', items: [['DB-CHYA-1K', 10]] },
];
const [ORDER_EVERY, TRUCK_NEEDS, DELIVERY_NEEDS] = [7, 6, 10];

/** Does something as somebody else. What the rules refuse simply does not happen. */
function as(who: string | undefined, name: WsCommand, body: unknown): { number?: string } | null {
  try {
    return who ? (demo.act(who, name, body) as { number?: string }) : null;
  } catch {
    return null;
  }
}
const loginOf = (data: WsData, role: 'retailer' | 'manufacturer', refId?: string) => data.accounts.find((a) => a.active && a.role === role && a.refId === refId)?.id;

/** The shop's own login orders when it has one; otherwise a salesperson takes the order. */
function placeOrder({ shop, items }: (typeof DAY)[number]) {
  const data = demo.data();
  const retailer = data.retailers.find((r) => r.shopName === shop);
  as(loginOf(data, 'retailer', retailer?.id) ?? data.accounts.find((a) => a.active && a.staffCategory === 'sales')?.id, 'createOrder', {
    retailerId: retailer?.id,
    items: items.map(([sku, qty]) => ({ productId: data.products.find((p) => p.sku === sku)?.id, qty })),
  });
}
/** The manufacturer accepts and sends the goods at once, so the truck reaches the gate today. */
function sendGoods(id: string): string | null {
  const data = demo.data();
  const po = data.purchaseOrders.find((p) => p.id === id);
  const maker = loginOf(data, 'manufacturer', po?.manufacturerId);
  if (po?.status === 'sent') as(maker, 'updatePurchaseOrder', { id, status: 'accepted' });
  return as(maker, 'updatePurchaseOrder', { id, status: 'dispatched', expectedDate: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) })
    ? `${data.manufacturers.find((m) => m.id === po?.manufacturerId)?.name}’s truck is at the gate.`
    : null;
}

/** How many orders there are, and how many have left the yard. */
const tally = () => {
  const { orders } = demo.data();
  return { orders: orders.length, gone: orders.filter((o) => o.status === 'out_for_delivery' || o.status === 'delivered').length };
};

/** Calls `then` once for every key, some seconds after it first appears, if it is still there. */
function useAfter(keys: string[], seconds: number, then: (key: string) => void) {
  const latest = useRef(then);
  latest.current = then;
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    for (const [key, id] of timers.current) {
      if (keys.includes(key)) continue;
      window.clearTimeout(id);
      timers.current.delete(key);
    }
    for (const key of keys) {
      if (!timers.current.has(key)) timers.current.set(key, window.setTimeout(() => latest.current(key), seconds * 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join()]);
  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach((id) => window.clearTimeout(id));
      all.clear();
    };
  }, []);
}

export interface Day {
  state: 'before' | 'running' | 'paused' | 'over';
  clock: string;
  /** Starts, pauses or goes on. */
  press: () => void;
  /** Back to the morning. */
  reset: () => void;
}

/** `me` is who the visitor is right now: that person's work is left to the visitor. */
export function useDay(data: WsData, me: string, say: (text: string) => void): Day {
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const morning = useRef({ orders: 0, gone: 0 });

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => {
      if (step < DAY.length) placeOrder(DAY[step]);
      else {
        setRunning(false);
        const { orders, gone } = tally();
        say(`The day is over. ${orders - morning.current.orders} orders came in and ${gone - morning.current.gone} went out.`);
      }
      setStep(step + 1);
    }, step ? ORDER_EVERY * 1000 : 700);
    return () => window.clearTimeout(id);
  }, [running, step, say]);

  // What the visitor ordered comes even when no day is running. Orders from before wait to be accepted by hand.
  const ordered = data.purchaseOrders.filter((p) => (p.status === 'sent' || p.status === 'accepted') && (running || p.id.includes('_v')) && loginOf(data, 'manufacturer', p.manufacturerId) !== me);
  useAfter(ordered.map((p) => p.id), TRUCK_NEEDS, (id) => {
    const news = sendGoods(id);
    if (news) say(news);
  });
  const out = running ? data.orders.filter((o) => o.status === 'out_for_delivery' && o.deliveryStaffId !== me) : [];
  useAfter(out.map((o) => o.id), DELIVERY_NEEDS, (id) => {
    const driver = demo.data().orders.find((o) => o.id === id)?.deliveryStaffId;
    as(driver ?? undefined, 'markDelivered', { id });
  });

  return {
    state: running ? 'running' : step > DAY.length ? 'over' : step ? 'paused' : 'before',
    clock: step > DAY.length ? '6:00 pm' : step ? DAY[step - 1].clock : '9:00 am',
    press: () => {
      if (!running && (step === 0 || step > DAY.length)) {
        morning.current = tally();
        setStep(0);
      }
      setRunning(!running);
    },
    reset: () => {
      setStep(0);
      setRunning(false);
    },
  };
}
