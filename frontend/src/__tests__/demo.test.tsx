import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WsData } from '../workspace/engine';

/** Half past ten in the morning in India. */
const NOW = '2026-12-24T05:00:00.000Z';
let asked: { path: string; body: any; login: string | null }[] = [];
let answer: (path: string, body: any) => object | null = () => null;
let demo: typeof import('../workspace/demo').demo;

/** In small steps, so that what one timer changes can start the next one. */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 100) await act(async () => void (await vi.advanceTimersByTimeAsync(Math.min(100, left))));
};
/** Waits until something is there: a page that is loaded when it is opened, or a message that goes away again. */
const until = async (there: () => boolean) => {
  for (let i = 0; i < 400 && !there(); i++) await wait(250);
  expect(there()).toBe(true);
};
/** Opens an address of the site the way a browser does: nothing is left of the page before it. */
async function open(address: string) {
  cleanup();
  vi.resetModules();
  window.history.replaceState(null, '', address);
  await import('../workspace/DemoApp');
  await import('../workspace/WorkspaceApp');
  ({ demo } = await import('../workspace/demo'));
  const { App } = await import('../App');
  render(<App />);
  await wait(100);
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const region = (name: string) => within(screen.getByRole('region', { name }));
/** The second half of a double press. */
const again = (name: string, what: string | RegExp) => act(async () => void fireEvent.click(region(name).getByRole('button', { name: what })));
/** A press by somebody who has seen what is there. */
const pressIn = async (name: string, what: string | RegExp) => {
  await wait(450);
  await again(name, what);
};
const place = (name: string) => within(screen.getByRole('group', { name: 'Go to a place in the yard' })).getByRole('button', { name: new RegExp(name) });
const goTo = (name: string) => act(async () => void fireEvent.click(place(name)));
const seeAs = (label: RegExp) =>
  act(async () => {
    const list = screen.getByRole('combobox', { name: 'See it as' });
    fireEvent.change(list, { target: { value: (within(list).getByRole('option', { name: label }) as HTMLOptionElement).value } });
  });
const here = () => window.location.pathname + window.location.search;
const order = (number: string, data: WsData = demo.data()) => data.orders.find((o) => o.number === number)!;
const product = (name: string) => demo.data().products.find((p) => p.name.startsWith(name))!;
const stockOf = (name: string) => demo.data().stock.filter((s) => s.productId === product(name).id).reduce((t, s) => t + s.qty, 0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date(NOW) });
  localStorage.clear();
  asked = [];
  answer = () => null; // the server sleeps
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /reduce/.test(q), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const path = new URL(url, 'http://x').pathname;
    asked.push({ path, body: init.body ? JSON.parse(String(init.body)) : null, login: (init.headers as Record<string, string>)?.Authorization ?? null });
    const body = answer(path, asked[asked.length - 1].body);
    return body ? Promise.resolve(body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 })) : new Promise(() => {});
  }));
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('The live demo', () => {
  it('opens without a login and without the server, with a morning in progress', async () => {
    await open('/demo');
    expect(screen.getByRole('heading', { name: /, Ganesh$/ })).toBeTruthy();
    expect(['Gate', 'Godown', 'Desk', 'Loading bay', 'Shops', 'Bank'].map((n) => place(n).textContent?.[0])).toEqual(['1', '1', '4', '1', '2', '1']);
    expect(asked.every((a) => a.path === '/api/health')).toBe(true); // it only wakes the server for later
    expect(screen.getByRole('link', { name: /Start your own/ }).getAttribute('href')).toBe('/free-trial');
  });

  it('remembers what the visitor did, starts over when asked, and begins again on the next day', async () => {
    await open('/demo/yard?at=desk');
    await pressIn('Desk', 'Approve');
    expect(order('ORD-0147').status).toBe('approved');
    await open('/demo');
    expect(order('ORD-0147').status).toBe('approved');
    expect(place('Desk').textContent?.[0]).toBe('3');
    await press('Start over');
    expect(place('Desk').textContent?.[0]).toBe('4');
    await open('/demo/yard?at=desk');
    expect(order('ORD-0147').status).toBe('placed');

    await pressIn('Desk', 'Approve');
    vi.setSystemTime(new Date(Date.parse(NOW) + 86_400_000));
    await open('/demo');
    expect(place('Desk').textContent?.[0]).toBe('4');
  });

  it('starts anew when the saved visit is broken', async () => {
    for (const bad of ['{', '{}', '{"id":"x","from":"2026-12-24T04:00:00.000Z","steps":[{"who":"nobody","at":"2026-12-24T04:00:00.000Z","name":"approveOrder","body":{}}]}']) {
      localStorage.setItem('channelpro-demo', bad);
      await open('/demo');
      expect(place('Desk').textContent?.[0]).toBe('4');
    }
  });

  it('shows it as anybody who works there, at an address of its own, and everybody sees the same company', async () => {
    await open('/demo/yard');
    await goTo('Loading bay');
    await pressIn('Loading bay', 'Send with Ravi Kumar');
    expect(order('ORD-0146').status).toBe('out_for_delivery');
    await seeAs(/^Delivery agent: Ravi/);
    expect(here()).toBe('/demo?as=delivery');
    expect(screen.getAllByText(/Annapurna Bazaar/).length).toBeGreaterThan(0); // his new stop
    await seeAs(/^Shop: Sri Krishna Stores/);
    expect(here()).toBe('/demo?as=retailer');
    await seeAs(/^Delivery agent: Kiran/);
    await open(here());
    expect((screen.getByRole('combobox', { name: 'See it as' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe('Delivery agent: Kiran');
    for (const role of ['sales', 'collection', 'banking', 'labour', 'manufacturer']) {
      await open(`/demo?as=${role}`);
      expect(screen.queryByRole('group', { name: 'Go to a place in the yard' }), role).toBeNull();
      expect(screen.getByRole('button', { name: 'Leave the demo' }), role).toBeTruthy();
    }
  });

  it('keeps two tabs of the same visitor together', async () => {
    await open('/demo');
    const elsewhere = JSON.parse(localStorage.getItem('channelpro-demo') || 'null') ?? { id: 'v', from: NOW, steps: [] };
    const shop = demo.data().accounts.find((a) => a.role === 'retailer')!;
    elsewhere.steps.push({ who: shop.id, at: NOW, name: 'createOrder', body: { items: [{ productId: product('Cinthol').id, qty: 5 }] } });
    localStorage.setItem('channelpro-demo', JSON.stringify(elsewhere));
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: 'channelpro-demo' })));
    expect(place('Desk').textContent?.[0]).toBe('5');
  });

  it('gives every page an address, and Back returns to the page before', async () => {
    await open('/demo');
    await press(/^Retail shops/);
    expect(here()).toBe('/demo/shops');
    expect(screen.getByRole('heading', { name: 'Retail shops' })).toBeTruthy();
    window.history.back();
    await wait(100);
    expect(here()).toBe('/demo');
    expect(place('Desk')).toBeTruthy();
    await open('/demo/money');
    expect(button(/^Money & profit/).getAttribute('aria-current')).toBe('page');
  });

  it('lets the server follow the visit for the pages that need it, without touching the visitor’s own login', async () => {
    localStorage.setItem('channelpro-ws-token', 'my-own-business');
    await open('/demo/yard?at=desk');
    await pressIn('Desk', 'Approve');
    await press(/^Risk alerts/);
    await wait(300);
    expect(asked.some((a) => a.path === '/api/ws/insights/risk')).toBe(false); // it waits for the server
    answer = (path) => (path === '/api/ws/demo' ? { token: 'visit' } : path === '/api/ws/insights/risk' ? { alerts: [], shops: [], model: { kind: 'average', bills: 0, auc: null } } : {});
    await open('/demo/risk');
    await until(() => asked.some((a) => a.path === '/api/ws/insights/risk'));
    const [visit, risk] = [asked.find((a) => a.path === '/api/ws/demo')!, asked.find((a) => a.path === '/api/ws/insights/risk')!];
    expect(visit.body.steps).toHaveLength(1);
    expect(visit.body.steps[0]).toMatchObject({ who: 'acc_demo_owner', name: 'approveOrder' });
    expect(visit.login).toBeNull();
    expect(risk.login).toBe('Bearer visit');
    expect(localStorage.getItem('channelpro-ws-token')).toBe('my-own-business');
  });

  it('shows the tools that are still to come, and they work', async () => {
    await open('/demo/invoices');
    await until(() => screen.queryAllByText(/INV-1045/).length > 0);
    expect(screen.getByText(/Coming to your account/)).toBeTruthy();
    for (const [id, text] of [['reminders', 'Receivables & Reminders'], ['returns', /Return/], ['clearance', 'Aging Stock & Clearance'], ['books', /Books/]] as const) {
      await open(`/demo/${id}`);
      await until(() => screen.queryAllByText(text).length > 0);
    }
  });
});

describe('The search', () => {
  it('opens with Ctrl K, finds shops, products, orders and tasks, and goes there', async () => {
    await open('/demo');
    const type = (text: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: text } });
    const found = () => within(screen.getByRole('listbox', { name: 'Results' })).queryAllByRole('option').map((o) => o.textContent);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    type('kri sri');
    expect(found()[0]).toContain('Sri Krishna Stores');
    type('ord-0147');
    expect(found()[0]).toContain('ORD-0147');
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Search' }), { key: 'Enter' });
    await wait(100);
    expect(here()).toBe(`/demo/yard?at=desk&on=order:${order('ORD-0147').id}`);
    fireEvent.keyDown(window, { key: '/' });
    type('deposit');
    expect(found()[0]).toContain('Deposit cash');
    type('no such thing');
    expect(found()).toEqual([]);
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Search' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('The way between the three places', () => {
  it('leads from the main page to the demo, and on to an account of one’s own', async () => {
    await open('/');
    const link = screen.getByRole('link', { name: 'Try the live demo' });
    fireEvent.click(link, { ctrlKey: true }); // asks the browser for a new tab: this page stays
    expect(here()).toBe('/');
    fireEvent.click(link);
    await until(() => screen.queryByRole('heading', { name: /, Ganesh$/ }) !== null);
    expect(here()).toBe('/demo');
    await act(async () => void fireEvent.click(screen.getByRole('link', { name: /Start your own/ })));
    await until(() => screen.queryByRole('heading', { name: 'Start your free trial' }) !== null);
    expect(here()).toBe('/free-trial');
  });

  it('brings a shop that comes back from the payment page to its bills', async () => {
    localStorage.setItem('channelpro-ws-token', 'shop');
    await open('/?paid=INV-0001');
    expect(here()).toBe('/app?paid=INV-0001');
  });
});

/** Everything that waits is on the desk; `n` slips are put under the pile. */
const onHold = async (n: number) => {
  for (let i = 0; i < n; i++) {
    await pressIn('Desk', 'Keep on hold');
    await wait(1100);
  }
};
const sent = (name: string) => demo.data().accounts.find((a) => a.name.startsWith(name))!.id;

describe('The yard in the demo', () => {
  it('has a page of its own: the overview leads to every place, and Back leads out again', async () => {
    await open('/demo');
    const back = async () => {
      window.history.back();
      await wait(100);
    };
    await goTo('Godown');
    expect(here()).toBe('/demo/yard?at=racks');
    expect(region('Godown')).toBeTruthy();
    await back();
    expect(here()).toBe('/demo');
    await pressIn('What needs you now', /^Check in the truck from Cipla/);
    expect(here()).toMatch(/^\/demo\/yard\?at=gate&on=truck:/);
    await back();
    await press('Open the yard');
    expect(here()).toBe('/demo/yard');
    expect(button(/^3D yard/).getAttribute('aria-current')).toBe('page');
    // From the whole yard to a place is a step. Looking around from there is not.
    await goTo('Desk');
    await goTo('Loading bay');
    await back();
    expect(here()).toBe('/demo/yard');
    expect(region('What needs you now')).toBeTruthy();
    await goTo('Shops');
    await act(async () => void fireEvent.keyDown(document.body, { key: 'Escape' }));
    expect(here()).toBe('/demo/yard');
    await open('/demo/yard?at=nowhere&on=rack:x');
    expect(region('What needs you now')).toBeTruthy();
    await open('/demo/yard?at=racks&on=rack:gone');
    expect(region('Godown').queryByRole('slider')).toBeNull();
  });

  it('approves the slip that is on top, and only that one', async () => {
    await open('/demo/yard?at=desk');
    expect(region('Desk').getByText('Sri Krishna Stores')).toBeTruthy();
    expect(region('Desk').getByRole('img', { name: /Owes ₹11,340\. With this order ₹13,710\. The limit is ₹80,000/ })).toBeTruthy();
    const waiting = () => demo.data().orders.filter((o) => o.status === 'placed').length;
    // An order that arrives meanwhile goes under the pile.
    act(() => void demo.act(demo.data().accounts.find((a) => a.staffCategory === 'sales')!.id, 'createOrder', { retailerId: order('ORD-0148').retailerId, items: [{ productId: product('Cinthol').id, qty: 5 }] }));
    expect(region('Desk').getByText('Sri Krishna Stores')).toBeTruthy();
    expect(waiting()).toBe(5);
    await pressIn('Desk', 'Approve');
    await again('Desk', 'Approve'); // does nothing while the stamp lands
    expect(waiting()).toBe(4);
    expect(order('ORD-0147').status).toBe('approved');
    expect(demo.data().invoices.filter((i) => i.orderId === order('ORD-0147').id)).toHaveLength(1);
    await wait(1100);
    expect(region('Desk').getAllByText('New Milan Traders').length).toBeGreaterThan(0);
    expect(region('Desk').getByText('₹18,550 of its bills are overdue.', { selector: 'p' })).toBeTruthy();
    await pressIn('Desk', 'Approve anyway');
    expect(order('ORD-0148').status).toBe('approved');
  });

  it('keeps a slip on hold by putting it under the others, and cancels one after asking', async () => {
    await open('/demo/yard?at=desk');
    const top = () => region('Desk').getByRole('article').textContent;
    for (const [now, next] of [['Sri Krishna Stores', 'New Milan Traders'], ['New Milan Traders', 'Venkatesh Enterprises'], ['Venkatesh Enterprises', 'Annapurna Bazaar'], ['Annapurna Bazaar', 'Sri Krishna Stores']]) {
      expect(top()).toContain(now);
      await onHold(1);
      expect(top()).toContain(next);
    }
    expect(order('ORD-0147').status).toBe('placed');
    await pressIn('Desk', 'Cancel this order');
    expect(order('ORD-0147').status).toBe('placed');
    await press('Yes, continue');
    expect(order('ORD-0147').status).toBe('cancelled');
  });

  it('lets the owner choose a slip, and approves all that are fine with one press', async () => {
    await open('/demo/yard?at=desk');
    await pressIn('Desk', /^Venkatesh Enterprises/);
    expect(region('Desk').getByRole('article').textContent).toContain('above its credit limit');
    const seller = demo.data().accounts.find((a) => a.staffCategory === 'sales')!.id;
    act(() => {
      for (let i = 0; i < 2; i++) demo.act(seller, 'createOrder', { retailerId: order('ORD-0147').retailerId, items: [{ productId: product('Cinthol').id, qty: 5 }] });
    });
    await pressIn('Desk', 'Approve the 3 that are fine');
    expect(['ORD-0147', 'ORD-0148', 'ORD-0149', 'ORD-0150', 'ORD-0151', 'ORD-0152'].map((n) => order(n).status)).toEqual(['approved', 'placed', 'placed', 'placed', 'approved', 'approved']);
    expect(screen.getByText('3 orders approved')).toBeTruthy();
  });

  it('sends an order that the godown cannot fill to the racks, and the truck with more arrives', async () => {
    await open('/demo/yard?at=desk');
    await onHold(3);
    expect(region('Desk').getByText(/Only 294 Dabur Honey 500g in stock/)).toBeTruthy();
    expect(region('Desk').queryByRole('button', { name: /^Approve/ })).toBeNull();
    await pressIn('Desk', 'Order more');
    await again('Godown', /^Order /); // this button stands where the other one was
    expect(demo.data().purchaseOrders).toHaveLength(2);
    expect(place('Godown').getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(region('Godown').getByRole('slider'), { target: { value: '200' } });
    await pressIn('Godown', 'Order 200');
    await again('Godown', 'Order 200');
    const po = () => demo.data().purchaseOrders.find((p) => p.number === 'PO-0003');
    expect(demo.data().purchaseOrders).toHaveLength(3);
    expect(po()?.status).toBe('sent');
    await wait(6200);
    expect(po()?.status).toBe('dispatched');
    expect(place('Gate').textContent?.[0]).toBe('2');
    await goTo('Gate');
    await pressIn('Gate', /^200 Dabur Honey/);
    await pressIn('Gate', 'Check in 200');
    await again('Gate', /^Check in/); // this would be the other truck
    expect(stockOf('Dabur Honey')).toBe(494);
    expect(stockOf('Nicotex')).toBe(60);
    await wait(500);
    await pressIn('Gate', 'Check in 100');
    expect(stockOf('Nicotex')).toBe(160);
    await wait(500);
    // The last one is only expected in some days, so the gate is done. But it can come early.
    expect(region('Gate').getByRole('button', { name: /^Next: / })).toBeTruthy();
    await pressIn('Gate', 'It is already here');
    await pressIn('Gate', 'Check in 120');
    expect(stockOf('Good Knight')).toBe(420);
  });

  it('orders whatever runs low, each from its own manufacturer', async () => {
    await open('/demo/yard?at=racks');
    act(() => void demo.act('acc_demo_owner', 'adjustStock', { productId: product('Cinthol').id, warehouseId: demo.data().warehouses[0].id, delta: -260, reason: 'Counted again' }));
    await pressIn('Godown', 'Order the 2 that run low');
    await again('Godown', /^Next: /);
    expect(place('Godown').getAttribute('aria-pressed')).toBe('true');
    const fresh = demo.data().purchaseOrders.slice(-2);
    expect(fresh.map((p) => p.items.map((i) => i.productId)).flat().sort()).toEqual([product('Cinthol').id, product('Dabur Chyawanprash').id].sort());
    expect(new Set(fresh.map((p) => p.manufacturerId)).size).toBe(2);
    await wait(500);
    // Nothing is left to order here, so it goes on to what comes next.
    await pressIn('Godown', /^Next: Check in the truck/);
    expect(place('Gate').getAttribute('aria-pressed')).toBe('true');
  });

  it('checks in the truck, loads a van with several crates and finishes the deliveries', async () => {
    await open('/demo/yard?at=gate');
    await pressIn('Gate', 'Check in 100');
    expect(stockOf('Nicotex')).toBe(160);
    await wait(500);
    await goTo('Desk');
    await pressIn('Desk', 'Approve');
    await wait(500);
    await goTo('Loading bay');
    fireEvent.click(region('Loading bay').getByRole('checkbox', { name: /Sri Krishna/ }));
    expect(region('Loading bay').getByText('Send 1 order with')).toBeTruthy();
    fireEvent.click(region('Loading bay').getByRole('checkbox', { name: /Sri Krishna/ }));
    expect(region('Loading bay').getByText('Send both with')).toBeTruthy();
    await pressIn('Loading bay', 'Send with Kiran Gowda');
    for (const number of ['ORD-0146', 'ORD-0147']) expect(order(number).deliveryStaffId).toBe(sent('Kiran'));
    expect(region('Loading bay').getByText(/No crate is waiting/)).toBeTruthy();
    await wait(500);
    await pressIn('Loading bay', /^3 orders on the road/);
    await pressIn('Shops', 'All 2 delivered');
    expect(['ORD-0145', 'ORD-0146', 'ORD-0147'].map((n) => order(n).status)).toEqual(['out_for_delivery', 'delivered', 'delivered']);
    await wait(500);
    await pressIn('Shops', 'ORD-0145 is delivered');
    expect(order('ORD-0145').status).toBe('delivered');
  });

  it('notes a payment right there, and the shop is not late any more', async () => {
    await open('/demo/yard?at=shops');
    await pressIn('Shops', /^New Milan Traders/);
    const dialog = within(screen.getByRole('dialog', { name: 'New Milan Traders' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Amount' }), { target: { value: '18550' } });
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: 'Save payment' })));
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: 'Close' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(region('Shops').queryByRole('button', { name: /^New Milan Traders/ })).toBeNull();
    expect(place('Shops').textContent?.[0]).toBe('1');
  });

  it('takes the collected cash to the bank, and asks for the number of the slip', async () => {
    await open('/demo/yard?at=bank');
    const waiting = () => demo.data().payments.filter((p) => p.status === 'with_staff').length;
    expect(waiting()).toBeGreaterThan(0);
    await pressIn('Bank', /^Deposit ₹4,300/);
    expect(region('Bank').getByText(/Write down the number on the slip/)).toBeTruthy();
    fireEvent.change(region('Bank').getByRole('textbox', { name: /Number of the bank slip/ }), { target: { value: 'SBI 44918' } });
    await pressIn('Bank', /^Deposit ₹4,300/);
    expect(waiting()).toBe(0);
    expect(region('Bank').getByText('All in the bank')).toBeTruthy();
    expect(place('Bank').textContent?.[0]).toBe('0');
    expect(region('Bank').getByText('SBI 44918')).toBeTruthy();
  });

  it('runs a day: every order comes in, trucks and vans move, and it can be paused', async () => {
    await open('/demo/yard');
    const before = demo.data().orders.length;
    const { DAY } = await import('../workspace/day');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Start the day' })[0]));
    await wait(8000);
    expect(demo.data().orders.length).toBe(before + 2);
    expect(demo.data().purchaseOrders.find((p) => p.number === 'PO-0001')?.status).toBe('dispatched');
    await press('Pause');
    await wait(60000);
    expect(demo.data().orders.length).toBe(before + 2);
    await press('Go on');
    await until(() => screen.queryByText(/The day is over/) !== null);
    expect(demo.data().orders.length).toBe(before + DAY.length);
    expect(order('ORD-0145').status).toBe('delivered');
    expect(screen.getByText(/The day is over\. 10 orders came in and 0 went out\./)).toBeTruthy(); // nobody approved any
    await press('Start over');
    expect(demo.data().orders.length).toBe(before);
    expect(screen.getAllByRole('button', { name: 'Start the day' })).toHaveLength(2);
  });

  it('leaves the work of the person who is being looked at to the visitor', async () => {
    await open('/demo?as=delivery');
    await press('Start the day');
    await wait(15000);
    expect(order('ORD-0145').status).toBe('out_for_delivery');
  });
});

/** An account of one's own on a server that follows the rules. */
async function openAccount(address: string, c: Awaited<ReturnType<typeof newCompany>>) {
  localStorage.setItem('channelpro-ws-token', 'mine');
  answer = (path, body) => {
    if (path === '/api/ws/state') return c.owner();
    const name = path.match(/^\/api\/ws\/actions\/(\w+)$/)?.[1];
    if (!name) return {};
    try {
      return { result: c.act(name as never, body), view: c.owner() };
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), { status: 409 });
    }
  };
  await open(address);
  await wait(300);
}
const newCompany = async () => (await import('./company')).openCompany(NOW, { companyName: 'Krishna Distributors' });

describe('A new distributor', () => {
  it('builds the yard step by step in the yard itself, and sees nothing of the demo', async () => {
    const c = await newCompany();
    await openAccount('/app', c);
    expect(region('Build your yard').getByText(/^0 of 6 done/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Go to a place in the yard' })).toBeNull();
    expect(screen.queryByText('Live demo')).toBeNull();
    expect(screen.queryByText('Coming next')).toBeNull();
    await press('Open the yard');
    expect(here()).toBe('/app/yard');
    await pressIn('Build your yard', /Enter opening stock/); // there is nowhere to put it yet
    const dialog = () => within(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog', { name: 'Add godown' })).toBeTruthy();
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Main Godown' } });
    fireEvent.change(dialog().getByLabelText(/Maximum capacity/), { target: { value: '1000' } });
    await act(async () => void fireEvent.click(dialog().getByRole('button', { name: /^Save/ })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(here()).toBe('/app/yard');
    expect(region('Build your yard').getByText(/^1 of 6 done/)).toBeTruthy();
    expect(region('Build your yard').getByText('1 added. Add more')).toBeTruthy();

    const wh = c.data.warehouses[0].id;
    const soap = c.act('saveProduct', { sku: 'S', name: 'Soap', sellingPrice: 100, costPrice: 80 }).id;
    c.act('stockIn', { productId: soap, warehouseId: wh, qty: 20 });
    await openAccount('/app', c);
    expect(region('Build your yard').getByText(/^3 of 6 done/)).toBeTruthy();
    c.act('saveRetailer', { shopName: 'Krishna Stores', phone: '9876500011' });
    await openAccount('/app/yard', c);
    // There is something to sell and somebody to sell it to: the yard is open. The rest can follow.
    expect(['Gate', 'Godown', 'Desk', 'Loading bay', 'Shops'].map((n) => place(n).textContent?.[0])).toEqual(['0', '0', '0', '0', '0']);
    for (const next of [/Add manufacturers/, /Add your team/, /Take your first order/]) expect(region('What needs you now').getByRole('button', { name: next })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start the day' })).toBeNull();
    await pressIn('What needs you now', /Take your first order/);
    expect(screen.getByRole('dialog', { name: 'New order' })).toBeTruthy();
    await openAccount('/app/books', c); // not part of an account yet
    expect(place('Desk')).toBeTruthy();
  });

  /** Two godowns: a small one that is nearly full and a large one. */
  async function twoGodowns() {
    const c = await newCompany();
    const [small, large] = [c.act('saveWarehouse', { name: 'Small Godown', capacity: 100 }).id, c.act('saveWarehouse', { name: 'Large Godown', capacity: 1000 }).id];
    const maker = c.act('saveManufacturer', { name: 'Parle', leadDays: 0 }).id;
    const tea = c.act('saveProduct', { sku: 'T', name: 'Tea', sellingPrice: 100, costPrice: 80, manufacturerId: maker }).id;
    c.act('stockIn', { productId: tea, warehouseId: small, qty: 70 });
    c.act('stockIn', { productId: tea, warehouseId: large, qty: 30 });
    const shop = c.act('saveRetailer', { shopName: 'Krishna Stores', phone: '9876500011' }).id;
    const buy = (qty: number) => c.act('createPurchaseOrder', { manufacturerId: maker, items: [{ productId: tea, qty }] }).id as string;
    return { c, small, large, tea, shop, buy, held: (w: string) => c.owner().warehouses.find((x) => x.id === w)!.used };
  }

  it('is told when the goods of an order are in two godowns, and moves them with one press', async () => {
    const { c, small, tea, shop } = await twoGodowns();
    const { id } = c.act('createOrder', { retailerId: shop, items: [{ productId: tea, qty: 85 }] });
    await openAccount('/app/yard?at=desk', c);
    expect(region('Desk').getByText('Small Godown has only 70 of the 85 Tea. The rest is in Large Godown: move it first.')).toBeTruthy();
    expect(region('Desk').queryByRole('button', { name: 'Approve' })).toBeNull();
    await pressIn('Desk', 'Move 15');
    await wait(500);
    expect(c.owner().products[0].byWarehouse.find((s) => s.warehouseId === small)?.qty).toBe(85);
    await pressIn('Desk', 'Approve');
    await wait(500);
    expect(c.owner().orders.find((o) => o.id === id)?.status).toBe('approved');
  });

  it('is told when a load does not fit, and where it does', async () => {
    const { c, small, large, buy, held } = await twoGodowns();
    buy(50);
    await openAccount('/app/yard?at=gate', c);
    expect(region('Gate').getByText('Small Godown has room for only 30. Large Godown has enough.')).toBeTruthy();
    await pressIn('Gate', 'Check in to Large Godown');
    await wait(500);
    expect([held(small), held(large)]).toEqual([70, 80]);

    buy(2000);
    await openAccount('/app/yard?at=gate', c);
    expect(region('Gate').queryByRole('button', { name: /^Check in/ })).toBeNull();
    await pressIn('Gate', 'Make more room');
    const dialog = within(screen.getByRole('dialog', { name: 'Edit Small Godown' }));
    fireEvent.change(dialog.getByLabelText(/Maximum capacity/), { target: { value: '5000' } });
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: /^Save/ })));
    await wait(100);
    expect(region('Gate').getByRole('button', { name: 'Check in 2000' })).toBeTruthy();
  });

  it('books a payment once, however often the button is pressed', async () => {
    const { c, shop, tea } = await twoGodowns();
    c.act('approveOrder', { id: c.act('createOrder', { retailerId: shop, items: [{ productId: tea, qty: 10 }] }).id });
    await openAccount('/app/shops', c);
    await act(async () => void fireEvent.click(screen.getByText('Krishna Stores')));
    const dialog = within(screen.getByRole('dialog', { name: 'Krishna Stores' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Amount' }), { target: { value: '300' } });
    await act(async () => {
      for (let i = 0; i < 3; i++) fireEvent.click(dialog.getByRole('button', { name: 'Save payment' }));
    });
    expect(c.owner().payments).toHaveLength(1);
    await wait(800);
    fireEvent.change(dialog.getByRole('textbox', { name: 'Amount' }), { target: { value: '300' } }); // the shop pays the same again
    await act(async () => void fireEvent.click(dialog.getByRole('button', { name: 'Save payment' })));
    expect(c.owner().payments).toHaveLength(2);
  });

  it('keeps a form open that was opened with a double press', async () => {
    const { c } = await twoGodowns();
    await openAccount('/app/yard', c);
    await pressIn('What needs you now', 'New order');
    const overlay = document.querySelector('.ws-overlay')!;
    fireEvent.mouseDown(overlay, { detail: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }), { detail: 2 });
    expect(screen.getByRole('dialog', { name: 'New order' })).toBeTruthy();
    await wait(700);
    await act(async () => void fireEvent.mouseDown(overlay, { detail: 1 }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('hears how far it got when some of several trucks cannot be checked in', async () => {
    const { c, small, buy, held } = await twoGodowns();
    for (const qty of [20, 20]) buy(qty); // each fits, but not both
    await openAccount('/app/yard?at=gate', c);
    await pressIn('Gate', 'Check in all 2');
    await wait(500);
    expect(held(small)).toBe(90);
    expect(screen.getByRole('status').textContent).toMatch(/^1 of 2 done\. Small Godown would go over its capacity/);
  });
});
