import type { OwnerView } from './api';
import { applyWsChanges, runWsCommand, viewFor, type WsCommand, type WsData } from './engine';

/**
 * The server is far away, so its answer takes about a second. The owner sees nearly everything there is, and
 * the rules are here as well. So the screen shows at once what a change will do, and the server's answer then
 * takes the place of that. If the server says no, the screen goes back.
 */

/** They change something that is there already. New things get their name from the server, so those wait for it. */
const AT_ONCE: WsCommand[] = [
  'approveOrder', 'cancelOrder', 'assignDelivery', 'dispatchRoutes', 'markDelivered', 'updatePurchaseOrder', 'depositPayments', 'stockIn', 'adjustStock', 'transferStock', 'updateTask', 'readNotifications',
];

/** A change that was sent and not answered yet. */
export interface Sent {
  n: number;
  at: string;
  name: WsCommand;
  body: unknown;
}

const dataOf = (v: OwnerView): WsData => ({
  tenant: v.tenant,
  accounts: v.accounts.map((a) => ({ ...a, secretHash: '' })),
  warehouses: v.warehouses,
  manufacturers: v.manufacturers,
  products: v.products,
  stock: v.products.flatMap((p) => p.byWarehouse),
  stockMoves: v.stockMoves,
  retailers: v.retailers,
  orders: v.orders,
  invoices: v.invoices,
  payments: v.payments,
  purchaseOrders: v.purchaseOrders,
  tasks: v.tasks,
  attendance: v.attendance,
  reports: v.reports,
  notifications: v.notifications,
  expenses: v.expenses,
  activity: v.dashboard.activity,
  paymentLinks: v.paymentLinks,
  messages: v.messages,
  settings: v.settings,
});

/** What the owner will see after this change. Throws what the rules say against it. */
export function foresee(view: OwnerView, { n, at, name, body }: Sent): OwnerView {
  const data = dataOf(view);
  const actor = data.accounts.find((a) => a.id === view.me.id)!;
  let made = 0;
  const { changes } = runWsCommand(name, data, { now: at, actor, newId: (p) => `${p}_soon_${n}_${++made}`, hashSecret: () => '', newPin: () => '' }, body);
  return { ...(viewFor(applyWsChanges(data, changes), actor, at) as OwnerView), hasRecoveryCode: view.hasRecoveryCode };
}

/** Can the screen show this before the server has answered? */
export function isForeseen(view: OwnerView, sent: Sent): boolean {
  if (!AT_ONCE.includes(sent.name)) return false;
  try {
    foresee(view, sent);
    return true;
  } catch {
    return false; // the rules are against it, as far as we know here: the server decides
  }
}

/** The server's last word, and on top of it everything it has not answered yet. */
export const withSent = (view: OwnerView, sent: Sent[]): OwnerView =>
  sent.reduce((v, s) => {
    try {
      return foresee(v, s);
    } catch {
      return v; // it is in there already
    }
  }, view);
