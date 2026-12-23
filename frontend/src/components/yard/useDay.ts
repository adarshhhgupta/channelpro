import { useEffect, useRef, useState } from 'react';
import { useDistributor } from '../../context/DistributorContext';

/**
 * A working day for the sample data: the shops' orders come in one after another, trucks reach the gate
 * and drivers finish their deliveries. The decisions stay with the person watching. With real data none
 * of this runs.
 */

/** Which shop orders what, and when. Some of them will have to wait: they are over their limit or pay first. */
export const DAY: { clock: string; order: [retailerId: string, sku: string, qty: number] }[] = [
  { clock: '9:10 am', order: ['RET-05', 'SKU-TP-009', 24] },
  { clock: '9:50 am', order: ['RET-04', 'SKU-CO-012', 60] },
  { clock: '10:30 am', order: ['RET-02', 'SKU-DT-021', 48] },
  { clock: '11:15 am', order: ['RET-01', 'SKU-RC-005', 12] },
  { clock: '12:05 pm', order: ['RET-03', 'SKU-CO-012', 90] },
  { clock: '1:40 pm', order: ['RET-05', 'SKU-DT-021', 36] },
  { clock: '2:25 pm', order: ['RET-01', 'SKU-TP-009', 40] },
  { clock: '3:10 pm', order: ['RET-02', 'SKU-RC-005', 18] },
  { clock: '4:20 pm', order: ['RET-04', 'SKU-TP-009', 55] },
  { clock: '5:30 pm', order: ['RET-05', 'SKU-CO-012', 45] },
];
const [ORDER_EVERY, TRUCK_NEEDS, DELIVERY_NEEDS] = [7, 7, 10];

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
  /** Only the sample data has one. */
  available: boolean;
  state: 'before' | 'running' | 'paused' | 'over';
  clock: string;
  /** Orders that came in since it began. */
  orders: string[];
  /** Starts, pauses or goes on. */
  press: () => void;
}

export function useDay(): Day {
  const app = useDistributor();
  const latest = useRef(app);
  latest.current = app;
  const available = app.dataMode !== 'live';
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [old, setOld] = useState<string[]>([]);
  const goes = running && available;

  useEffect(() => {
    if (!goes) return;
    const id = window.setTimeout(() => {
      if (latest.current.dataMode === 'live') return;
      if (step < DAY.length) latest.current.placeOrder(...DAY[step].order);
      else setRunning(false);
      setStep(step + 1);
    }, step ? ORDER_EVERY * 1000 : 700);
    return () => window.clearTimeout(id);
  }, [goes, step]);

  useAfter(available ? app.pos.filter((p) => p.status === 'transit').map((p) => p.id) : [], TRUCK_NEEDS, (id) => {
    const po = latest.current.pos.find((p) => p.id === id);
    latest.current.truckArrives(id);
    if (po) latest.current.showToast(`${po.manufacturer} is at the gate with ${po.orderedQty} ${latest.current.findProduct(po.sku)?.name ?? po.sku}.`);
  });
  useAfter(goes ? app.orders.filter((o) => o.status === 'dispatched').map((o) => o.id) : [], DELIVERY_NEEDS, (id) => latest.current.markDelivered(id));

  return {
    available,
    state: goes ? 'running' : step > DAY.length ? 'over' : step ? 'paused' : 'before',
    clock: step ? DAY[Math.min(step, DAY.length) - 1].clock : '9:00 am',
    orders: step ? app.orders.filter((o) => !old.includes(o.id)).map((o) => o.id) : [],
    press: () => {
      if (!running && (step === 0 || step > DAY.length)) {
        setOld(app.orders.map((o) => o.id));
        setStep(0);
      }
      setRunning(!running);
    },
  };
}
