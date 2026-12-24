import type { OwnerView } from '../../workspace/api';
import { istDate } from '../../workspace/engine';
import { initials } from '../../workspace/ui';
import { CARTON, type V } from '../road/models';
import { CASHBOX, CRATE, GODOWN, RACK } from './models';

/**
 * Turns the owner's data into what stands in the yard, and where. Left to right, as goods move: trucks on the
 * road and at the gate, racks in the godown, the desk where orders wait, the loading bay, the shops, and the
 * bank, where the money arrives.
 * The same data gives the same yard; only who came first has to be remembered (see `Memory`).
 */

/** Where the camera is: the whole yard, or one of its places. */
export type Station = 'all' | 'gate' | 'racks' | 'desk' | 'bay' | 'shops' | 'bank';

/** The part of the owner's view that stands in the yard. */
export interface YardData extends Pick<OwnerView, 'today' | 'warehouses' | 'manufacturers' | 'products' | 'purchaseOrders' | 'orders' | 'accounts' | 'retailers' | 'payments'> {
  /** The waiting orders in the order of the pile, the top one first. Without it, the oldest is on top. */
  pile?: string[];
  /** The product that was asked for. It always gets a rack. */
  asked?: string;
}
export type Product = YardData['products'][number];
export type Order = YardData['orders'][number];
export type PurchaseOrder = YardData['purchaseOrders'][number];
export type Shop = YardData['retailers'][number];
export type Person = YardData['accounts'][number];
export type Payment = YardData['payments'][number];

export interface Piece {
  key: string;
  /** What is written on it: the shop's initials on a crate, the driver's name on a van. */
  label?: string;
  kind: 'carton' | 'crate' | 'slip' | 'truck' | 'van' | 'cash';
  /** Where it belongs. For something on a vehicle: its place on the vehicle. */
  at: V;
  /** The vehicle it travels on. */
  rides?: string;
  /** Vans: their own place at the loading bay. */
  base?: V;
  /** Vehicles: how many cartons are on the bed. */
  load?: number;
}

/** Vehicles drive on this line; their models are 1.3 deep around it. */
export const LANE = 2.4;
export const ROAD = { from: 2.75, to: 4.7 };
export const PAGE = { x0: -26, x1: 36.6, z0: -9.4, z1: 7.4, thick: 0.45 };
export const DESK_AT: V = [-1.6, 0, -1.7];
export const PLATFORM_AT: V = [8.3, 0, -6.6];
export const SHOP_AT = 23.4;
/** The bank of the homepage, a little smaller. */
export const BANK = { x: 29.8, size: 0.8, width: 5.3, depth: 4.5, tall: 4.3 };
/** In front of its door, up the steps. */
export const BANK_DOOR: V = [BANK.x + 2, 0.6, -1.5];
export const BOOM_AT = -9.1;
export const RACK_Z = -6.9;

/** The ground belongs to the places that stand on it, from left to right. `word` is where its name is written. */
export const ZONES: { at: Station; name: string; word: number; x0: number; x1: number }[] = [
  { at: 'gate', name: 'Gate', word: -12.4, x0: PAGE.x0, x1: GODOWN.x0 - 0.4 },
  { at: 'racks', name: 'Godown', word: 0, x0: GODOWN.x0 - 0.4, x1: GODOWN.x1 + 0.45 },
  { at: 'bay', name: 'Loading bay', word: 13.4, x0: GODOWN.x1 + 0.45, x1: SHOP_AT - 1.1 },
  { at: 'shops', name: 'Shops', word: 25.4, x0: SHOP_AT - 1.1, x1: BANK.x - 1.4 },
  { at: 'bank', name: 'Bank', word: 32.4, x0: BANK.x - 1.4, x1: PAGE.x1 },
];
export const zoneAt = ([x, , z]: V): Station | null => (z < PAGE.z0 || z > PAGE.z1 ? null : ZONES.find((zone) => x >= zone.x0 && x < zone.x1)?.at ?? null);

/* ---------- What a new owner still has to build ---------- */

export type Step = 'warehouse' | 'manufacturer' | 'product' | 'stock' | 'retailer' | 'staff';
const foot = (x: number): [V, V] => [[x - 0.1, 0, RACK_Z - 0.1], [x + RACK.width + 0.1, 0, RACK_Z + RACK.depth + 0.35]];
/** Where something that is not there yet will stand: the corners of its plot on the page. Stock has the racks for a plot. */
export const plotOf = (step: Step, shelves: RackInfo[]): [V, V][] =>
  ({
    warehouse: [[[GODOWN.x0, 0, GODOWN.z0], [GODOWN.x1, 0, GODOWN.z1]]] as [V, V][],
    manufacturer: [[[-14.15, 0, 0.9], [-9.4, 0, 2.4]]] as [V, V][],
    product: [-4.45, -1.15, 2.15].map(foot),
    stock: shelves.map((r) => foot(r.x)),
    retailer: [[[SHOP_AT, 0, -4.4], [SHOP_AT + 4.4, 0, -1]]] as [V, V][],
    staff: [[[12.95, 0, -5.7], [17.7, 0, -4.2]]] as [V, V][],
  })[step];
/** The parts of the yard that rise when the first of their kind is added. */
export const standing = (data: YardData): string[] => [
  'desk',
  ...(data.warehouses.length ? ['godown'] : []),
  ...(data.manufacturers.length ? ['gate'] : []),
  ...(data.retailers.length ? ['shop', 'bank'] : []),
  ...racks(data).map((r) => `rack:${r.product.id}`),
];

/* ---------- Racks ---------- */

export interface RackInfo {
  product: Product;
  x: number;
  /** How many of its 12 places are filled, and how many more will be when everything on order has come. */
  shown: number;
  coming: number;
  /** The reorder level, as a height on the rack. */
  mark: number;
  low: boolean;
}
export const PLACES = RACK.levels * RACK.across;
const MOST_RACKS = 6;
/** A rack holds three times the reorder level. */
export const holds = (p: Product, stock = p.stock) => Math.max(p.reorderLevel * 3, stock, 1);
export const isLow = (p: Product) => p.active && p.reorderLevel > 0 && p.stock <= p.reorderLevel;
const filled = (p: Product, stock: number, of: number) => Math.min(PLACES, Math.ceil((stock / of) * PLACES));
/** How many more boxes a rack would show after `qty` arrive. */
export const moreBoxes = (p: Product, qty: number) => filled(p, p.stock + qty, holds(p)) - filled(p, p.stock, holds(p));

/** With more products than racks: what was asked for, what runs low, what a waiting order needs, what a truck brings today, and then the oldest. */
export function racks(data: YardData): RackInfo[] {
  const sold = data.products.filter((p) => p.active);
  let chosen = sold;
  if (sold.length > MOST_RACKS) {
    const needed = new Map<string, number>();
    for (const o of byStatus(data.orders, 'placed')) for (const i of o.items) needed.set(i.productId, Math.max(i.qty, needed.get(i.productId) ?? 0));
    const today = new Set(data.purchaseOrders.filter((po) => isDue(po, data) || (po.status === 'received' && istDate(po.updatedAt) === data.today)).flatMap((po) => po.items.map((i) => i.productId)));
    const rank = (p: Product) => (p.id === data.asked ? -1 : isLow(p) ? p.stock / p.reorderLevel : (needed.get(p.id) ?? 0) > p.stock ? 2 : today.has(p.id) ? 3 : 4);
    const first = [...sold].sort((a, b) => rank(a) - rank(b)).slice(0, MOST_RACKS);
    chosen = sold.filter((p) => first.includes(p));
  }
  const gap = Math.min(3.3, 14.16 / chosen.length);
  const ordered = new Map<string, number>();
  for (const po of data.purchaseOrders) if (isOpen(po)) for (const i of po.items) ordered.set(i.productId, (ordered.get(i.productId) ?? 0) + i.qty);
  return chosen.map((product, i) => ({
    product,
    x: (i - (chosen.length - 1) / 2) * gap - RACK.width / 2,
    shown: filled(product, product.stock, holds(product)),
    coming: moreBoxes(product, ordered.get(product.id) ?? 0),
    mark: (product.reorderLevel / holds(product)) * RACK.levels * RACK.step,
    low: isLow(product),
  }));
}
export const onShelf = (x: number, n: number): V => [x + 0.13 + (n % RACK.across) * (CARTON + 0.07), Math.floor(n / RACK.across) * RACK.step + 0.09, RACK_Z + 0.26];

/* ---------- Trucks ---------- */

export const isOpen = (po: PurchaseOrder) => po.status === 'sent' || po.status === 'accepted' || po.status === 'dispatched';
/** On its way to us. A manufacturer without a login cannot tell us that it sent the goods, so its orders always count. */
const isComing = (po: PurchaseOrder, { accounts }: YardData) =>
  po.status === 'dispatched' || (isOpen(po) && !accounts.some((a) => a.active && a.role === 'manufacturer' && a.refId === po.manufacturerId));
/** From the day it is expected, the truck stands at the gate. */
export const isDue = (po: PurchaseOrder, data: YardData) => isComing(po, data) && po.expectedDate !== null && po.expectedDate <= data.today;

/* ---------- Vans ---------- */

const MOST_VANS = 3;
export const isOut = ({ orders }: YardData, staffId: string) => orders.some((o) => o.status === 'out_for_delivery' && o.deliveryStaffId === staffId);
/** Everybody who can deliver, the longest-serving first. */
export const agents = (data: YardData): Person[] =>
  data.accounts.filter((a) => a.staffCategory === 'delivery' && (a.active || isOut(data, a.id))).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1));
/** Those whose van is in the picture. With more agents than places, the ones on the road are never left out. */
export function drivers(data: YardData): Person[] {
  const all = agents(data);
  const first = [...all.filter((a) => isOut(data, a.id)), ...all.filter((a) => !isOut(data, a.id))].slice(0, MOST_VANS);
  return all.filter((a) => first.includes(a));
}

/** Two trucks can stand at the gate. */
const gate = (n: number): V => [-11.8 - n * 5.4, 0, 0.3];
export const TRUCK_BAYS = [0, 1].map(gate);
const ON_THE_WAY: V = [-21.4, 0, LANE];
const parked = (n: number): V => [15.3, 0, -6.3 + n * 2.9];
const atTheShop = (n: number): V => [SHOP_AT - 3 - n * 5.4, 0, 0.8];

/* ---------- Money ---------- */

/** Cash and cheques that have not reached the bank yet, and who has them. Whoever has had some the longest comes first. */
export interface Holder {
  id: string;
  name: string;
  amount: number;
  payments: Payment[];
}
export function holders({ payments }: Pick<YardData, 'payments'>): Holder[] {
  const list = new Map<string, Holder>();
  for (const p of [...payments].sort((a, b) => a.at.localeCompare(b.at) || (a.id < b.id ? -1 : 1))) {
    if (p.status !== 'with_staff') continue;
    const h = list.get(p.collectedBy) ?? { id: p.collectedBy, name: p.collectedByName, amount: 0, payments: [] };
    list.set(p.collectedBy, { ...h, amount: h.amount + p.amount, payments: [...h.payments, p] });
  }
  return [...list.values()];
}
const MOST_BOXES = 4;

/* ---------- Everything ---------- */

/** What the data does not say: who came first. Trucks keep their place in the queue, vans their place at the shop. */
export interface Memory {
  gate: string[];
  shop: Map<string, number>;
}
export const nothingYet = (): Memory => ({ gate: [], shop: new Map() });

const by = <T,>(what: (x: T) => string | null) => (a: T, b: T) => (what(a) ?? '').localeCompare(what(b) ?? '');
export const byStatus = (orders: Order[], status: Order['status']) => orders.filter((o) => o.status === status);
/** Approved orders, in the order in which they reached the loading bay. */
export const atTheBay = (orders: Order[]) => byStatus(orders, 'approved').sort(by((o) => o.approvedAt));
/** What was delivered today, the last one last. */
export const deliveredToday = ({ orders, today }: YardData) =>
  byStatus(orders, 'delivered').filter((o) => o.deliveredAt && istDate(o.deliveredAt) === today).sort(by((o) => o.deliveredAt));

export function pieces(data: YardData, memory = nothingYet()): Piece[] {
  const list: Piece[] = [];
  for (const rack of racks(data)) {
    for (let n = 0; n < rack.shown; n++) list.push({ key: `carton:${rack.product.id}:${n}`, kind: 'carton', at: onShelf(rack.x, n) });
  }

  const truck = (po: PurchaseOrder, at: V) => list.push({ key: `truck:${po.id}`, kind: 'truck', at, load: 3, label: data.manufacturers.find((m) => m.id === po.manufacturerId)?.name.split(' ')[0] });
  const coming = data.purchaseOrders.filter((p) => isComing(p, data)).sort(by((p) => p.expectedDate));
  const due = coming.filter((p) => isDue(p, data)).map((p) => p.id);
  memory.gate = [...memory.gate.filter((id) => due.includes(id)), ...due.filter((id) => !memory.gate.includes(id))];
  memory.gate.slice(0, 2).forEach((id, n) => truck(coming.find((p) => p.id === id)!, gate(n)));
  const next = coming.find((p) => !due.includes(p.id));
  if (next) truck(next, ON_THE_WAY);

  const vans = drivers(data);
  const spots = memory.shop;
  for (const id of [...spots.keys()]) if (!isOut(data, id)) spots.delete(id);
  for (const s of vans) if (isOut(data, s.id) && !spots.has(s.id)) spots.set(s.id, [0, 1, 2].find((n) => ![...spots.values()].includes(n)) ?? 0);
  vans.forEach((s, n) => list.push({ key: `van:${s.id}`, kind: 'van', at: spots.has(s.id) ? atTheShop(spots.get(s.id)!) : parked(n), base: parked(n), label: s.name.split(' ')[0] }));

  const shop = (o: Order) => initials(data.retailers.find((r) => r.id === o.retailerId)?.shopName ?? '');
  // A new slip goes under the pile: the one that is being read stays on top.
  const place = (o: Order) => data.pile?.indexOf(o.id) ?? 0;
  const pile = byStatus([...data.orders].reverse(), 'placed').sort((a, b) => place(a) - place(b));
  pile.slice(0, 6).reverse().forEach((o, n) => list.push({ key: `order:${o.id}`, kind: 'slip', at: onDesk(n), label: shop(o) }));
  atTheBay(data.orders).slice(0, 6).forEach((o, n) =>
    list.push({ key: `order:${o.id}`, kind: 'crate', at: [PLATFORM_AT[0] + 0.7 + (n % 2) * (CRATE + 0.7), 0.35, PLATFORM_AT[2] + 3.6 - Math.floor(n / 2) * (CRATE + 0.45)], label: shop(o) }));
  const loaded: Record<string, number> = {};
  byStatus(data.orders, 'out_for_delivery').sort(by((o) => o.approvedAt)).forEach((o) => {
    const van = `van:${o.deliveryStaffId}`;
    const n = (loaded[van] = (loaded[van] ?? -1) + 1);
    if (n < 3 && list.some((x) => x.key === van)) list.push({ key: `order:${o.id}`, kind: 'crate', rides: van, at: [-2.1 + (n % 2) * (CRATE + 0.06), 1.2 + Math.floor(n / 2) * 0.85, 0.8], label: shop(o) });
  });
  deliveredToday(data).slice(-3).forEach((o, n) => list.push({ key: `order:${o.id}`, kind: 'crate', at: [SHOP_AT + 0.5 + n * (CRATE + 0.25), 0, 0.5], label: shop(o) }));
  // A cash box in front of the bank for everybody who still has money of the shops
  holders(data).slice(0, MOST_BOXES).forEach((h, n) => list.push({ key: `cash:${h.id}`, kind: 'cash', at: [BANK.x + 0.1 + n * (CASHBOX.width + 0.35), 0, 0.75], label: initials(h.name) }));
  return list;
}

/** The slips lie on the desk like a hand of cards. */
export const onDesk = (n: number): V => [DESK_AT[0] + 0.18 + n * 0.24, 0.92 + n * 0.035, DESK_AT[2] + 0.1 + (n % 2) * 0.12];
