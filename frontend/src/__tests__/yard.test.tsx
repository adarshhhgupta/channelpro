import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardView } from '../components/DashboardView';
import type { V } from '../components/road/models';
import { DESK_AT, isOut, nothingYet, PAGE, pieces, PLATFORM_AT, racks, SHOP_AT, type Station, type YardData } from '../components/yard/board';
import { cameraFor, focalOf, pointAt } from '../components/yard/camera';
import { openYard, type Yard } from '../components/yard/motion';
import { DAY } from '../components/yard/useDay';
import { DistributorProvider, type Order, useDistributor } from '../context/DistributorContext';

const product = (sku: string, name: string, onHand: number, reorder: number) => ({ sku, name, hsn: '', price: 100, onHand, reorder, manufacturer: 'Golden Harvest Foods' }) as YardData['products'][number];
const order = (id: string, status: Order['status'], assignedStaff: string | null = null, sku = 'TEA'): Order => ({ id, retailerId: 'R1', sku, qty: 10, amount: 1000, status, gate: ['done', '', ''], heldReason: null, assignedStaff });
const start = (): YardData => ({
  products: [product('TEA', 'Tea Powder 250g', 96, 100), product('OIL', 'Cooking Oil 1L', 310, 150)],
  pos: [
    { id: 'P2', manufacturer: 'G', sku: 'OIL', orderedQty: 120, status: 'transit' },
    { id: 'P1', manufacturer: 'G', sku: 'TEA', orderedQty: 200, status: 'arrived' },
  ],
  orders: [order('O4', 'blocked'), order('O3', 'held'), order('O2', 'cleared'), order('O1', 'dispatched', 'S2')],
  staff: [
    { id: 'S0', name: 'Manoj Kumar', role: 'Picker' },
    { id: 'S1', name: 'Irfan Sheikh', role: 'Delivery' },
    { id: 'S2', name: 'Ravi Kumar', role: 'Delivery' },
  ],
  retailers: [{ id: 'R1', code: 'SK', name: 'Sri Krishna Stores', mode: 'credit', creditLimit: 0, outstanding: 0, address: '', gstin: '' }],
});
/** How many random days are played in the stress test. */
const SEEDS = Number(process.env.YARD_SEEDS || 6);
const settle = (yard: Yard) => {
  let steps = 0;
  while (yard.step(0.02) && steps < 5000) steps++;
  expect(steps).toBeLessThan(5000);
};
const change = (data: YardData, id: string, to: Partial<Order>): YardData => ({ ...data, orders: data.orders.map((o) => (o.id === id ? { ...o, ...to } : o)) });
const at = (yard: Yard, key: string) => yard.things.get(key)!.at;

describe('The yard', () => {
  it('gives every shelf, slip, crate and vehicle its place', () => {
    const list = pieces(start());
    const place = (key: string) => list.find((p) => p.key === key)!;
    expect(racks(start().products).map((r) => [r.shown, r.low])).toEqual([[4, true], [9, false]]);
    expect(list.filter((p) => p.kind === 'carton')).toHaveLength(13);
    expect(place('order:O3').at[1]).toBeGreaterThan(place('order:O4').at[1]); // the oldest slip is on top
    expect(place('order:O2')).toMatchObject({ kind: 'crate', label: 'SK' });
    expect(place('order:O1').rides).toBe('van:S2');
    expect(place('van:S2').at[0]).toBeGreaterThan(place('van:S1').at[0]); // one is at the shop, one at the platform
  });

  it('puts a checked-in load on its rack and sends the truck off', () => {
    let data = start();
    const yard = openYard(data);
    settle(yard);
    data = { ...data, pos: data.pos.map((p) => (p.id === 'P1' ? { ...p, status: 'received' as const } : p)), products: data.products.map((p) => (p.sku === 'TEA' ? { ...p, onHand: 296 } : p)) };
    yard.update(data);
    for (let i = 0; i < 40; i++) yard.step(0.02);
    expect([...yard.things.values()].filter((t) => t.kind === 'carton' && t.flying).length).toBeGreaterThan(3);
    expect(yard.boom).toBeGreaterThan(0.5);
    settle(yard);
    expect([...yard.things.keys()].filter((k) => k.startsWith('carton:TEA'))).toHaveLength(12);
    expect(yard.things.has('truck:P1')).toBe(false);
    expect(yard.boom).toBe(0);
  });

  it('stamps an approved slip, which becomes a crate at the platform', () => {
    const data = start();
    const yard = openYard(data);
    settle(yard);
    const slip = yard.things.get('order:O3')!;
    expect(slip).toMatchObject({ kind: 'slip', stamped: false });
    yard.update(change(data, 'O3', { status: 'cleared' }));
    let pressed = 0;
    for (let i = 0; i < 60; i++) {
      yard.step(0.02);
      if (yard.stamp.over > 0.95 && yard.stamp.lift < 0.05) pressed++;
    }
    expect(pressed).toBeGreaterThan(1);
    settle(yard);
    expect(slip).toMatchObject({ kind: 'crate', stamped: true, up: 1 });
    expect(slip.at[0]).toBeGreaterThan(PLATFORM_AT[0]);
  });

  it('sends a loaded van to the shop, and brings it back when its order is delivered', () => {
    let data = start();
    const yard = openYard(data);
    settle(yard);
    const home = at(yard, 'van:S1');
    data = change(data, 'O2', { status: 'dispatched', assignedStaff: 'S1' });
    yard.update(data);
    yard.step(0.3);
    expect(at(yard, 'van:S1')).toEqual(home); // it waits until the crate is on it
    settle(yard);
    expect(yard.things.get('order:O2')!.rides).toBe('van:S1');
    expect(at(yard, 'van:S1')[0]).toBeGreaterThan(home[0] + 2);
    expect(at(yard, 'van:S1')).not.toEqual(at(yard, 'van:S2'));
    data = change(data, 'O2', { status: 'delivered' });
    yard.update(data);
    settle(yard);
    expect(at(yard, 'order:O2')[0]).toBeGreaterThan(SHOP_AT);
    expect(at(yard, 'van:S1')).toEqual(home);
    expect(yard.things.get('van:S1')!.turn).toBeCloseTo(0);
  });

  it('lets go of a dragged crate where it belongs', () => {
    const data = start();
    const yard = openYard(data);
    settle(yard);
    const home = at(yard, 'order:O2');
    yard.hold('order:O2', [14, 2, 0]);
    yard.step(0.02);
    expect(at(yard, 'order:O2')).toEqual([14, 2, 0]);
    yard.hold('order:O2', null);
    settle(yard);
    expect(at(yard, 'order:O2')).toEqual(home);
    // dropped on a van
    yard.hold('order:O2', [14, 2, -4]);
    yard.update(change(data, 'O2', { status: 'dispatched', assignedStaff: 'S1' }));
    yard.hold('order:O2', null);
    settle(yard);
    expect(yard.things.get('order:O2')!.rides).toBe('van:S1');
  });

  it('always ends up showing what the data says, whatever happens and however fast, and nothing jumps', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      let state = seed * 7919;
      const random = () => ((state = (state * 48271) % 2147483647) / 2147483647);
      const pick = <T,>(list: T[]): T | undefined => list[Math.floor(random() * list.length)];
      let data = start();
      const memory = nothingYet();
      pieces(data, memory);
      const yard = openYard(data);
      let next = 10;
      for (let n = 0; n < 160; n++) {
        const o = pick(data.orders);
        const po = pick(data.pos);
        const stock = (sku: string, by: number) => data.products.map((p) => (p.sku === sku ? { ...p, onHand: Math.max(0, p.onHand + by) } : p));
        const what = Math.floor(random() * 5);
        if (what === 0) data = { ...data, orders: [order(`O${next++}`, pick(['held', 'blocked', 'cleared'] as const)!, null, random() < 0.5 ? 'TEA' : 'OIL'), ...data.orders] };
        else if (what === 1) data = { ...data, pos: [{ id: `P${next++}`, manufacturer: 'G', sku: random() < 0.5 ? 'TEA' : 'OIL', orderedQty: 80, status: 'transit' }, ...data.pos] };
        else if (what === 2 && po?.status === 'transit') data = { ...data, pos: data.pos.map((p) => (p.id === po.id ? { ...p, status: 'arrived' } : p)) };
        else if (what === 2 && po?.status === 'arrived') data = { ...data, pos: data.pos.map((p) => (p.id === po.id ? { ...p, status: 'received' } : p)), products: stock(po.sku, po.orderedQty) };
        else if (o && (o.status === 'held' || o.status === 'blocked')) data = change(data, o.id, { status: 'cleared' });
        else if (o?.status === 'cleared') data = { ...change(data, o.id, { status: 'dispatched', assignedStaff: random() < 0.5 ? 'S1' : 'S2' }), products: stock(o.sku, -10) };
        else if (o?.status === 'dispatched') data = change(data, o.id, { status: 'delivered' });
        yard.update(data);
        pieces(data, memory);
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
      const wanted = pieces(data, memory);
      expect([...yard.things.keys()].sort()).toEqual(wanted.map((p) => p.key).sort());
      for (const p of wanted) {
        const t = yard.things.get(p.key)!;
        expect([t.kind, t.up, t.flying, t.rides], p.key).toEqual([p.kind, 1, false, p.rides]);
        if (!p.rides) p.at.forEach((v, i) => expect(t.at[i], p.key).toBeCloseTo(v, 3));
      }
    }
  });

  it('shows the end at once when animations are turned off', () => {
    let data = start();
    const yard = openYard(data, true);
    data = change(change(data, 'O2', { status: 'dispatched', assignedStaff: 'S1' }), 'O3', { status: 'cleared' });
    yard.update(data);
    const memory = nothingYet();
    pieces(start(), memory);
    const wanted = pieces(data, memory);
    expect([...yard.things.keys()].sort()).toEqual(wanted.map((p) => p.key).sort());
    for (const p of wanted) if (!p.rides) expect(at(yard, p.key), p.key).toEqual(p.at);
    expect([...yard.things.values()].some((t) => t.flying || t.up !== 1)).toBe(false);
  });
});

describe('The camera', () => {
  const project = ([x, y, z]: V, c: ReturnType<typeof cameraFor>, w: number, h: number) => {
    const [sy, cy, sp, cp] = [Math.sin(c.yaw), Math.cos(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch)];
    const [dx, dy, dz] = [x - c.x, y - c.y, z - c.z];
    const d = c.dist + dx * sy * cp - dy * sp - dz * cy * cp;
    const f = focalOf(w, h);
    return [w / 2 + (f * (dx * cy + dz * sy)) / d, h / 2 - (f * (dx * sy * sp + dy * cp - dz * cy * sp)) / d];
  };
  const shelves = racks(start().products);
  const must: [Station, string | null, V[]][] = [
    ['all', null, [[-11.8, 1, 1.5], [0, 5.7, -7.6], [SHOP_AT + 2, 1, -1], [15, 1, -5]]],
    ['gate', null, [[-14.1, 0, 2], [-9.5, 2.3, 1.5]]],
    ['racks', null, shelves.flatMap((r): V[] => [[r.x, 0, -6], [r.x + 2.3, 3.6, -6]])],
    ['racks', 'rack:OIL', [[shelves[1].x, 0, -6], [shelves[1].x + 2.3, 3.6, -6]]],
    ['desk', null, [DESK_AT, [DESK_AT[0] + 3.2, 1.5, DESK_AT[2] + 1.5]]],
    ['bay', null, [[PLATFORM_AT[0], 0.3, PLATFORM_AT[2]], [17.6, 2.3, -5]]],
    ['bay', 'shop', [[SHOP_AT, 0, -1], [SHOP_AT + 4, 3.5, -3], [22, 1, 1]]],
  ];

  it.each([[1040, 560], [760, 445], [470, 440], [540, 420], [360, 340], [296, 290]])('has what matters in the picture at %i x %i', (w, h) => {
    for (const [station, chosen, points] of must) {
      const c = cameraFor(station, chosen, shelves, w, h);
      for (const p of points) {
        const [x, y] = project(p, c, w, h);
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
    const c = cameraFor('bay', null, shelves, 760, 445);
    for (const p of [[9, 1.5, -3], [15, 1.5, -5], [24, 1.5, 1]] as V[]) {
      const [x, y] = project(p, c, 760, 445);
      pointAt(x, y, 1.5, c, 760, 445).forEach((v, i) => expect(v).toBeCloseTo(p[i], 4));
    }
  });
});

describe('The dashboard', () => {
  let app: ReturnType<typeof useDistributor>;
  const Peek = () => {
    app = useDistributor();
    return null;
  };
  const open = async (onNavigate = vi.fn()) => {
    render(
      <DistributorProvider activeRole="distributor">
        <DashboardView onNavigate={onNavigate} />
        <Peek />
      </DistributorProvider>,
    );
    await act(async () => void (await Promise.resolve()));
    return onNavigate;
  };
  const place = (name: string) => within(screen.getByRole('group', { name: 'Go to a place in the yard' })).getByRole('button', { name: new RegExp(name) });
  const panel = (name: string) => within(screen.getByRole('region', { name }));
  /** In small steps, so that what one timer changes can start the next one. */
  const wait = async (ms: number) => {
    for (let left = ms; left > 0; left -= 100) await act(async () => void (await vi.advanceTimersByTimeAsync(Math.min(100, left))));
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens with a morning in progress and lists what needs a decision', async () => {
    const onNavigate = await open();
    expect(['Gate', 'Godown', 'Desk', 'Loading bay'].map((n) => place(n).textContent?.[0])).toEqual(['1', '2', '2', '2']);
    fireEvent.click(panel('What needs you now').getByRole('button', { name: /orders wait for your decision/ }));
    expect(place('Desk').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(panel('Desk').getByRole('button', { name: 'All orders' }));
    expect(onNavigate).toHaveBeenCalledWith('orders');
    fireEvent.click(place('Desk')); // pressed again: back to the whole yard
    expect(panel('What needs you now')).toBeTruthy();
  });

  it('approves the slip that is on top, and only that one', async () => {
    await open();
    fireEvent.click(place('Desk'));
    expect(panel('Desk').getByText('Raghav Agencies')).toBeTruthy();
    expect(panel('Desk').getByRole('img', { name: /Owes ₹38,600\. With this order ₹53,480\. The limit is ₹50,000/ })).toBeTruthy();
    // An order that arrives meanwhile goes under the pile.
    act(() => app.placeOrder('RET-02', 'SKU-TP-009', 5));
    expect(panel('Desk').getByText('Raghav Agencies')).toBeTruthy();
    fireEvent.click(panel('Desk').getByRole('button', { name: 'Approve' }));
    fireEvent.click(panel('Desk').getByRole('button', { name: 'Approve' })); // a second press does nothing while the stamp lands
    expect(app.orders.filter((o) => o.status === 'cleared').map((o) => o.id).sort()).toEqual(['PO-2218', 'PO-2219', 'PO-2220']);
    expect(app.findRetailer('RET-03')?.outstanding).toBe(53480);
    expect(app.exceptions[0].status).toBe('approved');
    expect(app.invoices.filter((i) => i.orderId === 'PO-2220')).toHaveLength(1);
    await wait(1100);
    expect(panel('Desk').getByText('New Milan Traders')).toBeTruthy();
    fireEvent.click(panel('Desk').getByRole('button', { name: 'Money received' }));
    expect(app.orders.find((o) => o.id === 'PO-2221')?.status).toBe('cleared');
    expect(app.invoices.find((i) => i.orderId === 'PO-2221')?.status).toBe('paid');
  });

  it('keeps a slip on hold by putting it under the others', async () => {
    await open();
    fireEvent.click(place('Desk'));
    fireEvent.click(panel('Desk').getByRole('button', { name: 'Keep on hold' }));
    await wait(1100);
    expect(panel('Desk').getByText('New Milan Traders')).toBeTruthy();
    expect(app.orders.find((o) => o.id === 'PO-2220')?.status).toBe('blocked');
    fireEvent.click(panel('Desk').getByRole('button', { name: 'Keep on hold' }));
    await wait(1100);
    expect(panel('Desk').getByText('Raghav Agencies')).toBeTruthy();
  });

  it('checks in a truck, orders stock and lets the new truck arrive', async () => {
    await open();
    fireEvent.click(place('Gate'));
    fireEvent.click(panel('Gate').getByRole('button', { name: 'Check in 200' }));
    expect(app.findProduct('SKU-TP-009')?.onHand).toBe(296);
    fireEvent.click(place('Godown'));
    fireEvent.click(panel('Godown').getByRole('button', { name: /Cooking Oil/ }));
    fireEvent.change(panel('Godown').getByRole('slider'), { target: { value: '250' } });
    fireEvent.click(panel('Godown').getByRole('button', { name: 'Order 250' }));
    expect(app.pos[0]).toMatchObject({ sku: 'SKU-CO-012', orderedQty: 250, status: 'transit' });
    await wait(7100);
    expect(app.pos[0].status).toBe('arrived');
    expect(place('Gate').textContent).toMatch(/^2/);
  });

  it('loads a van, refuses when the stock is short, and finishes the delivery', async () => {
    await open();
    fireEvent.click(place('Loading bay'));
    fireEvent.click(panel('Loading bay').getByRole('button', { name: 'Send PO-2219 with Irfan Sheikh' }));
    expect(app.orders.find((o) => o.id === 'PO-2219')).toMatchObject({ status: 'dispatched', assignedStaff: 'ST-03' });
    expect(app.findProduct('SKU-DT-021')?.onHand).toBe(140);
    expect(panel('Loading bay').getByText(/All vans are out/)).toBeTruthy();
    fireEvent.click(panel('Loading bay').getByRole('button', { name: 'PO-2217 is delivered' }));
    expect(app.orders.find((o) => o.id === 'PO-2217')?.status).toBe('delivered');
    act(() => app.placeOrder('RET-05', 'SKU-RC-005', 60));
    fireEvent.click(panel('Loading bay').getByRole('button', { name: /Only 42 in the godown/ }));
    expect(place('Godown').getAttribute('aria-pressed')).toBe('true');
    expect(panel('Godown').getByRole('slider')).toBeTruthy();
  });

  it('runs a day with the sample data: every order comes in, drivers deliver, and it can be paused', async () => {
    await open();
    const before = app.orders.length;
    fireEvent.click(screen.getByRole('button', { name: 'Start the day' }));
    await wait(8000);
    expect(app.orders.length).toBe(before + 2);
    expect(app.pos.find((p) => p.id === 'PO-MF-118')?.status).toBe('arrived');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await wait(60000);
    expect(app.orders.length).toBe(before + 2);
    fireEvent.click(screen.getByRole('button', { name: 'Go on' }));
    await wait(DAY.length * 7100);
    expect(app.orders.length).toBe(before + DAY.length);
    expect(app.orders.find((o) => o.id === 'PO-2217')?.status).toBe('delivered');
    expect(screen.getByText(new RegExp(`${DAY.length} orders came in`))).toBeTruthy();
    // What has to wait and what may go is decided by the same rules as everywhere else.
    expect(new Set(app.orders.map((o) => o.status)).size).toBeGreaterThan(2);
  });

  it('finds an order from the list', async () => {
    await open();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    fireEvent.click(within(screen.getByRole('region', { name: 'Recent orders' })).getByRole('button', { name: /PO-2221/ }));
    expect(panel('Desk').getByText('New Milan Traders')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('region', { name: 'Recent orders' })).getByRole('button', { name: /PO-2218/ }));
    expect(place('Loading bay').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('The dashboard with real data', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('asks the server for everything, and has no sample day', async () => {
    const asked: string[] = [];
    const db = {
      orders: [
        { id: 'ORD-9', retailerId: 'r9', items: [{ sku: 'GHEE', requestedQty: 5 }], totalAmount: 2500, status: 'held', holdReason: 'Credit Limit exceeded' },
        { id: 'ORD-8', retailerId: 'r9', items: [{ sku: 'GHEE', requestedQty: 4 }], totalAmount: 2000, status: 'approved', holdReason: null },
      ],
      receipts: [{ id: 'GR-1', manufacturerName: 'Dabur India Ltd', sku: 'GHEE', orderedQty: 40, status: 'pending' }],
      stock: 6,
    };
    const answer = (path: string, body: Record<string, any>): object => {
      if (path === '/api/health') return { status: 'healthy', store: 'postgres' };
      if (path === '/api/auth/demo-login') return { token: 't' };
      if (path === '/api/products') return { products: [{ sku: 'GHEE', name: 'Cow Ghee 1L', unitPrice: 500, currentStock: db.stock, reorderPoint: 10, manufacturerId: 'mfg_03' }] };
      if (path === '/api/orders') return { orders: db.orders };
      if (path === '/api/finance/billing') return { invoices: [], retailersCreditLedger: [{ id: 'r9', name: 'Lakshmi Traders', paymentMode: 'credit', creditLimit: 1000, outstandingBalance: 900 }] };
      if (path === '/api/goods-receipts') return { receipts: db.receipts };
      if (path === '/api/insights/forecast') return { model: 'm', forecasts: [{ sku: 'GHEE', avgWeeklyForecast: 14 }] };
      if (path === '/api/exceptions/request') return { exception: { id: 'EXC-1', orderId: body.orderId, reason: body.reason, status: 'pending' } };
      if (path === '/api/exceptions/approve') return (db.orders[0].status = 'approved'), {};
      if (path === '/api/insights/reorder/drafts') return { created: [{ id: 'PO-77', orderedQty: 30 }], skipped: [] };
      if (path === '/api/orders/ORD-8/dispatch') return (db.orders[1].status = 'dispatched'), {};
      if (path === '/api/goods-receipts/confirm') return (db.receipts[0].status = 'verified'), (db.stock += body.receivedQty), {};
      return { exceptions: [], movements: [], returnRequests: [], returnBatches: [] };
    };
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url, 'http://x').pathname;
      const body = init.body ? JSON.parse(String(init.body)) : {};
      if (init.method === 'POST') asked.push(`${path} ${JSON.stringify(body)}`);
      return new Response(JSON.stringify(answer(path, body)), { status: 200 });
    }));
    // Fresh modules: whether the server is awake is remembered between screens.
    vi.resetModules();
    const { DistributorProvider: Provider } = await import('../context/DistributorContext');
    const { DashboardView: Dashboard } = await import('../components/DashboardView');
    render(<Provider activeRole="distributor"><Dashboard onNavigate={() => undefined} /></Provider>);
    expect(await screen.findByText('40 Cow Ghee 1L at the gate')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start the day' })).toBeNull();
    const go = (name: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: 'Go to a place in the yard' })).getByRole('button', { name }));

    go(/Desk/);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await vi.waitFor(() => expect(asked).toContain('/api/exceptions/approve {"exceptionId":"EXC-1"}'));
    expect(asked.find((a) => a.startsWith('/api/exceptions/request'))).toContain('"orderId":"ORD-9"');

    go(/Godown/);
    fireEvent.click(screen.getByRole('button', { name: /^Cow Ghee 1L\s*6 left/ }));
    expect(screen.getByText(/Lasts about 3 days/)).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull(); // the forecast decides how many
    fireEvent.click(screen.getByRole('button', { name: 'Order more' }));
    await vi.waitFor(() => expect(asked).toContain('/api/purchase-orders/PO-77/approve {}'));
    expect(asked).toContain('/api/insights/reorder/drafts {"skus":["GHEE"]}');

    go(/Loading bay/);
    fireEvent.click(await screen.findByRole('button', { name: 'Send ORD-8 with Irfan Sheikh' }));
    await vi.waitFor(() => expect(screen.getByText(/Irfan to Lakshmi Traders/)).toBeTruthy());

    go(/Gate/);
    fireEvent.click(screen.getByRole('button', { name: 'Check in 40' }));
    await vi.waitFor(() => expect(asked).toContain('/api/goods-receipts/confirm {"receiptId":"GR-1","receivedQty":40}'));
    expect(await screen.findByText(/No truck is waiting/)).toBeTruthy();
  });

  it('shows the sample morning while the database is still empty', async () => {
    const asked: string[] = [];
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = new URL(url, 'http://x').pathname;
      asked.push(path);
      return new Response(JSON.stringify(path === '/api/health' ? { status: 'healthy', store: 'postgres' } : { token: 't', products: [], orders: [], receipts: [] }), { status: 200 });
    }));
    vi.resetModules();
    const { DistributorProvider: Provider } = await import('../context/DistributorContext');
    const { DashboardView: Dashboard } = await import('../components/DashboardView');
    render(<Provider activeRole="distributor"><Dashboard onNavigate={() => undefined} /></Provider>);
    await vi.waitFor(() => expect(asked).toContain('/api/products'));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(asked).not.toContain('/api/orders');
    expect(screen.getByRole('button', { name: 'Start the day' })).toBeTruthy();
    expect(screen.getByText('200 Tea Powder 250g at the gate')).toBeTruthy();
  });
});

describe('Places on the page', () => {
  it('keeps everything on the ledger page', () => {
    for (const p of pieces(start())) {
      if (p.rides) continue;
      expect(p.at[0]).toBeGreaterThan(PAGE.x0);
      expect(p.at[0]).toBeLessThan(PAGE.x1);
    }
    expect(isOut(start(), 'S2')).toBe(true);
  });
});
