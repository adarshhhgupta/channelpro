import { describe, expect, it } from 'vitest';
import { foresee, isForeseen, type Sent, withSent } from '../workspace/ahead';
import type { OwnerView } from '../workspace/api';
import { applyWsChanges, runWsCommand, viewFor, type WsCommand, type WsData } from '../workspace/engine';
import { SAMPLE_OWNER, sampleCompany } from '../workspace/sample';

/** The server's side: the same rules, on everything there is, with names of its own. */
function server(data: WsData, { n, at, name, body }: Sent): WsData {
  let made = 0;
  const actor = data.accounts.find((a) => a.id === SAMPLE_OWNER)!;
  return applyWsChanges(data, runWsCommand(name, data, { now: at, actor, newId: (p) => `${p}_soon_${n}_${++made}`, hashSecret: () => 'x', newPin: () => '1' }, body).changes);
}
const see = (data: WsData, at: string) => viewFor(data, data.accounts.find((a) => a.id === SAMPLE_OWNER)!, at) as OwnerView;

const some = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
/** Something the owner could do now, sensible or not. */
function anything(v: OwnerView, random: () => number): [WsCommand, unknown] {
  const one = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const product = one(v.products)?.id;
  const [a, b] = [one(v.warehouses)?.id, one(v.warehouses)?.id];
  return one<[WsCommand, unknown]>([
    ['approveOrder', { id: one(v.orders)?.id, override: random() < 0.5 }],
    ['approveOrder', { id: one(v.orders.filter((o) => o.status === 'placed'))?.id, override: true }],
    ['cancelOrder', { id: one(v.orders)?.id }],
    ['assignDelivery', { id: one(v.orders.filter((o) => o.status === 'approved'))?.id, staffId: one(v.accounts)?.id }],
    ['dispatchRoutes', { routes: [{ staffId: one(v.accounts.filter((x) => x.staffCategory === 'delivery'))?.id, orderIds: v.orders.filter((o) => o.status === 'approved').map((o) => o.id) }] }],
    ['markDelivered', { id: one(v.orders.filter((o) => o.status === 'out_for_delivery'))?.id }],
    ['updatePurchaseOrder', { id: one(v.purchaseOrders)?.id, status: one(['received', 'cancelled', 'dispatched']) }],
    ['depositPayments', { paymentIds: v.payments.filter((p) => p.status === 'with_staff' && random() < 0.7).map((p) => p.id), reference: 'SBI 1' }],
    ['stockIn', { productId: product, warehouseId: a, qty: Math.ceil(random() * 90), reason: 'Found' }],
    ['transferStock', { productId: product, fromId: a, toId: b, qty: Math.ceil(random() * 90) }],
    ['updateTask', { id: one(v.tasks)?.id, status: one(['in_progress', 'done']) }],
    ['readNotifications', {}],
  ]);
}

describe('showing a change before the server has answered', () => {
  it('shows exactly what the server will answer, whatever the owner does', () => {
    let [done, refused] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const random = some(seed);
      const from = Date.parse('2026-12-24T06:00:00Z');
      let data = sampleCompany(new Date(from).toISOString());
      for (let n = 0; n < 60; n++) {
        const at = new Date(from + n * 60_000).toISOString();
        const now = see(data, at);
        const [name, body] = anything(now, random);
        const sent: Sent = { n, at, name, body };
        let next: WsData | null = null;
        try {
          next = server(data, sent);
        } catch {
          /* the rules are against it */
        }
        expect(isForeseen(now, sent), `${name} ${JSON.stringify(body)}`).toBe(next !== null);
        if (!next) {
          refused++;
          continue;
        }
        expect(foresee(now, sent)).toEqual(see(next, at));
        data = next;
        done++;
      }
    }
    expect(done).toBeGreaterThan(300);
    expect(refused).toBeGreaterThan(30);
  });

  it('keeps what was not answered yet on the screen when an earlier answer comes, and does nothing twice', () => {
    const at = '2026-12-24T06:00:00.000Z';
    const data = sampleCompany(at);
    const before = see(data, at);
    const [x, y] = before.orders.filter((o) => o.status === 'placed' && isForeseen(before, { n: 0, at, name: 'approveOrder', body: { id: o.id, override: true } }));
    const sent: Sent[] = [x, y].map((o, n) => ({ n, at, name: 'approveOrder', body: { id: o.id, override: true } }));
    const status = (v: OwnerView) => [x, y].map((o) => v.orders.find((p) => p.id === o.id)!.status);
    expect(status(before)).toEqual(['placed', 'placed']);
    expect(status(withSent(before, sent))).toEqual(['approved', 'approved']);
    const first = see(server(data, sent[0]), at); // the answer to the first one does not know the second yet
    expect(status(withSent(first, [sent[1]]))).toEqual(['approved', 'approved']);
    // The answer can also come before the change is taken off the list: it is in there already, and stays there once.
    expect(withSent(first, [sent[0]])).toEqual(first);
  });

  it('leaves new things to the server, which gives them their name', () => {
    const at = '2026-12-24T06:00:00.000Z';
    const now = see(sampleCompany(at), at);
    expect(isForeseen(now, { n: 1, at, name: 'createOrder', body: { retailerId: now.retailers[0].id, items: [{ productId: now.products[0].id, qty: 1 }] } })).toBe(false);
  });
});
