import { describe, expect, it } from 'vitest';
import type { V } from '../components/road/models';
import { BANK, BANK_DOOR, BOOM_AT, DESK_AT, drivers, holders, isDue, isOut, LANE, moreBoxes, nothingYet, PAGE, pieces, PLATFORM_AT, plotOf, RACK_Z, racks, SHOP_AT, standing, type Station, type YardData, ZONES, zoneAt } from '../components/yard/board';
import { cameraFor, focalOf, pointAt } from '../components/yard/camera';
import { drawYard } from '../components/yard/draw';
import { CRATE, RACK } from '../components/yard/models';
import { openYard, type Yard } from '../components/yard/motion';
import { beside, FINGER, MOUSE, outline, under } from '../components/yard/pick';
import { readPalette } from '../components/road/palette';
import { openCompany } from './company';

/** 24 December 2026, half past eight in the morning. */
const MORNING = '2026-12-24T03:00:00.000Z';

/** One of everything: a truck at the gate and one on the road, slips on the desk, a crate at the bay and one on Ravi's van. */
function company() {
  const c = openCompany(MORNING);
  const { act } = c;
  const wh = act('saveWarehouse', { name: 'Main', capacity: 100_000 }).id;
  const maker = (name: string, phone: string, leadDays: number) => act('saveManufacturer', { name, phone, leadDays }).id as string;
  const [godrej, dabur] = [maker('Godrej Consumer', '9876500090', 0), maker('Dabur India', '9876500091', 3)];
  const thing = (sku: string, name: string, stock: number, reorderLevel: number, manufacturerId = godrej) => {
    const { id } = act('saveProduct', { sku, name, sellingPrice: 10000, costPrice: 8000, manufacturerId, reorderLevel });
    if (stock) act('stockIn', { productId: id, warehouseId: wh, qty: stock });
    return id as string;
  };
  const tea = thing('TEA', 'Tea Powder 250g', 116, 100);
  const oil = thing('OIL', 'Cooking Oil 1L', 320, 150, dabur);
  const shop = act('saveRetailer', { shopName: 'Sri Krishna Stores', phone: '9876500011' }).id;
  const van = (name: string, phone: string) => act('addStaff', { name, category: 'delivery', phone }).account.id as string;
  const [irfan, ravi] = [van('Irfan Sheikh', '9876500001'), van('Ravi Kumar', '9876500002')];
  const order = (productId = tea, qty = 10) => act('createOrder', { retailerId: shop, items: [{ productId, qty }] }).id as string;
  const buy = (manufacturerId: string, productId: string, qty: number) => act('createPurchaseOrder', { manufacturerId, items: [{ productId, qty }] }).id as string;
  const [o1, o2, o3, o4] = [order(), order(), order(), order(oil)];
  for (const id of [o1, o2]) act('approveOrder', { id });
  act('assignDelivery', { id: o1, staffId: ravi });
  const [p1, p2] = [buy(godrej, tea, 200), buy(dabur, oil, 120)]; // due today, and in three days
  return { ...c, act, view: (): YardData => c.owner(), wh, godrej, tea, oil, shop, irfan, ravi, o1, o2, o3, o4, p1, p2, thing, order, buy };
}
/** How many random days are played in the stress test. */
const SEEDS = Number(process.env.YARD_SEEDS || 6);
const settle = (yard: Yard) => {
  let steps = 0;
  while (yard.step(0.02) && steps < 5000) steps++;
  expect(steps).toBeLessThan(5000);
};
const at = (yard: Yard, key: string) => yard.things.get(key)!.at;
/** Everything stands where the data says, and nothing else is there. */
const expectSettled = (yard: Yard, data: YardData, memory = nothingYet()) => {
  const wanted = pieces(data, memory);
  expect([...yard.things.keys()].sort()).toEqual(wanted.map((p) => p.key).sort());
  for (const p of wanted) {
    const t = yard.things.get(p.key)!;
    expect([t.kind, t.up, t.flying, t.rides], p.key).toEqual([p.kind, 1, false, p.rides]);
    if (!p.rides) p.at.forEach((v, i) => expect(t.at[i], p.key).toBeCloseTo(v, 1)); // that is less than a pixel
  }
};

describe('The yard', () => {
  it('gives every shelf, slip, crate and vehicle its place', () => {
    const c = company();
    const list = pieces(c.view());
    const place = (key: string) => list.find((p) => p.key === key)!;
    expect(racks(c.view()).map((r) => [r.shown, r.low])).toEqual([[4, true], [9, false]]); // 96 of 300, 320 of 450
    expect(list.filter((p) => p.kind === 'carton')).toHaveLength(13);
    expect(place(`order:${c.o3}`).at[1]).toBeGreaterThan(place(`order:${c.o4}`).at[1]); // the oldest slip is on top
    expect(place(`order:${c.o2}`)).toMatchObject({ kind: 'crate', label: 'SK' });
    expect(place(`order:${c.o1}`).rides).toBe(`van:${c.ravi}`);
    expect(place(`van:${c.ravi}`).at[0]).toBeGreaterThan(place(`van:${c.irfan}`).at[0]); // one is at the shop, one at the platform
    expect(place(`truck:${c.p1}`)).toMatchObject({ label: 'Godrej' });
    expect(place(`truck:${c.p2}`).at[2]).toBe(LANE); // still on the road
    for (const p of list) {
      if (p.rides) continue;
      expect(p.at[0], p.key).toBeGreaterThan(PAGE.x0);
      expect(p.at[0], p.key).toBeLessThan(PAGE.x1);
    }
  });

  it('knows which trucks are coming, with and without a manufacturer that tells us', () => {
    const c = company();
    const due = () => c.view().purchaseOrders.filter((po) => isDue(po, c.view())).map((po) => po.id);
    expect(due()).toEqual([c.p1]); // nobody can tell us that it was sent, so the expected day counts
    const login = c.act('grantLogin', { role: 'manufacturer', refId: c.godrej }).account.id;
    expect(due()).toEqual([]); // now the manufacturer says when it is sent
    c.act('updatePurchaseOrder', { id: c.p1, status: 'accepted' }, login);
    expect(due()).toEqual([]);
    c.act('updatePurchaseOrder', { id: c.p1, status: 'dispatched' }, login);
    expect(due()).toEqual([c.p1]);
  });

  it('keeps every product that matters now in the picture, however many products there are', () => {
    const c = company();
    for (let i = 0; i < 9; i++) c.thing(`X${i}`, `Thing ${i}`, 500, 10);
    const shown = (more = {}) => racks({ ...c.view(), ...more }).map((r) => r.product.id);
    const [last, wanted, coming] = [c.thing('LAST', 'Last Thing', 3, 10), c.thing('BIG', 'Big Thing', 500, 10), c.thing('NEW', 'New Thing', 0, 0)];
    c.order(wanted, 501); // more than there is
    const po = c.buy(c.godrej, coming, 60);
    expect(shown()).toHaveLength(6);
    expect(shown()).toEqual(expect.arrayContaining([c.tea, last, wanted, coming]));
    c.act('updatePurchaseOrder', { id: po, status: 'received' });
    expect(shown()).toContain(coming); // its boxes were just put there
    const asked = c.view().products.find((p) => p.name === 'Thing 8')!.id;
    expect(shown()).not.toContain(asked);
    expect(shown({ asked })).toContain(asked);
    expect(moreBoxes(c.view().products.find((p) => p.id === coming)!, 60)).toBe(0);
  });

  it('puts a checked-in load on its rack and sends the truck off', () => {
    const c = company();
    const yard = openYard(c.view());
    settle(yard);
    c.act('updatePurchaseOrder', { id: c.p1, status: 'received' });
    yard.update(c.view());
    for (let i = 0; i < 40; i++) yard.step(0.02);
    expect([...yard.things.values()].filter((t) => t.kind === 'carton' && t.flying).length).toBeGreaterThan(3);
    expect(yard.boom).toBeGreaterThan(0.5);
    settle(yard);
    expect([...yard.things.keys()].filter((k) => k.startsWith(`carton:${c.tea}`))).toHaveLength(12);
    expect(yard.things.has(`truck:${c.p1}`)).toBe(false);
    expect(yard.boom).toBe(0);
  });

  it('stamps an approved slip, which becomes a crate at the platform and takes its boxes from the rack', () => {
    const c = company();
    const big = c.order(c.oil, 200);
    const yard = openYard(c.view());
    settle(yard);
    const slip = yard.things.get(`order:${big}`)!;
    expect(slip).toMatchObject({ kind: 'slip', stamped: false });
    c.act('approveOrder', { id: big });
    yard.update(c.view());
    let [pressed, taken] = [0, 0];
    for (let i = 0; i < 200; i++) {
      yard.step(0.02);
      if (yard.stamp.over > 0.95 && yard.stamp.lift < 0.05) pressed++;
      taken = Math.max(taken, [...yard.things.values()].filter((t) => t.leaving && t.key.startsWith(`carton:${c.oil}`) && t.flying).length);
    }
    expect(pressed).toBeGreaterThan(1);
    expect(taken).toBeGreaterThan(1);
    settle(yard);
    expect(slip).toMatchObject({ kind: 'crate', stamped: true, up: 1 });
    expect(slip.at[0]).toBeGreaterThan(PLATFORM_AT[0]);
  });

  it('sends a loaded van to the shop, and brings it back when its order is delivered', () => {
    const c = company();
    const yard = openYard(c.view());
    settle(yard);
    const [van, home] = [`van:${c.irfan}`, at(yard, `van:${c.irfan}`)];
    c.act('assignDelivery', { id: c.o2, staffId: c.irfan });
    yard.update(c.view());
    yard.step(0.3);
    expect(at(yard, van)).toEqual(home); // it waits until the crate is on it
    settle(yard);
    expect(yard.things.get(`order:${c.o2}`)!.rides).toBe(van);
    expect(at(yard, van)).toEqual([SHOP_AT - 8.4, 0, 0.8]); // on the road, behind Ravi, who was first
    expect(at(yard, van)).not.toEqual(at(yard, `van:${c.ravi}`));
    c.act('markDelivered', { id: c.o2 }, c.irfan);
    yard.update(c.view());
    settle(yard);
    expect(at(yard, `order:${c.o2}`)[0]).toBeGreaterThan(SHOP_AT);
    expect(at(yard, van)).toEqual(home);
    expect(yard.things.get(van)!.turn).toBeCloseTo(0);
  });

  it('puts a cash box before the bank for everybody who has money of the shops, until it is deposited', () => {
    const c = company();
    const yard = openYard(c.view());
    settle(yard);
    const pay = (amount: number, mode: string, who: string) => c.act('recordPayment', { retailerId: c.shop, amount, mode }, who).id as string;
    const cash = [pay(50_000, 'cash', c.ravi), pay(20_000, 'cheque', c.ravi)];
    expect(holders(c.view()).map((h) => [h.name, h.amount, h.payments.length])).toEqual([['Ravi Kumar', 70_000, 2]]);
    yard.update(c.view());
    for (let i = 0; i < 12; i++) yard.step(0.02);
    const box = yard.things.get(`cash:${c.ravi}`)!;
    expect(box).toMatchObject({ kind: 'cash', label: 'RK', flying: true });
    expect(box.at[0]).toBeLessThan(BANK.x - 1); // it comes from the shop
    settle(yard);
    expect(box.at[0]).toBeGreaterThan(BANK.x);

    // Part of it goes to the bank: the box stays. All of it: the box goes in at the door.
    c.act('depositPayments', { paymentIds: [cash[0]], reference: 'SBI 1' });
    yard.update(c.view());
    expect(box.leaving).toBeFalsy();
    c.act('depositPayments', { paymentIds: [cash[1]], reference: 'SBI 2' });
    yard.update(c.view());
    let nearest = Infinity;
    for (let i = 0; i < 80; i++) {
      yard.step(0.02);
      if (yard.things.has(box.key)) nearest = Math.min(nearest, Math.hypot(box.at[0] - BANK_DOOR[0], box.at[2] - BANK_DOOR[2]));
    }
    expect(nearest).toBeLessThan(0.3);
    settle(yard);
    expect(yard.things.has(box.key)).toBe(false);

    // Money by phone never lies anywhere: it flies into the bank and is gone
    pay(30_000, 'upi', c.ravi);
    yard.update(c.view());
    expect([...yard.things.keys()].filter((k) => k.startsWith('paid:'))).toHaveLength(1);
    settle(yard);
    expect([...yard.things.keys()].filter((k) => /^(paid|cash):/.test(k))).toEqual([]);
  });

  it('lets go of a dragged crate where it belongs', () => {
    const c = company();
    const [yard, crate] = [openYard(c.view()), `order:${c.o2}`];
    settle(yard);
    const home = at(yard, crate);
    yard.hold(crate, [14, 2, 0]);
    yard.step(0.02);
    expect(at(yard, crate)).toEqual([14, 2, 0]);
    yard.hold(crate, null);
    settle(yard);
    expect(at(yard, crate)).toEqual(home);
    // dropped on a van
    yard.hold(crate, [14, 2, -4]);
    c.act('assignDelivery', { id: c.o2, staffId: c.irfan });
    yard.update(c.view());
    yard.hold(crate, null);
    settle(yard);
    expect(yard.things.get(crate)!.rides).toBe(`van:${c.irfan}`);
  });

  it('always ends up showing what the data says, whatever happens and however fast, and nothing jumps', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      let state = seed * 7919;
      const random = () => ((state = (state * 48271) % 2147483647) / 2147483647);
      const pick = <T,>(list: T[]): T | undefined => list[Math.floor(random() * list.length)];
      const c = company();
      const [memory, happened] = [nothingYet(), new Set<string>()];
      pieces(c.view(), memory);
      const yard = openYard(c.view());
      /** One thing that somebody does. What the rules refuse does not happen. */
      const something = () => {
        const { orders, purchaseOrders, accounts, products } = c.view();
        const [o, po, staff, p] = [pick(orders.filter((x) => x.status !== 'cancelled' && x.status !== 'delivered')), pick(purchaseOrders), pick(accounts.filter((a) => a.role === 'staff')), pick(products)];
        const what = Math.floor(random() * 29);
        const some = (list: string[]) => list[Math.floor(random() * list.length)];
        const [name, input]: [Parameters<typeof c.act>[0], object] =
          what < 5 ? ['createOrder', { retailerId: c.shop, items: [{ productId: p!.id, qty: 1 + Math.floor(random() * 60) }, ...(random() < 0.3 ? [{ productId: c.oil, qty: 5 }] : [])] }]
          : what < 8 ? ['createPurchaseOrder', { manufacturerId: p!.manufacturerId, items: [{ productId: p!.id, qty: 80 }] }]
          : what < 11 ? ['updatePurchaseOrder', { id: po?.id, status: some(['received', 'received', 'received', 'cancelled']) }]
          : what < 14 ? ['approveOrder', { id: o?.id, override: true }]
          : what < 17 ? ['assignDelivery', { id: o?.id, staffId: staff?.id }]
          : what < 20 ? ['markDelivered', { id: o?.id }]
          : what === 20 ? ['cancelOrder', { id: o?.id }]
          : what === 21 ? ['adjustStock', { productId: p!.id, warehouseId: c.wh, delta: random() < 0.5 ? 60 : -40, reason: 'Counted again' }]
          : what === 22 ? ['updateStaff', { id: staff?.id, active: random() < 0.6 }]
          : what < 26 ? ['recordPayment', { retailerId: c.shop, amount: 100 + Math.floor(random() * 90_000), mode: some(['cash', 'cheque', 'upi']) }]
          : what < 28 ? ['depositPayments', { paymentIds: c.view().payments.filter((x) => x.status === 'with_staff' && random() < 0.7).map((x) => x.id), reference: 'SBI 1' }]
          : random() < 0.5
            ? ['addStaff', { name: `Driver ${accounts.length}`, category: 'delivery', phone: `98765${10000 + accounts.length}` }]
            : ['saveProduct', { sku: `N${products.length}`, name: `Thing ${products.length}`, sellingPrice: 100, costPrice: 80, manufacturerId: c.godrej, reorderLevel: 20 }];
        try {
          // Whoever delivers may be paid as well: then the money is with that person
          c.act(name, input, name === 'recordPayment' && staff?.active && random() < 0.5 ? staff.id : 'o');
          happened.add(name);
        } catch (e) {
          if (!(e as { code?: string }).code) throw e;
        }
      };
      for (let n = 0; n < 160; n++) {
        // News from the server can hold several changes at once: an order that was a slip may already be at the shop.
        for (let i = 1 + Math.floor(random() ** 3 * 5); i > 0; i--) something();
        yard.update(c.view());
        pieces(c.view(), memory);
        let worst = { far: 0, key: '' };
        for (let i = Math.floor(random() * random() * 90); i > 0; i--) {
          const before = new Map([...yard.things.values()].map((t) => [t, t.at]));
          yard.step(0.016);
          for (const [key, t] of yard.things) {
            const was = before.get(t);
            const far = was ? Math.hypot(t.at[0] - was[0], t.at[1] - was[1], t.at[2] - was[2]) : 0;
            if (!(far <= worst.far)) worst = { far, key };
          }
        }
        expect(worst.far, `${worst.key} jumped (seed ${seed}, change ${n})`).toBeLessThan(1.7);
      }
      settle(yard);
      expectSettled(yard, c.view(), memory);
      expect(happened.size, [...happened].join()).toBeGreaterThan(9);
    }
  });

  it('shows the end at once when animations are turned off', () => {
    const c = company();
    const yard = openYard(c.view(), true);
    const memory = nothingYet();
    pieces(c.view(), memory);
    c.act('assignDelivery', { id: c.o2, staffId: c.irfan });
    c.act('approveOrder', { id: c.o3 });
    c.act('updatePurchaseOrder', { id: c.p1, status: 'received' });
    yard.update(c.view());
    expectSettled(yard, c.view(), memory);
    expect([yard.risen(0, 'desk'), yard.stamp.over]).toEqual([1, 0]);
  });

  it('grows with a new business: every part has a plot first, and rises when it is added', () => {
    const c = openCompany(MORNING);
    const yard = openYard(c.owner());
    settle(yard);
    expect(standing(c.owner())).toEqual(['desk']);
    expect([...yard.things.keys()]).toEqual([]);
    const adds = (what: () => unknown, part: string) => {
      if (part !== 'rack:') expect(yard.risen(0, part), part).toBe(0);
      what();
      if (part === 'rack:') part += soap;
      yard.update(c.owner());
      yard.step(0.3);
      expect(yard.risen(0, part), part).toBeGreaterThan(0);
      expect(yard.risen(0, part), part).toBeLessThan(1);
      settle(yard);
      expect(yard.risen(0, part), part).toBe(1);
    };
    let [wh, soap] = ['', ''];
    adds(() => (wh = c.act('saveWarehouse', { name: 'Main', capacity: 100 }).id), 'godown');
    adds(() => c.act('saveManufacturer', { name: 'Godrej' }), 'gate');
    adds(() => (soap = c.act('saveProduct', { sku: 'S', name: 'Soap', sellingPrice: 100, costPrice: 80 }).id), 'rack:');
    expect(plotOf('stock', racks(c.owner()))).toHaveLength(1); // the empty rack is the plot for the stock
    c.act('stockIn', { productId: soap, warehouseId: wh, qty: 20 });
    adds(() => c.act('saveRetailer', { shopName: 'Krishna Stores', phone: '9876500011' }), 'shop');
    expect([...yard.things.keys()].filter((k) => k.startsWith(`carton:${soap}`))).toHaveLength(12);
    c.act('addStaff', { name: 'Ravi', category: 'delivery', phone: '9876500012' });
    yard.update(c.owner());
    settle(yard);
    expectSettled(yard, c.owner());
    expect(drivers(c.owner()).map((a) => a.name)).toEqual(['Ravi']);
    expect(isOut(c.owner(), drivers(c.owner())[0].id)).toBe(false);
  });
});

/** Where a point of the yard is in a picture of this size. */
const project = ([x, y, z]: V, c: ReturnType<typeof cameraFor>, w: number, h: number): [x: number, y: number] => {
  const [sy, cy, sp, cp] = [Math.sin(c.yaw), Math.cos(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch)];
  const [dx, dy, dz] = [x - c.x, y - c.y, z - c.z];
  const d = c.dist + dx * sy * cp - dy * sp - dz * cy * cp;
  const f = focalOf(w, h);
  return [w / 2 + (f * (dx * cy + dz * sy)) / d, h / 2 - (f * (dx * sy * sp + dy * cp - dz * cy * sp)) / d];
};
/** Pictures on a large screen, a laptop, tablets both ways, and phones upright and on their side. */
const SIZES: [w: number, h: number][] = [[1892, 1194], [1252, 844], [888, 624], [712, 514], [642, 674], [572, 437], [510, 360], [476, 594], [390, 288], [360, 200], [350, 494], [296, 290]];

describe('The camera', () => {
  const c = company();
  const shelves = racks(c.view());
  const must: [Station, string | null, V[]][] = [
    ['all', null, [[-11.8, 1, 1.5], [0, 5.7, -7.6], [SHOP_AT + 2, 1, -1], [15, 1, -5]]],
    ['gate', null, [[-14.1, 0, 2], [-9.5, 2.3, 1.5]]],
    ['racks', null, shelves.flatMap((r): V[] => [[r.x, 0, -6], [r.x + 2.3, 3.6, -6]])],
    ['racks', `rack:${c.oil}`, [[shelves[1].x, 0, -6], [shelves[1].x + 2.3, 3.6, -6]]],
    ['desk', null, [DESK_AT, [DESK_AT[0] + 3.2, 1.5, DESK_AT[2] + 1.5]]],
    ['bay', null, [[PLATFORM_AT[0], 0.3, PLATFORM_AT[2]], [17.6, 2.3, -5]]],
    ['shops', null, [[SHOP_AT, 0, -1], [SHOP_AT + 4, 3.5, -3], [22, 1, 1]]],
  ];

  it.each(SIZES)('has what matters in the picture at %i x %i', (w, h) => {
    for (const [station, chosen, points] of must) {
      const cam = cameraFor(station, chosen, shelves, w, h);
      for (const p of points) {
        const [x, y] = project(p, cam, w, h);
        expect(x, `${station} ${chosen} ${p}`).toBeGreaterThanOrEqual(0);
        expect(x, `${station} ${chosen} ${p}`).toBeLessThanOrEqual(w);
        expect(y, `${station} ${chosen} ${p}`).toBeGreaterThanOrEqual(0);
        expect(y, `${station} ${chosen} ${p}`).toBeLessThanOrEqual(h);
      }
    }
    // and comes close enough: the desk fills a good part of the picture, whatever its shape
    const [a, b] = [DESK_AT, [DESK_AT[0] + 3.2, 0, DESK_AT[2]] as V].map((p) => project(p, cameraFor('desk', null, shelves, w, h), w, h));
    expect(b[0] - a[0]).toBeGreaterThan(Math.min(w, h * 1.5) * 0.35);
  });

  it('knows which point is under the pointer', () => {
    const cam = cameraFor('bay', null, shelves, 760, 445);
    for (const p of [[9, 1.5, -3], [15, 1.5, -5], [24, 1.5, 1]] as V[]) {
      const [x, y] = project(p, cam, 760, 445);
      pointAt(x, y, 1.5, cam, 760, 445).forEach((v, i) => expect(v).toBeCloseTo(p[i], 4));
    }
  });
});

describe('Pressing something in the picture', () => {
  const nothing = new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 40 }) : () => undefined), set: () => true }) as CanvasRenderingContext2D;
  const c = company();
  for (let i = 0; i < 4; i++) c.thing(`X${i}`, `Thing ${i}`, 500, 10);
  const [data, shelves] = [c.view(), racks(c.view())];
  const yard = openYard(data);
  settle(yard);
  const placesAt = (station: Station, w: number, h: number) => {
    const cam = cameraFor(station, null, shelves, w, h);
    const places = drawYard(nothing, { width: w, height: h, ratio: 1, cx: w / 2, cy: h / 2, focal: focalOf(w, h) }, cam, readPalette(), yard, { racks: shelves, hot: null, chosen: null, picked: [], ghost: null, open: [], missing: [] });
    return { cam, places };
  };

  it.each(SIZES)('takes exactly what is under the pointer at %i x %i, also where things stand behind one another', (w, h) => {
    const [sx, sy] = [[0.08, 0.3, 0.5, 0.7, 0.92], [0.06, 0.3, 0.6, 0.94]];
    const [front, crate] = [RACK_Z + RACK.depth, yard.things.get(`order:${c.o2}`)!.at];
    let checked = 0;
    for (const station of ['all', 'gate', 'racks', 'desk', 'bay'] as Station[]) {
      const { cam, places } = placesAt(station, w, h);
      const expectAt = (p: V, want: string) => {
        const [x, y] = project(p, cam, w, h);
        if (x < 0 || y < 0 || x > w || y > h) return;
        expect(under(places, x, y, MOUSE, () => true), `${station}: ${want} at ${p}`).toBe(want);
        checked++;
      };
      // Six racks next to each other. The desk may stand in front of them.
      const [desk, stamp] = ['desk', 'stamp'].map((key) => outline(places.get(key)!.corners));
      for (const r of shelves) {
        for (const u of sx) for (const v of sy) {
          const p: V = [r.x + RACK.width * u, 3.6 * v, front];
          const at = project(p, cam, w, h);
          if ([desk, stamp].every((shape) => beside(shape, at) > 9)) expectAt(p, `rack:${r.product.id}`);
        }
      }
      expectAt([DESK_AT[0] + 0.6, 0.92, DESK_AT[2] + 1.2], 'desk');
      expectAt([DESK_AT[0] + 2.65, 1.3, DESK_AT[2] + 0.85], 'stamp');
      expectAt([crate[0] + CRATE / 2, crate[1] + 0.4, crate[2] + CRATE], `order:${c.o2}`);
      // Whatever is not a thing of its own is a part of its place
      expectAt([0, 5, -7.4], 'zone:racks');
      if (w > 400 || station === 'bay') expectAt([PLATFORM_AT[0] + 3.6, 0.35, PLATFORM_AT[2] + 0.5], 'zone:bay'); // on a small picture this is still the crate
    }
    expect(checked).toBeGreaterThan(90);
  });

  it('is generous to a finger beside a small thing, and exact with a mouse', () => {
    const [w, h] = [390, 288];
    const { places } = placesAt('all', w, h);
    const crate = places.get(`order:${c.o2}`)!;
    const [x, y] = [crate.x + crate.width + 9, crate.y + crate.height / 2];
    expect(under(places, x, y, FINGER, () => true)).toBe(`order:${c.o2}`);
    expect(under(places, crate.x + crate.width + 14, y, MOUSE, () => true)).not.toBe(`order:${c.o2}`);
    // what may not be pressed now lets the press through to what is behind it
    expect(under(places, crate.x + crate.width / 2, y, MOUSE, (key) => !key.startsWith('order:'))).toBe('zone:bay');
  });

  it('gives every piece of ground to the place that stands on it', () => {
    expect(ZONES.map((z) => zoneAt([z.word, 0, 5]))).toEqual(['gate', 'racks', 'bay', 'shops', 'bank']);
    expect([zoneAt([BOOM_AT, 0, 3]), zoneAt([0, 0, 9]), zoneAt([40, 0, 3])]).toEqual(['gate', null, null]);
    for (let i = 1; i < ZONES.length; i++) expect(ZONES[i].x0).toBe(ZONES[i - 1].x1);
  });
});
