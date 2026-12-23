import React from 'react';
import { Stamp, type StampTone } from '../components/Stamp';
import type { WsCommand, WsView } from './engine';
import { fmtTime, rupees } from './ui';

/** The paper a stamp lands on: what was done, to what, for how much. */
export interface Slip {
  stamp: string;
  tone?: StampTone;
  title: string;
  detail: string;
  /** What else happened because of it. */
  note?: string;
}

/** Actions that would get a stamp on paper too. Everything else keeps the plain message. */
export function slipFor(name: WsCommand, input: unknown, before: WsView, after: WsView): Slip | null {
  const body = (input || {}) as Record<string, any>;
  const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(', ');
  const shopName = (id?: string) => ('retailers' in after ? after.retailers.find((r) => r.id === id)?.shopName : undefined);

  switch (name) {
    case 'approveOrder': {
      const o = after.role === 'owner' ? after.orders.find((x) => x.id === body.id) : undefined;
      return o ? { stamp: 'Approved', tone: body.override ? 'warn' : 'good', title: o.number, detail: line(shopName(o.retailerId), rupees(o.total)) } : null;
    }
    case 'assignDelivery': {
      if (after.role !== 'owner') return null;
      const o = after.orders.find((x) => x.id === body.id);
      const driver = after.accounts.find((a) => a.id === body.staffId);
      return o ? { stamp: 'On the van', tone: 'info', title: o.number, detail: line(shopName(o.retailerId)), note: driver && `${driver.name.split(' ')[0]} has been notified` } : null;
    }
    case 'markDelivered': {
      const o = after.role === 'owner' ? after.orders.find((x) => x.id === body.id) : after.role === 'staff' ? after.deliveries.find((x) => x.id === body.id) : undefined;
      return o ? { stamp: 'Delivered', title: o.number, detail: line(shopName(o.retailerId)) } : null;
    }
    case 'recordPayment':
      return { stamp: 'Received', title: rupees(Number(body.amount)), detail: line(shopName(body.retailerId), body.mode === 'upi' ? 'UPI' : body.mode), note: after.role === 'owner' ? 'Set against the oldest bills' : 'The shop gets a receipt' };
    case 'depositPayments': {
      const ids = new Set<string>(body.paymentIds || []);
      const list = before.role === 'owner' ? before.payments : before.role === 'staff' ? before.pendingDeposits : [];
      const total = list.filter((p) => ids.has(p.id)).reduce((t, p) => t + p.amount, 0);
      return { stamp: 'In the bank', title: rupees(total), detail: line(`${ids.size} ${ids.size === 1 ? 'payment' : 'payments'}`, body.reference) };
    }
    case 'updatePurchaseOrder': {
      const stamp = ({ accepted: 'Accepted', dispatched: 'Dispatched', received: 'Received' } as Record<string, string>)[body.status];
      const number = (v: WsView) =>
        v.role === 'staff' ? v.purchaseOrdersToReceive.find((p) => p.id === body.id)?.number : 'purchaseOrders' in v ? v.purchaseOrders.find((p) => p.id === body.id)?.number : undefined;
      const title = number(after) || number(before); // staff no longer see an order once it is received
      return stamp && title ? { stamp, tone: body.status === 'dispatched' ? 'info' : 'good', title, detail: body.status === 'received' ? 'Added to stock' : 'The distributor has been notified' } : null;
    }
    case 'checkIn': {
      const today = after.role === 'staff' ? after.attendance.find((a) => a.date === after.today) : undefined;
      return today ? { stamp: 'Present', title: after.me.name, detail: `In at ${fmtTime(today.checkIn)}` } : null;
    }
    default:
      return null;
  }
}

export const StampedSlip: React.FC<{ slip: Slip; message: string }> = ({ slip, message }) => (
  <div className="ws-slip" role="status" aria-live="polite">
    <div className="min-w-0">
      <div className="font-semibold text-[15px] tabular-nums truncate">{slip.title}</div>
      {[slip.detail, slip.note].map((text) => text && <div key={text} className="text-[12.5px] ws-muted truncate">{text}</div>)}
      {/* The stamp says it to everybody who can see it */}
      <span className="sr-only">{message}</span>
    </div>
    <span aria-hidden="true">
      <Stamp tone={slip.tone} landing size={17}>
        {slip.stamp}
      </Stamp>
    </span>
  </div>
);
