import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { moneyAfter, OrderRun, STORIES } from '../components/OrderRun';
import { WHO_SEES, WhoSeesWhat, type DemoRole } from '../components/WhoSeesWhat';
import type { WsCommand } from '../workspace/engine';
import { sampleCompany } from '../workspace/sample';
import { slipFor } from '../workspace/stamps';
import { openCompany } from './company';

const NOW = '2026-12-24T06:00:00.000Z';
beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: /reduce/.test(q), addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A company with amounts that appear nowhere else. Every action also gives the stamped slip that the app would show. */
function company() {
  const c = openCompany(NOW);
  const act = (name: WsCommand, input: object, who = 'o'): any => {
    const before = c.see(who);
    const result = c.act(name, input, who);
    return Object.assign(result, { slip: slipFor(name, input, before, c.see(who)) });
  };
  const wh = act('saveWarehouse', { name: 'Main', capacity: 5000 });
  const godrej = act('saveManufacturer', { name: 'Godrej', phone: '9876500090' });
  const soap = act('saveProduct', { sku: 'SOAP', name: 'Cinthol Soap', sellingPrice: 14003, costPrice: 11207, manufacturerId: godrej.id });
  act('stockIn', { productId: soap.id, warehouseId: wh.id, qty: 777 });
  const shop = act('saveRetailer', { shopName: 'Krishna Stores', phone: '9876500011', creditLimit: 80_123_00, creditDays: 15 });
  const staff = (name: string, category: string, phone: string) => act('addStaff', { name, category, phone }).account.id as string;
  const who: Record<DemoRole, string> = {
    owner: 'o',
    delivery: staff('Ravi', 'delivery', '9876500001'),
    sales: staff('Priya', 'sales', '9876500002'),
    collection: staff('Imran', 'collection', '9876500003'),
    banking: staff('Suresh', 'banking', '9876500004'),
    labour: staff('Manju', 'labour', '9876500005'),
    retailer: act('grantLogin', { role: 'retailer', refId: shop.id }).account.id,
    manufacturer: act('grantLogin', { role: 'manufacturer', refId: godrej.id }).account.id,
  };
  return { act, who, wh, godrej, soap, shop, see: (r: DemoRole) => c.see(who[r]) };
}

describe('homepage: run one order', () => {
  it('adds up, by the same rules as the app', () => {
    const total = (s: keyof typeof STORIES) => STORIES[s].items.reduce((t, i) => t + i[2], 0);
    const u = STORIES.usual;
    expect(u.start.stock).toBeLessThan(60); // the reason to order from the manufacturer first
    expect(moneyAfter(u, 1)).toEqual({ stock: u.start.stock + 200, owes: 0, cash: 0, bank: 0 });
    expect(moneyAfter(u, 2)).toEqual({ stock: u.start.stock + 200 - 60, owes: total('usual'), cash: 0, bank: 0 });
    expect(moneyAfter(u, 5)).toMatchObject({ owes: 0, cash: total('usual') });
    expect(moneyAfter(u, 6)).toMatchObject({ owes: 0, cash: 0, bank: total('usual') });
    const o = STORIES.overLimit;
    expect(moneyAfter(o, 1)).toEqual(o.start); // held: nothing moves
    expect(moneyAfter(o, 2).owes).toBe(o.start.owes + total('overLimit'));
    expect(o.steps[0].says).toContain(`₹${(o.start.owes + total('overLimit') - 30000).toLocaleString('en-IN')} over`);
  });

  it('orders from the manufacturer first, because the app refuses to approve what the godown does not have', () => {
    const c = company();
    const order = c.act('createOrder', { retailerId: c.shop.id, items: [{ productId: c.soap.id, qty: 778 }] });
    expect(() => c.act('approveOrder', { id: order.id, override: true })).toThrow(/Not enough stock/); // not even with an override
  });

  it('goes from the manufacturer to the bank, then offers the real app', async () => {
    render(<OrderRun />);
    for (const s of STORIES.usual.steps) {
      await userEvent.click(screen.getByRole('button', { name: s.action }));
      expect(screen.getByText(s.stamp)).toBeTruthy();
      expect(screen.getByText(s.says)).toBeTruthy();
    }
    expect(within(screen.getByText('In your bank').parentElement!).getByText('₹11,340')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Try the real app' }).getAttribute('href')).toBe('/demo');
    await userEvent.click(screen.getByRole('button', { name: 'Try a shop over its limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Approve order' }));
    expect(screen.getByText('Held')).toBeTruthy();
  });
});

describe('homepage: the two vehicles', () => {
  it('count goods and money when they arrive, not when they leave, and ignore a hurried second tap', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.useFakeTimers();
    try {
      render(<OrderRun />);
      const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
      const arrive = () => act(() => void vi.advanceTimersByTime(1700));
      press('Order 200 from Godrej');
      expect(screen.getByText('PO-0118')).toBeTruthy();
      expect(screen.getByText('Dispatched')).toBeTruthy();
      press('On the way…');
      expect(screen.queryByText('Received')).toBeNull();
      arrive();
      expect(screen.getByText('Received')).toBeTruthy();
      press('Approve the shop’s order');
      expect(screen.getByText('ORD-2214')).toBeTruthy();
      press('Send with Ravi');
      expect(screen.getByText('On the van')).toBeTruthy();
      arrive();
      press('Mark delivered');
      press('Collect ₹11,340');
      press('Deposit in the bank');
      expect(screen.getByText('Paid')).toBeTruthy();
      expect(screen.queryByText('In the bank')).toBeNull();
      arrive();
      expect(screen.getByText('In the bank')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Try the real app' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('homepage: who sees what', () => {
  it('claims exactly what the app really shows each person', () => {
    const c = company();
    const order = c.act('createOrder', { retailerId: c.shop.id, items: [{ productId: c.soap.id, qty: 61 }] }, c.who.sales);
    c.act('approveOrder', { id: order.id });
    c.act('assignDelivery', { id: order.id, staffId: c.who.delivery });
    c.act('markDelivered', { id: order.id }, c.who.delivery);
    c.act('recordPayment', { retailerId: c.shop.id, amount: 5000_11, mode: 'cash' }, c.who.delivery);

    const bill = 61 * 14003;
    // How each line of the homepage's slip would show up in what the server sends.
    const inside: Record<string, (json: string, view: any) => boolean> = {
      shop: (_j, v) => [...(v.deliveries || []), ...(v.ordersBooked || []), ...(v.pendingDeposits || []), ...(v.orders || [])].some((x: any) => x.retailerId === c.shop.id) || (v.retailers || []).some((r: any) => 'outstanding' in r),
      goods: (_j, v) => [...(v.deliveries || []), ...(v.ordersBooked || []), ...(v.orders || [])].some((o: any) => o.items.some((i: any) => i.qty === 61)),
      bill: (j) => j.includes(`:${bill}`),
      cost: (_j, v) => (v.orders || []).some((o: any) => o.items.some((i: any) => i.cost === 11207)),
      profit: (_j, v) => Boolean(v.pnl),
      cash: (j) => j.includes(':500011'),
      owes: (j) => j.includes(`:${bill - 5000_11}`),
      limit: (j) => j.includes(':8012300'),
      stock: (j) => j.includes(`:${777 - 61}`),
    };
    for (const role of Object.keys(WHO_SEES) as DemoRole[]) {
      const view = c.see(role);
      const json = JSON.stringify(view);
      const really = Object.keys(inside).filter((line) => inside[line](json, view));
      expect([...WHO_SEES[role]].sort(), role).toEqual(really.sort());
    }
  });

  it('inks out the rest, and opens the demo as the chosen person', async () => {
    render(<WhoSeesWhat />);
    expect(screen.queryAllByText('hidden')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /Godown labour/ }));
    expect(screen.getAllByText('hidden')).toHaveLength(8);
    expect(screen.getByRole('link', { name: 'Open the app as Manjunath' }).getAttribute('href')).toBe('/demo?as=labour');
    const people = sampleCompany(NOW).accounts;
    for (const role of Object.keys(WHO_SEES)) expect(people.some((a) => a.role === role || a.staffCategory === role), role).toBe(true); // everybody here works in the demo
  });
});

describe('stamps inside the app', () => {
  it('stamps the actions that change an order or money, with the right details', () => {
    const c = company();
    const order = c.act('createOrder', { retailerId: c.shop.id, items: [{ productId: c.soap.id, qty: 10 }] });
    expect(order.slip).toBeNull(); // a request is not stamped yet
    expect(c.act('approveOrder', { id: order.id }).slip).toEqual({ stamp: 'Approved', tone: 'good', title: 'ORD-0001', detail: 'Krishna Stores, ₹1,400' });
    expect(c.act('assignDelivery', { id: order.id, staffId: c.who.delivery }).slip).toMatchObject({ stamp: 'On the van', detail: 'Krishna Stores', note: 'Ravi has been notified' });
    expect(c.act('markDelivered', { id: order.id }, c.who.delivery).slip).toMatchObject({ stamp: 'Delivered', title: 'ORD-0001', detail: 'Krishna Stores' });
    const paid = c.act('recordPayment', { retailerId: c.shop.id, amount: 140030, mode: 'upi', reference: 'x' }, c.who.collection);
    expect(paid.slip).toMatchObject({ stamp: 'Received', title: '₹1,400', detail: 'Krishna Stores, UPI', note: 'The shop gets a receipt' });
    const cash = c.act('recordPayment', { retailerId: c.shop.id, amount: 90000, mode: 'cash' }, c.who.collection);
    expect(c.act('depositPayments', { paymentIds: [cash.id], reference: 'SBI 12' }, c.who.banking).slip).toMatchObject({ stamp: 'In the bank', title: '₹900', detail: '1 payment, SBI 12' });
    expect(c.act('checkIn', {}, c.who.labour).slip).toMatchObject({ stamp: 'Present', title: 'Manju' });
    expect(c.act('addExpense', { category: 'Tea', amount: 100 }).slip).toBeNull();
  });

  it('follows a purchase order from the manufacturer to the godown', () => {
    const c = company();
    const po = c.act('createPurchaseOrder', { manufacturerId: c.godrej.id, warehouseId: c.wh.id, items: [{ productId: c.soap.id, qty: 20 }] });
    expect(c.act('updatePurchaseOrder', { id: po.id, status: 'accepted' }, c.who.manufacturer).slip).toMatchObject({ stamp: 'Accepted', title: po.number, detail: 'The distributor has been notified' });
    expect(c.act('updatePurchaseOrder', { id: po.id, status: 'dispatched' }, c.who.manufacturer).slip).toMatchObject({ stamp: 'Dispatched' });
    // The godown stops seeing it once it is received, but the slip still knows its number.
    expect(c.act('updatePurchaseOrder', { id: po.id, status: 'received' }, c.who.labour).slip).toMatchObject({ stamp: 'Received', title: po.number, detail: 'Added to stock' });
  });
});
