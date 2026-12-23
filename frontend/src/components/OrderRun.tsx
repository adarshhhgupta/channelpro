import React, { useEffect, useRef, useState } from 'react';
import { type GoodsAt, OrderScene, type TruckStop, type VanStop } from './OrderScene';
import { reducedMotion } from './ScrollEffects';
import { Stamp, type StampTone } from './Stamp';

interface Money {
  stock: number;
  owes: number;
  cash: number;
  bank: number;
}
interface Paper {
  who: string;
  number: string;
  items: [name: string, qty: number, rupees: number][];
}
interface Step {
  action: string;
  stamp: string;
  tone: StampTone;
  /** What this changes, exactly as it would in the app. */
  then: Partial<Money>;
  says: string;
  truck: TruckStop;
  van: VanStop;
  goods: GoodsAt;
  money?: boolean;
  /** When the step is about another paper than the shop's order. */
  paper?: Paper;
  /** Things change when the vehicle gets there. Until then this is shown, or the step before if there is nothing to say. */
  onArrival?: { stamp: string; tone: StampTone; says: string } | true;
}
export interface OrderStory extends Paper {
  stockLabel: string;
  start: Money;
  hello: string;
  steps: Step[];
}

/** Figures follow the app's own rules: no approval without stock, the bill is raised on approval, and cash stays on the collector's name until it is banked. */
export const STORIES: Record<'usual' | 'overLimit', OrderStory> = {
  usual: {
    who: 'Sri Krishna Stores',
    number: 'ORD-2214',
    stockLabel: 'Soap in stock',
    items: [['Cinthol Soap', 60, 8400], ['Dabur Honey', 12, 2940]],
    start: { stock: 20, owes: 0, cash: 0, bank: 0 },
    hello: 'Sri Krishna Stores wants 60 soaps, but your godown has only 20.',
    steps: [
      {
        action: 'Order 200 from Godrej', stamp: 'Received', tone: 'good', then: { stock: 220 }, says: '200 soaps are counted in. Now there is enough for the shop.', truck: 'inward', van: 'godown', goods: 'godown',
        paper: { who: 'Godrej', number: 'PO-0118', items: [['Cinthol Soap', 200, 22400]] },
        onArrival: { stamp: 'Dispatched', tone: 'info', says: 'Godrej accepted it in its own login, and the truck has left.' },
      },
      { action: 'Approve the shop’s order', stamp: 'Approved', tone: 'good', then: { stock: 160, owes: 11340 }, says: 'Stock is down by 60 soaps, and the bill for ₹11,340 is raised.', truck: 'inward', van: 'godown', goods: 'godown' },
      { action: 'Send with Ravi', stamp: 'On the van', tone: 'info', then: {}, says: 'Ravi gets the address, the map and a call button on his phone.', truck: 'inward', van: 'shop', goods: 'van' },
      { action: 'Mark delivered', stamp: 'Delivered', tone: 'good', then: {}, says: 'Sri Krishna Stores sees it in its own login too.', truck: 'inward', van: 'shop', goods: 'shop' },
      { action: 'Collect ₹11,340', stamp: 'Paid', tone: 'good', then: { owes: 0, cash: 11340 }, says: 'The shop owes nothing. The cash is on Ravi’s name until he hands it over.', truck: 'inward', van: 'shop', goods: 'shop', money: true },
      { action: 'Deposit in the bank', stamp: 'In the bank', tone: 'good', then: { cash: 0, bank: 11340 }, says: 'Every rupee is accounted for, from the manufacturer to your bank.', truck: 'inward', van: 'bank', goods: 'shop', money: true, onArrival: true },
    ],
  },
  overLimit: {
    who: 'New Milan Traders',
    number: 'ORD-2216',
    stockLabel: 'HIT spray in stock',
    items: [['Good Knight HIT', 60, 13800], ['Cipla ORS', 200, 7000]],
    start: { stock: 300, owes: 15000, cash: 0, bank: 0 },
    hello: 'New Milan Traders already owes ₹15,000, and its credit limit is ₹30,000.',
    steps: [
      { action: 'Approve order', stamp: 'Held', tone: 'bad', then: {}, says: 'This would take the shop ₹5,800 over its limit, so nothing leaves the godown.', truck: 'factory', van: 'godown', goods: 'none' },
      { action: 'Approve anyway', stamp: 'Approved', tone: 'warn', then: { stock: 240, owes: 35800 }, says: 'Your decision, and the history keeps your name and the time next to it.', truck: 'factory', van: 'godown', goods: 'godown' },
    ],
  },
};

export const moneyAfter = (story: OrderStory, done: number): Money => Object.assign({}, story.start, ...story.steps.slice(0, done).map((s) => s.then));

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Counts to a new amount, so it is clear which figure an action moved. */
const Figure: React.FC<{ label: string; value: number; money?: boolean; changed: boolean }> = ({ label, value, money = true, changed }) => {
  const [shown, setShown] = useState(value);
  const now = useRef(value);
  useEffect(() => {
    const from = now.current;
    if (from === value) return;
    const put = (n: number) => {
      now.current = n;
      setShown(n);
    };
    if (reducedMotion()) return put(value);
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(t) {
      const k = Math.min(1, Math.max(0, t - start) / 520);
      put(Math.round(from + (value - from) * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <div className={`order-figure ${changed ? 'is-changed' : ''}`}>
      <div className="text-[11.5px] text-[var(--ink-soft)] leading-tight">{label}</div>
      <div className="display font-semibold text-[19px] sm:text-[21px] tabular-nums leading-tight mt-1">{money ? inr(shown) : shown.toLocaleString('en-IN')}</div>
    </div>
  );
};

/** One order, taken by the visitor from the manufacturer to the bank. */
export const OrderRun: React.FC<{ onTryDemo: () => void }> = ({ onTryDemo }) => {
  const [which, setWhich] = useState<keyof typeof STORIES>('usual');
  const [done, setDone] = useState(0);
  /** How long the van is on the road for this step; 0 when it stands still. */
  const [travel, setTravel] = useState(0);
  const [moving, setMoving] = useState(false);
  const story = STORIES[which];
  const place = (steps: number) => {
    const s = steps > 0 ? story.steps[steps - 1] : null;
    return { truck: s?.truck ?? ('factory' as TruckStop), van: s?.van ?? ('godown' as VanStop) };
  };
  const now = done > 0 ? story.steps[done - 1] : null;
  const settled = moving && now?.onArrival ? done - 1 : done;
  const last = settled > 0 ? story.steps[settled - 1] : null;
  const next = story.steps[done];
  const money = moneyAfter(story, settled);
  const onTheWay = settled < done && typeof now?.onArrival === 'object' ? now.onArrival : null;
  const shown = onTheWay ?? last;
  const paper = (onTheWay ? now?.paper : last?.paper) ?? story;

  useEffect(() => {
    if (!moving) return;
    const t = window.setTimeout(() => setMoving(false), travel);
    return () => window.clearTimeout(t);
  }, [moving, travel]);

  const step = () => {
    if (moving) return;
    const from = place(done);
    const to = place(done + 1);
    const ms = (from.truck === to.truck && from.van === to.van) || reducedMotion() ? 0 : 1700;
    setTravel(ms);
    setMoving(ms > 0);
    setDone(done + 1);
  };
  const begin = (w: keyof typeof STORIES) => {
    setTravel(0);
    setMoving(false);
    setWhich(w);
    setDone(0);
  };

  return (
    <section aria-label="Run one order yourself" className="order-run bg-[var(--panel)] border border-[var(--line-strong)] rounded-lg shadow-xl w-full p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="display font-semibold text-[16px] m-0">Run one order yourself</h2>
        <div className="flex gap-1" role="img" aria-label={`Step ${settled} of ${story.steps.length}`}>
          {story.steps.map((s, i) => (
            <span key={s.action} className={`h-1.5 w-4 sm:w-5 rounded-full ${i < settled ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`} />
          ))}
        </div>
      </div>

      <div className="mt-3">
        <OrderScene
          {...place(done)}
          travel={travel}
          moving={!moving ? null : place(done).truck !== place(done - 1).truck ? 'truck' : 'van'}
          goods={onTheWay ? 'truck' : now ? now.goods : which === 'usual' ? 'factory' : 'none'}
          money={Boolean(now?.money)}
          shutterOpen={!onTheWay && now?.goods === 'godown'}
        />
        <div className="relative h-4 mt-1 text-[clamp(10px,2.9vw,11.5px)] text-[var(--ink-soft)]">
          {([['Manufacturer', 11.1], ['Your godown', 37.3], ['Retail shop', 64.7], ['Bank', 89.1]] as const).map(([place, at]) => (
            <span key={place} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${at}%` }}>{place}</span>
          ))}
        </div>
      </div>

      {/* A new key per step replays the thump */}
      <div key={`${which}${settled}${shown?.stamp}`} className={`relative mt-4 border border-[var(--line)] rounded-md bg-[var(--paper)] px-3.5 py-2.5 min-h-[126px] flex flex-col text-[13px] ${shown ? 'order-thud' : ''}`}>
        <div className="flex justify-between gap-3 font-semibold">
          <span>{paper.who}</span>
          <span className="mono font-normal text-[12px] text-[var(--ink-soft)]">{paper.number}</span>
        </div>
        {paper.items.map(([name, qty, amount]) => (
          <div key={name} className="flex justify-between gap-3 py-1 border-b border-[var(--line)]">
            <span>{name} × {qty}</span>
            <span className="tabular-nums">{inr(amount)}</span>
          </div>
        ))}
        <div className="flex justify-between gap-3 pt-1.5 mt-auto font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{inr(paper.items.reduce((t, i) => t + i[2], 0))}</span>
        </div>
        {shown && (
          <span className="absolute inset-0 pr-[8%] sm:pr-0 grid justify-items-center items-end sm:items-center pointer-events-none">
            <Stamp tone={shown.tone} landing size="clamp(17px, 4.6vw, 24px)">{shown.stamp}</Stamp>
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 mt-4">
        <Figure key={`${which}s`} label={story.stockLabel} value={money.stock} money={false} changed={last?.then.stock !== undefined} />
        <Figure key={`${which}o`} label="Shop owes you" value={money.owes} changed={last?.then.owes !== undefined} />
        <Figure key={`${which}c`} label="Cash with Ravi" value={money.cash} changed={last?.then.cash !== undefined} />
        <Figure key={`${which}b`} label="In your bank" value={money.bank} changed={last?.then.bank !== undefined} />
      </div>

      <p className="text-[13.5px] leading-snug mt-3.5 mb-3.5 min-h-[38px]" aria-live="polite">{shown?.says ?? story.hello}</p>

      <div className="flex flex-col sm:flex-row gap-2">
        {next || moving ? (
          <button type="button" className="ws-btn ws-btn-primary ws-btn-lg" aria-disabled={moving} onClick={step}>
            {moving ? 'On the way…' : next.action}
          </button>
        ) : (
          <button type="button" className="ws-btn ws-btn-accent ws-btn-lg" onClick={onTryDemo}>
            Try the real app
          </button>
        )}
        {done === 0 || (!next && !moving) || which === 'overLimit' ? (
          <button type="button" className="ws-btn ws-btn-lg" onClick={() => begin(which === 'usual' ? 'overLimit' : 'usual')}>
            {which === 'usual' ? 'Try a shop over its limit' : 'Back to the first order'}
          </button>
        ) : (
          <button type="button" className="ws-btn ws-btn-lg ws-btn-ghost" onClick={() => begin(which)}>
            Start over
          </button>
        )}
      </div>
    </section>
  );
};
