import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ApiError, wsApi, type ProductForecast } from '../workspace/api';
import { type Account, applyWsChanges, emptyWsData, runWsCommand, type Tenant, viewFor, type WsCommand, type WsData } from '../workspace/engine';
import { parseLocation } from '../workspace/LocationField';
import { describe as describeEntry } from '../workspace/owner/HistoryPage';
import { mapsLink } from '../workspace/owner/RoutesPage';
import { OwnerConsole } from '../workspace/owner/OwnerConsole';
import { RetailerApp } from '../workspace/RetailerApp';
import { StaffApp } from '../workspace/StaffApp';
import { toPaise, WsContext } from '../workspace/ui';

afterEach(cleanup);
const NOW = '2026-12-21T06:00:00.000Z';

/** A small real workspace, built by the same rules the server uses. */
function shopFloor() {
  const tenant: Tenant = { id: 't', code: 'TEST-1', companyName: 'Test Traders', ownerName: 'Owner', phone: '9876500000', city: 'Mysuru', state: '', gstin: null, plan: 'growth', status: 'active', trialEndsAt: '2030-01-01', isDemo: false, createdAt: NOW };
  const owner: Account = { id: 'o', tenantId: 't', role: 'owner', name: 'Owner', email: 'o@x.in', phone: null, secretHash: '', staffCategory: null, refId: null, active: true, createdAt: NOW };
  let data: WsData = emptyWsData(tenant, owner);
  let n = 0;
  const act = (name: WsCommand, input: object, who = 'o'): any => {
    const r = runWsCommand(name, data, { now: NOW, actor: data.accounts.find((a) => a.id === who)!, newId: (p) => `${p}${++n}`, hashSecret: () => 'h', newPin: () => '123456' }, input);
    data = applyWsChanges(data, r.changes);
    return r.result;
  };
  const wh = act('saveWarehouse', { name: 'Main', capacity: 1000, lat: 13, lng: 77.5 });
  const m = act('saveManufacturer', { name: 'Godrej' });
  const p = act('saveProduct', { sku: 'S', name: 'Cinthol Soap', sellingPrice: 14000, costPrice: 11200, manufacturerId: m.id });
  act('stockIn', { productId: p.id, warehouseId: wh.id, qty: 100 });
  const shop = act('saveRetailer', { shopName: 'Krishna Stores', phone: '9876500011', lat: 12.97, lng: 77.57 });
  const login = act('grantLogin', { role: 'retailer', refId: shop.id }).account;
  const van = act('addStaff', { name: 'Ravi', category: 'delivery', phone: '9876500012' }).account;
  const o = act('createOrder', { retailerId: shop.id, items: [{ productId: p.id, qty: 5 }] });
  act('approveOrder', { id: o.id });
  return { act, get: () => data, set: (d: WsData) => { data = d; }, p, shop, login, van, order: o };
}
const show = (data: WsData, who: string, ui: React.ReactElement, extra: object = {}) => {
  const ctx = { view: viewFor(data, data.accounts.find((a) => a.id === who)!, NOW), run: vi.fn(async () => ({})), attempt: vi.fn(), toast: vi.fn(), refresh: vi.fn(async () => {}), logout: vi.fn(), ...extra };
  render(<WsContext.Provider value={ctx as never}>{ui}</WsContext.Provider>);
  return ctx;
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('talking to the server', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }));
  afterEach(() => vi.useRealTimers());

  it('retries a change on a bad connection with the same key, so nothing is booked twice', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(reply(200, { result: { id: 1 }, view: {} }));
    vi.stubGlobal('fetch', f);
    await expect(wsApi.action('recordPayment', { amount: 1 })).resolves.toMatchObject({ result: { id: 1 } });
    const keys = f.mock.calls.map((c) => c[1].headers['Idempotency-Key']);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });
  it('does not repeat a change the server refused', async () => {
    const f = vi.fn(async () => reply(409, { error: 'Not enough stock' }));
    vi.stubGlobal('fetch', f);
    await expect(wsApi.action('approveOrder', {})).rejects.toEqual(new ApiError(409, 'Not enough stock'));
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('small helpers', () => {
  it('reads locations people paste', () => {
    expect(parseLocation('12.9716, 77.5946')).toEqual({ lat: 12.9716, lng: 77.5946 });
    expect(parseLocation('https://www.google.com/maps/place/X/@12.90,77.50,17z/data=!3m1!4b1!4m6!8m2!3d12.9716!4d77.5946')).toEqual({ lat: 12.9716, lng: 77.5946 });
    expect(parseLocation('https://maps.google.com/?q=12.97%2C77.59')).toEqual({ lat: 12.97, lng: 77.59 });
    for (const bad of ['', 'Jayanagar', '99.1, 77', 'https://maps.app.goo.gl/abc', '100%']) expect(parseLocation(bad)).toBeNull();
  });
  it('turns typed rupees into paise', () => {
    expect(toPaise('₹1,250.50')).toBe(125050);
  });
  it('explains a history entry in words, without internal ids', () => {
    const e = { seq: 1, at: NOW, actorName: 'A', actorRole: 'owner', action: 'saveProduct', detail: { changes: [{ what: 'products/x', fields: { sellingPrice: [14000, 15000], manufacturerId: ['a', 'b'] } }] } };
    expect(describeEntry(e)).toEqual(['Selling price ₹140 → ₹150']);
  });
  it('gives Google Maps no more stops than it accepts', () => {
    const stops = Array.from({ length: 14 }, (_, i) => ({ orderId: String(i), number: '', shopName: '', area: '', lat: i, lng: i, units: 1 }));
    const url = new URL(mapsLink({ depot: { name: '', lat: 1, lng: 2 }, routes: [{ staffId: 'a', staffName: '', km: 1, units: 1, stops }], totalKm: 1, unplannedKm: 1, unassigned: [], missingLocation: [] }, 0));
    expect(url.searchParams.get('waypoints')!.split('|')).toHaveLength(9);
  });
});

describe('screens', () => {
  it('shows a way back instead of a blank page when something breaks', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', f);
    const Bomb = () => { throw new Error('boom'); };
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toContain('Your data is safe');
    expect(f).toHaveBeenCalled();
  });

  it('offers a shop "Pay now" only when its distributor takes online payments', async () => {
    const w = shopFloor();
    show(w.get(), w.login.id, <RetailerApp />);
    await userEvent.click(screen.getAllByRole('button', { name: /Bills/ })[0]);
    expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull();
    cleanup();
    show({ ...w.get(), settings: [{ id: 'online_pay', enabled: true }] }, w.login.id, <RetailerApp />);
    await userEvent.click(screen.getAllByRole('button', { name: /Bills/ })[0]);
    expect(screen.getByRole('button', { name: 'Pay INV-0001' })).toBeTruthy();
  });

  it('shows the delivery agent their stops in route order', async () => {
    const w = shopFloor();
    w.act('dispatchRoutes', { routes: [{ staffId: w.van.id, orderIds: [w.order.id] }] });
    show(w.get(), w.van.id, <StaffApp />);
    await userEvent.click(screen.getAllByRole('button', { name: /deliver/i })[0]);
    expect(screen.getByText('Stop 1')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Map/ }).getAttribute('href')).toContain('12.97,77.57');
  });

  it('lets the owner read a forecast and send the suggested purchase order', async () => {
    const w = shopFloor();
    const row: ProductForecast = { productId: w.p.id, history: [40, 42, 45], forecast: [46, 46, 46, 46], low: [30, 30, 30, 30], high: [60, 60, 60, 60], model: 'Exponential smoothing', errorPct: 18, naiveErrorPct: 25, confidence: 'good', weeksOfHistory: 20, dailyDemand: 6.6, daysOfCover: 3, safetyStock: 12, reorderPoint: 60, suggestedQty: 80, reason: 'Because.' };
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { products: [row], overall: { errorPct: 18, naiveErrorPct: 25, backtests: 40 }, weeks: 20 })));
    vi.stubGlobal('scrollTo', vi.fn());
    const ctx = show(w.get(), 'o', <OwnerConsole onExit={() => {}} />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Forecast & reorder' })[0]);
    await waitFor(() => screen.getByLabelText('Order quantity of Cinthol Soap'), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: /Send purchase orders/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    await waitFor(() => expect(ctx.run).toHaveBeenCalledWith('createPurchaseOrder', expect.objectContaining({ items: [{ productId: w.p.id, qty: 80 }] }), expect.anything()));
  });
});
