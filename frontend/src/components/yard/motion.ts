import { placing } from '../road/draw';
import type { V } from '../road/models';
import { between, clamp, mix } from '../road/story';
import { BANK_DOOR, isOut, LANE, nothingYet, onDesk, PAGE, type Piece, pieces, SHOP_AT, standing, type YardData } from './board';
import { SLIP } from './models';

/**
 * Moves the yard from what the data said before to what it says now. A truck that was checked in throws its
 * boxes onto the rack and drives off, an approved slip is stamped and becomes a crate, a loaded van leaves,
 * and the money of the shops goes into the bank.
 * Whatever happens, and in whatever order, everything ends up where `pieces` puts it.
 */

/** A place in the yard, or on a vehicle that may be moving. */
interface Spot {
  at: V;
  rides?: string;
}
interface Hop {
  start: number;
  time: number;
  from: Spot;
  to: Spot;
  arc: number;
  /** How tall it is at the beginning and at the end: a flat slip grows into a crate, a carton disappears into one. */
  tall?: [number, number];
}
interface Pose {
  x: number;
  z: number;
  /** Which way it looks, in radians: 0 is to the right. */
  turn: number;
}
interface Drive {
  start: number;
  time: number;
  path: (Pose & { gone: number })[];
  /** Backwards along the path: a van reverses to its place at the platform. */
  back: boolean;
  /** Rises from the page at the beginning, or lies down again at the end. */
  rises?: boolean;
  folds?: boolean;
}
export interface Thing {
  key: string;
  label?: string;
  kind: Piece['kind'];
  at: V;
  /** 1 stands, 0 is flat on the page. */
  up: number;
  /** In the air: it is painted over everything that stands. */
  flying: boolean;
  /** The vehicle it is on right now, and its place there. */
  rides?: string;
  seat: V;
  /** An order slip after the rubber stamp came down on it. */
  stamped: boolean;
  /** Vehicles only. */
  turn: number;
  rolled: number;
  load: number;
  home: Spot;
  hops: Hop[];
  drives: Drive[];
  leaving: boolean;
}

const HOP = 0.62;
const STAMP = 0.75;
/** The part of the stamping after which the slip may go. */
const PRESSED = 0.62;
/** Units per second. */
const SPEED = 11.5;
/** Where the shops pay. */
const AT_THE_COUNTER: V = [SHOP_AT + 1.4, 1, -0.7];
const isVehicle = (kind: Piece['kind']) => kind === 'truck' || kind === 'van';
const same = (a: Spot, b: Spot) => a.rides === b.rides && a.at.every((v, i) => Math.abs(v - b.at[i]) < 0.001);
const last = <T,>(list: T[]): T | undefined => list[list.length - 1];

/* ---------- Driving ---------- */

/** A curve that leaves in the direction the vehicle looks and arrives looking to the right. */
function curve(from: Pose, to: Pose): Pose[] {
  const pull = Math.hypot(to.x - from.x, to.z - from.z) * 0.42;
  const xs = [from.x, from.x + Math.cos(from.turn) * pull, to.x - Math.cos(to.turn) * pull, to.x];
  const zs = [from.z, from.z + Math.sin(from.turn) * pull, to.z - Math.sin(to.turn) * pull, to.z];
  const at = (p: number[], k: number) => (1 - k) ** 3 * p[0] + 3 * (1 - k) ** 2 * k * p[1] + 3 * (1 - k) * k * k * p[2] + k ** 3 * p[3];
  const slope = (p: number[], k: number) => (1 - k) ** 2 * (p[1] - p[0]) + 2 * (1 - k) * k * (p[2] - p[1]) + k * k * (p[3] - p[2]);
  return Array.from({ length: 25 }, (_, i) => {
    const k = i / 24;
    return { x: at(xs, k), z: at(zs, k), turn: Math.atan2(slope(zs, k), slope(xs, k)) };
  });
}
/** Adds to every point how far it is from the start. */
function measured(points: Pose[]) {
  let gone = 0;
  return points.map((p, i) => {
    if (i) gone += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    return { ...p, gone };
  });
}
function along(path: Drive['path'], gone: number): Pose {
  const next = path.findIndex((p) => p.gone >= gone);
  // Rounding can put the end of the way a hair behind its last point.
  const i = next < 0 ? path.length - 1 : Math.max(1, next);
  const [a, b] = [path[i - 1], path[i]];
  const k = clamp((gone - a.gone) / (b.gone - a.gone || 1));
  return { x: mix(a.x, b.x, k), z: mix(a.z, b.z, k), turn: mix(a.turn, b.turn, k) };
}

/* ---------- The yard ---------- */

export interface Yard {
  things: Map<string, Thing>;
  /** The rubber stamp: the middle of the slip it is for, how far it has gone there from its rest, and how high it is lifted. */
  stamp: { on: V; over: number; lift: number };
  /** The barrier at the gate: 0 closed, 1 open. */
  boom: number;
  /** How far something at `x` has risen from the page: when the yard opens, and again when `part` of it is new. 0 when it is not there. */
  risen(x: number, part?: string): number;
  update(data: YardData): void;
  /** Moves on by `dt` seconds. Says whether anything is still moving. */
  step(dt: number): boolean;
  /** Holds something at a place while it is dragged. `null` lets go. */
  hold(key: string, at: V | null): void;
}

/** `known` is a yard that somebody has just seen: it does not rise again. */
export function openYard(data: YardData, still = false, known = false): Yard {
  let now = still || known ? 60 : 0;
  let [stampedAt, boomGoal] = [-10, 0];
  let stamping: { t: Thing; at: V } | null = null;
  const memory = nothingYet();
  /** The payments that were there before, to notice new ones. */
  let paid = new Set(data.payments.map((p) => p.id));
  const held = new Map<string, V>();
  /** Every part of the yard that is there, and since when. */
  const parts = new Map<string, number>(standing(data).map((part) => [part, -10]));

  const pose = (t: Thing): Pose => ({ x: t.at[0], z: t.at[2], turn: t.turn });
  const where = ({ at, rides }: Spot): V => {
    const vehicle = rides ? yard.things.get(rides) : undefined;
    return vehicle ? placing(vehicle.at, 1, vehicle.turn)(at) : at;
  };
  /** When a thing has done everything it still has to do. */
  const free = (t?: Thing) => Math.max(now, ...(t ? [...t.hops, ...t.drives].map((m) => m.start + m.time) : []));

  const enter = (p: Piece, at: V = p.at): Thing => {
    const t: Thing = { key: p.key, label: p.label, kind: p.kind, at, up: 1, flying: false, rides: p.rides, seat: p.at, stamped: false, turn: 0, rolled: 0, load: p.load ?? 0, home: { at: p.at, rides: p.rides }, hops: [], drives: [], leaving: false };
    yard.things.set(p.key, t);
    return t;
  };
  /** Sends a thing to a place, not before `start` and after whatever it is still doing. */
  const hop = (t: Thing, to: Spot, start = now, more: Partial<Hop> = {}) => {
    const before = last(t.hops)?.to;
    t.hops.push({ start: Math.max(start, free(t)), time: HOP, from: before ?? (t.rides ? t.home : { at: t.at }), to, arc: 1.6, ...more });
    t.home = to;
    if (still) t.hops = [];
  };
  const drive = (t: Thing, to: Pose[], start: number, more: Partial<Drive> = {}) => {
    const from = last(t.drives) ? poseAfter(last(t.drives)!) : pose(t);
    const goal = to[0];
    const back = goal.x < from.x;
    const points = back ? curve(goal, from) : curve(from, goal);
    const path = measured([...points, ...to.slice(1)]);
    const length = last(path)!.gone;
    if (length > 0.01) t.drives.push({ start, time: 0.75 + length / SPEED, path, back, ...more });
    t.home = { at: [last(to)!.x, 0, last(to)!.z] };
    if (still) t.drives = [];
  };
  const poseAfter = (d: Drive): Pose => (d.back ? d.path[0] : last(d.path)!);
  /** Stamps the slip that lies at `at`, not before `start`. Returns when it is stamped. */
  const stamp = (t: Thing, at: V, start: number) => {
    if (still) return start;
    stampedAt = Math.max(start, stampedAt + STAMP * 0.8);
    stamping = { t, at: [at[0] + SLIP.width / 2, at[1] + 0.03, at[2] + SLIP.depth / 2] };
    return stampedAt + STAMP * PRESSED;
  };

  const yard: Yard = {
    things: new Map(),
    stamp: { on: onDesk(0), over: 0, lift: 0 },
    boom: 0,
    risen: (x, part) => {
      const [since, late] = [part ? parts.get(part) : -10, clamp((x - PAGE.x0) / 60) * 0.55];
      return since === undefined ? 0 : between(now, 0.05 + late, 0.5 + late) * between(now, since + 0.1, since + 0.75);
    },

    hold(key, at) {
      const t = yard.things.get(key);
      if (!t) return;
      if (at) {
        held.set(key, at);
        [t.at, t.flying] = [at, true];
      } else if (held.delete(key)) hop(t, t.home, now, { arc: 0.4, time: 0.4 });
    },

    update(next) {
      const { things } = yard;
      const wanted = pieces(next, memory);
      const keys = new Set(wanted.map((p) => p.key));
      const there = standing(next);
      for (const part of parts.keys()) if (!there.includes(part)) parts.delete(part);
      for (const part of there) if (!parts.has(part)) parts.set(part, still ? -10 : now);
      const vehicle = (key?: string) => (key ? things.get(key) : undefined);
      // Something that was on its way out is needed again: a van stays, everything else comes in as if it were new.
      for (const p of wanted) {
        const t = things.get(p.key);
        if (t?.leaving && t.kind !== 'van') things.delete(p.key);
        else if (t?.leaving) {
          if (last(t.drives)!.start > now) t.drives.pop();
          else t.drives = [];
          const end = last(t.drives) ? poseAfter(last(t.drives)!) : pose(t);
          [t.leaving, t.home] = [false, { at: [end.x, 0, end.z] }];
        }
      }

      /* Trucks that were checked in: their boxes jump to the rack, then they leave along the road. */
      const checkedIn = new Map<string, Thing>();
      for (const t of things.values()) {
        if (t.kind !== 'truck' || t.leaving || keys.has(t.key)) continue;
        const po = next.purchaseOrders.find((p) => `truck:${p.id}` === t.key);
        if (po?.status === 'received') for (const i of po.items) checkedIn.set(i.productId, t);
        [t.leaving, t.load] = [true, 0];
        const lane = Math.max(-6, t.at[0] + 4);
        drive(t, [{ x: lane, z: LANE, turn: 0 }, { x: PAGE.x1 - 2.6, z: LANE, turn: 0 }], free(t) + 1.15, { folds: true });
      }

      /* Vehicles come first: other things travel on them. */
      for (const p of wanted) {
        if (!isVehicle(p.kind)) continue;
        const t = things.get(p.key);
        if (!t) {
          // A new truck comes along the road, a new van backs into its place at the platform.
          const fresh = enter(p, p.base ? [p.base[0] + 2.6, 0, p.base[2]] : [PAGE.x0 + 2.4, 0, LANE]);
          const [x, , z] = p.base ?? p.at;
          drive(fresh, [{ x, z, turn: 0 }], now, { rises: true });
          fresh.up = still ? 1 : 0;
        } else if (p.kind === 'truck' && !same(t.home, p)) drive(t, [{ x: p.at[0], z: p.at[2], turn: 0 }], free(t) + (checkedIn.size ? 1.7 : 0));
      }

      /* Boxes, slips and crates. */
      let [row, leaves] = [0, 0];
      const loading = new Map<string, number>(); // when each van has everything on it
      const unloading = new Map<string, number>(); // when each van is empty again
      const packing = new Map<string, { at: V; start: number }>(); // the new crate that takes a product's boxes, and when it is ready
      const packed = (key: string, t: Thing) => {
        if (t.home.rides || t.home.at[0] > SHOP_AT) return;
        const o = next.orders.find((x) => `order:${x.id}` === key);
        for (const i of o?.items ?? []) packing.set(i.productId, { at: t.home.at, start: free(t) - 0.2 });
      };
      for (const p of wanted) {
        if (isVehicle(p.kind)) continue;
        const t = things.get(p.key);
        const home: Spot = { at: p.at, rides: p.rides };
        if (!t) {
          const from = p.kind === 'carton' ? checkedIn.get(p.key.split(':')[1]) : undefined;
          const fresh = enter(p);
          if (from) {
            const bed: Spot = { at: [-2.05 + (row % 3) * 0.68, 1.2, 1], rides: from.key };
            fresh.at = where(bed);
            fresh.hops.push({ start: now + 0.12 + row++ * 0.07, time: HOP + 0.1, from: bed, to: home, arc: 3.4 });
          } else if (p.kind === 'cash') {
            // Somebody was paid at a shop, and has to take it to the bank
            fresh.at = AT_THE_COUNTER;
            hop(fresh, home, now + 0.1 + row++ * 0.12, { arc: 2.4, time: 0.8, tall: [0.2, 1] });
          } else if (p.kind === 'carton') {
            fresh.at = [p.at[0], p.at[1] + 5, p.at[2] + 1.2];
            hop(fresh, home, now + row++ * 0.06, { arc: 0 });
          } else if (p.rides || p.at[0] > SHOP_AT) {
            // Already on a van or at a shop when it is first heard of: it rises where it is.
            fresh.at = where(home);
            fresh.hops.push({ start: now, time: 0.35, from: home, to: home, arc: 0, tall: [0, 1] });
          } else {
            // Every new order lands on the desk first. One that may go is stamped at once.
            const desk: Spot = p.kind === 'slip' ? home : { at: onDesk(Math.min(6, wanted.filter((w) => w.kind === 'slip').length)) };
            fresh.at = [desk.at[0], 6, desk.at[2]];
            hop(fresh, desk, now, { arc: 0, time: 0.55 });
            if (p.kind === 'crate') {
              hop(fresh, home, stamp(fresh, desk.at, now + 0.6), { arc: 2.2, time: 0.8, tall: [0.03, 1] });
              packed(p.key, fresh);
            }
          }
          if (still) [fresh.at, fresh.hops, fresh.up] = [where(home), [], 1];
          continue;
        }
        if (t.kind === 'slip' && p.kind === 'crate') {
          // Approved.
          t.kind = 'crate';
          t.up = 0.03;
          hop(t, home, stamp(t, t.home.at, free(t)), { arc: 2.2, time: 0.8, tall: [0.03, 1] });
          packed(p.key, t);
          if (home.rides) loading.set(home.rides, Math.max(loading.get(home.rides) ?? 0, free(t) + 0.3));
        } else if (t.home.rides !== home.rides) {
          held.delete(p.key);
          const off = vehicle(t.home.rides);
          const on = vehicle(home.rides);
          const start = Math.max(free(t), off ? free(off) : 0, on ? free(on) : 0);
          hop(t, home, start, { arc: on ? 1.3 : 0.9 });
          if (on) loading.set(on.key, Math.max(loading.get(on.key) ?? 0, start + HOP + 0.3));
          if (off) unloading.set(off.key, Math.max(unloading.get(off.key) ?? 0, start + HOP * 0.8));
        } else if (!same(t.home, home)) hop(t, home, free(t) + 0.25, { arc: 0, time: 0.4 });
      }

      /* Boxes that were sold go into the crate of that order; everything else that is gone lies down. */
      for (const t of things.values()) {
        if (keys.has(t.key) || t.leaving || isVehicle(t.kind)) continue;
        t.leaving = true;
        const crate = t.kind === 'carton' ? packing.get(t.key.split(':')[1]) : undefined;
        if (crate) hop(t, { at: [crate.at[0] + 0.2, crate.at[1] + 0.5, crate.at[2] + 0.2] }, crate.start + leaves++ * 0.05, { arc: 2.6, time: HOP + 0.15, tall: [1, 0.4] });
        else if (t.kind === 'cash') hop(t, { at: BANK_DOOR }, now + leaves++ * 0.14, { arc: 1.7, time: 0.85, tall: [1, 0.25] });
        else hop(t, t.home, now, { arc: 0, time: 0.3, tall: [1, 0] });
      }

      /* What was paid by phone never lies anywhere: it flies from the shop straight into the bank. */
      const direct = next.payments.filter((p) => p.status === 'deposited' && !paid.has(p.id)).slice(0, 3);
      paid = new Set(next.payments.map((p) => p.id));
      if (!still) {
        direct.forEach((p, n) => {
          const t = enter({ key: `paid:${p.id}`, kind: 'cash', at: AT_THE_COUNTER, label: '₹' });
          t.leaving = true;
          hop(t, { at: BANK_DOOR }, now + 0.1 + n * 0.2, { arc: 3.2, time: 1, tall: [0.3, 0.3] });
        });
      }

      /* A van whose driver has left, or that has no place in the picture any more, lies down when it is empty. */
      for (const t of things.values()) {
        if (t.kind !== 'van' || t.leaving || keys.has(t.key)) continue;
        t.leaving = true;
        const riders = [...things.values()].flatMap((r) => r.hops.filter((h) => h.from.rides === t.key || h.to.rides === t.key));
        drive(t, [{ x: t.home.at[0] + 2.6, z: t.home.at[2], turn: 0 }], Math.max(free(t), ...riders.map((h) => h.start + h.time)), { folds: true });
      }

      /* Vans leave when they are loaded, and come back when they are empty. */
      for (const p of wanted) {
        const t = p.kind === 'van' ? things.get(p.key) : undefined;
        if (!t || same(t.home, p)) continue;
        const ready = isOut(next, p.key.slice(4)) ? loading.get(p.key) : unloading.get(p.key);
        drive(t, [{ x: p.at[0], z: p.at[2], turn: 0 }], Math.max(free(t), ready ?? now));
      }
      // Another crate for a van that has not left yet: it waits for it, and so do the trips after this one.
      for (const [key, ready] of loading) {
        let earliest = ready;
        for (const d of vehicle(key)?.drives ?? []) {
          if (d.start > now) d.start = Math.max(d.start, earliest);
          earliest = Math.max(earliest, d.start + d.time);
        }
      }

      if (still) {
        for (const [key, t] of things) {
          if (t.leaving) things.delete(key);
          else if (isVehicle(t.kind)) [t.at, t.turn, t.up] = [t.home.at, 0, 1];
        }
        for (const t of things.values()) if (!isVehicle(t.kind)) [t.at, t.rides, t.seat, t.up, t.flying] = [where(t.home), t.home.rides, t.home.at, 1, false];
      }
    },

    step(dt) {
      now += dt;
      let moving = now < 1.2 || now < stampedAt + STAMP || [...parts.values()].some((since) => now < since + 0.75);
      boomGoal = 0;
      for (const t of yard.things.values()) {
        if (!isVehicle(t.kind)) continue;
        while (t.drives.length && now >= t.drives[0].start + t.drives[0].time) {
          const done = t.drives.shift()!;
          const end = poseAfter(done);
          [t.at, t.turn, t.up] = [[end.x, 0, end.z], end.turn, done.folds ? 0 : 1];
        }
        const d = t.drives[0];
        if (d) moving = true;
        if (d && now >= d.start) {
          const length = last(d.path)!.gone;
          const k = between(now, d.start, d.start + d.time);
          const p = along(d.path, (d.back ? 1 - k : k) * length);
          t.rolled += Math.hypot(p.x - t.at[0], p.z - t.at[2]) * (d.back ? -1 : 1);
          [t.at, t.turn] = [[p.x, 0, p.z], p.turn];
          t.up = Math.min(d.rises ? clamp((k * length) / 2.4 + 0.02) : 1, d.folds ? clamp(((1 - k) * length) / 2.4) : 1);
        }
        if (t.leaving && t.at[0] < -6.5) boomGoal = 1;
        if (t.leaving && !d) yard.things.delete(t.key);
      }
      for (const t of yard.things.values()) {
        if (isVehicle(t.kind)) continue;
        while (t.hops.length && now >= t.hops[0].start + t.hops[0].time) t.up = t.hops.shift()!.tall?.[1] ?? 1;
        const h = t.hops[0];
        if (held.has(t.key)) {
          t.at = held.get(t.key)!;
        } else if (!h) {
          [t.at, t.rides, t.seat, t.flying] = [where(t.home), t.home.rides, t.home.at, false];
          if (t.leaving) yard.things.delete(t.key);
        } else {
          moving = true;
          const k = between(now, h.start, h.start + h.time);
          const [a, b] = [where(h.from), where(h.to)];
          t.flying = now >= h.start && (h.arc > 0 || a[1] - b[1] > 1);
          t.rides = now >= h.start ? undefined : h.from.rides;
          t.seat = h.from.at;
          t.at = [mix(a[0], b[0], k), mix(a[1], b[1], k) + Math.sin(Math.PI * k) * h.arc, mix(a[2], b[2], k)];
          if (h.tall) t.up = mix(h.tall[0], h.tall[1], k);
        }
      }
      yard.boom += (boomGoal - yard.boom) * (1 - Math.exp(-dt * 7));
      if (Math.abs(boomGoal - yard.boom) < 0.004) yard.boom = boomGoal;
      else moving = true;
      const s = clamp((now - stampedAt) / STAMP);
      if (s > 0.5 && stamping) stamping.t.stamped = true;
      yard.stamp = {
        on: stamping?.at ?? yard.stamp.on,
        over: between(s, 0.05, 0.36) - between(s, 0.64, 0.95),
        lift: between(s, 0, 0.3) - between(s, 0.38, 0.48) + between(s, 0.56, 0.68) - between(s, 0.8, 1),
      };
      return moving;
    },
  };

  for (const p of pieces(data, memory)) enter(p);
  for (const t of yard.things.values()) if (t.home.rides) t.at = where(t.home);
  return yard;
}
