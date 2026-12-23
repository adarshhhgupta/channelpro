import type { Order, Product, PurchaseOrder, Retailer, Staff } from '../../context/DistributorContext';
import { CARTON, type V } from '../road/models';
import { CRATE, RACK } from './models';

/**
 * Turns the app's data into what stands in the yard, and where. Left to right, as goods move: trucks on the
 * road and at the gate, racks in the godown, the desk where orders wait, the loading bay, and the shop.
 * The same data gives the same yard; only who came first has to be remembered (see `Memory`).
 */

export type Station = 'all' | 'gate' | 'racks' | 'desk' | 'bay';

export interface YardData {
  products: Product[];
  pos: PurchaseOrder[];
  orders: Order[];
  staff: Staff[];
  retailers: Retailer[];
  /** The waiting orders in the order of the pile, the top one first. Without it, the oldest is on top. */
  pile?: string[];
}

export interface Piece {
  key: string;
  /** What is written on it: the shop's code on a crate, the driver's name on a van. */
  label?: string;
  kind: 'carton' | 'crate' | 'slip' | 'truck' | 'van';
  /** Where it belongs. For something on a vehicle: its place on the vehicle. */
  at: V;
  /** The vehicle it travels on. */
  rides?: string;
  /** Vehicles: how many cartons are on the bed. */
  load?: number;
}

/** Vehicles drive on this line; their models are 1.3 deep around it. */
export const LANE = 2.4;
export const ROAD = { from: 2.75, to: 4.7 };
export const PAGE = { x0: -26, x1: 33, z0: -9.4, z1: 7.4, thick: 0.45 };
export const DESK_AT: V = [-1.6, 0, -1.7];
export const PLATFORM_AT: V = [8.3, 0, -6.6];
export const SHOP_AT = 26.6;
export const BOOM_AT = -9.1;

export const waiting = (o: Order) => o.status === 'held' || o.status === 'blocked';

/* ---------- Racks ---------- */

export interface RackInfo {
  product: Product;
  x: number;
  /** How many of its 12 places are filled. */
  shown: number;
  /** The reorder level, as a height on the rack. */
  mark: number;
  low: boolean;
}
export const PLACES = RACK.levels * RACK.across;
const MOST_RACKS = 5;

/** A rack holds three times the reorder level. With more products than racks, those closest to running out are shown. */
export function racks(products: Product[]): RackInfo[] {
  const urgent = [...products].sort((a, b) => a.onHand / (a.reorder || 1) - b.onHand / (b.reorder || 1)).slice(0, MOST_RACKS);
  const chosen = products.filter((p) => urgent.includes(p));
  const gap = Math.min(3.3, 13.6 / chosen.length);
  return chosen.map((product, i) => {
    const holds = Math.max(product.reorder * 3, product.onHand, 1);
    return {
      product,
      x: (i - (chosen.length - 1) / 2) * gap - RACK.width / 2,
      shown: Math.min(PLACES, Math.ceil((product.onHand / holds) * PLACES)),
      mark: (product.reorder / holds) * RACK.levels * RACK.step,
      low: product.onHand <= product.reorder,
    };
  });
}
export const RACK_Z = -6.9;
export const onShelf = (x: number, n: number): V => [x + 0.13 + (n % RACK.across) * (CARTON + 0.07), Math.floor(n / RACK.across) * RACK.step + 0.09, RACK_Z + 0.26];

/* ---------- Vehicles ---------- */

const gate = (n: number): V => [-11.8 - n * 5.4, 0, 0.3];
const ON_THE_WAY: V = [-21.4, 0, LANE];
const parked = (n: number): V => [15.3, 0, -6.3 + n * 2.9];
const atTheShop = (n: number): V => [23.6 - n * 5.4, 0, 0.8];

/** Who can drive: the delivery people, and anybody who already has an order on the road. */
export const drivers = ({ staff, orders }: YardData) =>
  staff.filter((s) => s.role === 'Delivery' || orders.some((o) => o.status === 'dispatched' && o.assignedStaff === s.id)).slice(0, 3);
export const isOut = (data: YardData, staffId: string) => data.orders.some((o) => o.status === 'dispatched' && o.assignedStaff === staffId);

/* ---------- Everything ---------- */

/** What the data does not say: who came first. Trucks keep their place in the queue, vans their place at the shop. */
export interface Memory {
  gate: string[];
  shop: Map<string, number>;
}
export const nothingYet = (): Memory => ({ gate: [], shop: new Map() });

export function pieces(data: YardData, memory = nothingYet()): Piece[] {
  const list: Piece[] = [];
  for (const rack of racks(data.products)) {
    for (let n = 0; n < rack.shown; n++) list.push({ key: `carton:${rack.product.sku}:${n}`, kind: 'carton', at: onShelf(rack.x, n) });
  }

  const oldest = [...data.pos].reverse();
  const arrived = oldest.filter((p) => p.status === 'arrived').map((p) => p.id);
  memory.gate = [...memory.gate.filter((id) => arrived.includes(id)), ...arrived.filter((id) => !memory.gate.includes(id))];
  memory.gate.slice(0, 2).forEach((id, n) => list.push({ key: `truck:${id}`, kind: 'truck', at: gate(n), load: 3 }));
  const coming = oldest.find((p) => p.status === 'transit');
  if (coming) list.push({ key: `truck:${coming.id}`, kind: 'truck', at: ON_THE_WAY, load: 3 });

  const vans = drivers(data);
  const spots = memory.shop;
  for (const id of [...spots.keys()]) if (!isOut(data, id)) spots.delete(id);
  for (const s of vans) if (isOut(data, s.id) && !spots.has(s.id)) spots.set(s.id, [0, 1, 2].find((n) => ![...spots.values()].includes(n)) ?? 0);
  vans.forEach((s, n) => list.push({ key: `van:${s.id}`, kind: 'van', at: spots.has(s.id) ? atTheShop(spots.get(s.id)!) : parked(n), label: s.name.split(' ')[0] }));

  const shop = (o: Order) => data.retailers.find((r) => r.id === o.retailerId)?.code;
  // Oldest first, so the bay fills in order. A new slip goes under the pile: the one that is being read stays on top.
  const orders = [...data.orders].reverse();
  const pile = orders.filter(waiting).sort((a, b) => (data.pile?.indexOf(a.id) ?? 0) - (data.pile?.indexOf(b.id) ?? 0));
  pile.slice(0, 6).reverse().forEach((o, n) =>
    list.push({ key: `order:${o.id}`, kind: 'slip', at: onDesk(n), label: shop(o) }));
  orders.filter((o) => o.status === 'cleared').slice(0, 6).forEach((o, n) =>
    list.push({ key: `order:${o.id}`, kind: 'crate', at: [PLATFORM_AT[0] + 0.7 + (n % 2) * (CRATE + 0.7), 0.35, PLATFORM_AT[2] + 3.6 - Math.floor(n / 2) * (CRATE + 0.45)], label: shop(o) }));
  const loaded: Record<string, number> = {};
  orders.filter((o) => o.status === 'dispatched').forEach((o) => {
    const van = `van:${o.assignedStaff}`;
    const n = (loaded[van] = (loaded[van] ?? -1) + 1);
    if (n < 3 && list.some((x) => x.key === van)) list.push({ key: `order:${o.id}`, kind: 'crate', rides: van, at: [-2.1 + (n % 2) * (CRATE + 0.06), 1.2 + Math.floor(n / 2) * 0.85, 0.8], label: shop(o) });
  });
  orders.filter((o) => o.status === 'delivered').slice(-3).forEach((o, n) =>
    list.push({ key: `order:${o.id}`, kind: 'crate', at: [SHOP_AT + 0.5 + n * (CRATE + 0.25), 0, 0.5], label: shop(o) }));
  return list;
}

/** The slips lie on the desk like a hand of cards. */
export const onDesk = (n: number): V => [DESK_AT[0] + 0.18 + n * 0.24, 0.92 + n * 0.035, DESK_AT[2] + 0.1 + (n % 2) * 0.12];
