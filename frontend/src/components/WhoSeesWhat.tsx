import React, { useState } from 'react';
import { Banknote, Factory, HardHat, Landmark, ShoppingBag, Store, Truck, UserCog } from 'lucide-react';
import { Stamp } from './Stamp';

export type DemoRole = 'owner' | 'labour' | 'delivery' | 'sales' | 'collection' | 'banking' | 'retailer' | 'manufacturer';
type Line = 'shop' | 'goods' | 'bill' | 'cost' | 'profit' | 'owes' | 'limit' | 'cash' | 'stock';

const LINES: [Line, string, string][] = [
  ['shop', 'Shop', 'Sri Krishna Stores, Chickpet'],
  ['goods', 'Goods', '60 Cinthol Soap, 12 Dabur Honey'],
  ['bill', 'Bill', '₹11,340'],
  ['cost', 'What it cost you', '₹9,072'],
  ['profit', 'Your profit', '₹2,268'],
  ['cash', 'Collected by Ravi', '₹5,000 cash'],
  ['owes', 'Shop still owes', '₹6,340'],
  ['limit', 'Shop’s credit limit', '₹80,000'],
  ['stock', 'Soap left in the godown', '160 packs'],
];

/** What each login really receives from the server. A test compares this with the app's own rules (viewFor). */
export const WHO_SEES: Record<DemoRole, Line[]> = {
  owner: ['shop', 'goods', 'bill', 'cost', 'profit', 'cash', 'owes', 'limit', 'stock'],
  labour: ['stock'],
  delivery: ['shop', 'goods', 'cash', 'owes', 'stock'],
  sales: ['shop', 'goods', 'owes', 'stock'],
  collection: ['shop', 'owes', 'stock'],
  banking: ['shop', 'cash', 'stock'],
  retailer: ['shop', 'goods', 'bill', 'cash', 'owes', 'limit'],
  manufacturer: ['stock'],
};

const PEOPLE: { role: DemoRole; icon: React.ReactNode; who: string; name: string; does: string }[] = [
  { role: 'owner', icon: <UserCog size={17} />, who: 'Owner', name: 'Ganesh', does: 'Sees everything: orders, stock, every rupee, profit, attendance and the team’s reports.' },
  { role: 'delivery', icon: <Truck size={17} />, who: 'Delivery agent', name: 'Ravi', does: 'Gets today’s deliveries with address, map and call buttons, and records payment on the spot.' },
  { role: 'sales', icon: <ShoppingBag size={17} />, who: 'Salesperson', name: 'Priya', does: 'Books orders for shops and adds new shops on the route, without seeing prices.' },
  { role: 'collection', icon: <Banknote size={17} />, who: 'Collection agent', name: 'Imran', does: 'Sees which shops owe money and how much, and records cash, UPI and cheques with receipts.' },
  { role: 'banking', icon: <Landmark size={17} />, who: 'Banking', name: 'Suresh', does: 'Sees cash and cheques still with staff, and records each deposit with its slip number.' },
  { role: 'labour', icon: <HardHat size={17} />, who: 'Godown labour', name: 'Manjunath', does: 'Gets the day’s tasks, corrects stock counts and receives goods from manufacturers.' },
  { role: 'retailer', icon: <Store size={17} />, who: 'Retail shop', name: 'Sri Krishna Stores', does: 'Orders from your catalogue, tracks the delivery and sees its own bills and payments.' },
  { role: 'manufacturer', icon: <Factory size={17} />, who: 'Manufacturer', name: 'Godrej', does: 'Accepts and dispatches your purchase orders, and sees the stock of its own products with you.' },
];

/** One order, as each person sees it: what is not theirs to know is inked out. */
export const WhoSeesWhat: React.FC<{ onOpenAs: (role: DemoRole) => void }> = ({ onOpenAs }) => {
  const [role, setRole] = useState<DemoRole>('owner');
  const person = PEOPLE.find((p) => p.role === role)!;
  const sees = WHO_SEES[role];
  return (
    <div className="who-sees grid lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] gap-5 lg:gap-10 items-start">
      <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible -mx-4 px-4 sm:-mx-8 sm:px-8 lg:mx-0 lg:px-0 pt-1 pb-2 lg:py-0 snap-x" role="group" aria-label="See the order as">
        {PEOPLE.map((p) => {
          const on = p.role === role;
          return (
            <button
              key={p.role}
              type="button"
              aria-pressed={on}
              onClick={(e) => {
                setRole(p.role);
                e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
              }}
              className={`snap-start shrink-0 flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-left border transition-colors ${on ? 'bg-[var(--ink)] text-[var(--paper)] border-[var(--ink)]' : 'border-[var(--line)] bg-[var(--paper)] hover:border-[var(--line-strong)]'}`}
            >
              <span className={on ? '' : 'text-[var(--slate)]'}>{p.icon}</span>
              <span className="whitespace-nowrap">
                <span className="block text-[14px] font-medium leading-tight">{p.who}</span>
                <span className="hidden lg:block text-[12px] opacity-70 leading-tight mt-0.5">{p.name}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div>
        <div className="relative rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-[var(--line)]">
            <span className="font-semibold text-[15px]">{role === 'owner' ? 'As you see it' : `As ${person.name} sees it`}</span>
            <span className="mono text-[12.5px] text-[var(--ink-soft)]">ORD-2214</span>
          </div>
          <dl className="px-4 sm:px-6 py-1.5 m-0">
            {LINES.map(([line, label, value], i) => {
              const hidden = !sees.includes(line);
              return (
                <div key={line} className="flex items-center justify-between gap-4 py-2.5 border-b border-[var(--line)] last:border-b-0 text-[14px]">
                  <dt className="text-[var(--ink-soft)]">{label}</dt>
                  <dd className="m-0 text-right font-medium tabular-nums relative">
                    <span aria-hidden={hidden}>{value}</span>
                    <span aria-hidden="true" className={`inked ${hidden ? 'is-hidden' : ''}`} style={{ transitionDelay: `${i * 22}ms` }} />
                    {hidden && <span className="sr-only">hidden</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
          <span className="absolute left-1/2 -translate-x-1/2 top-[84px] hidden sm:block pointer-events-none">
            <Stamp size={19}>Delivered</Stamp>
          </span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 mt-4">
          <p className="text-[14px] text-[var(--ink-soft)] leading-relaxed m-0 flex-1" aria-live="polite">{person.does}</p>
          <button type="button" onClick={() => onOpenAs(role)} className="ws-btn ws-btn-lg shrink-0">
            {role === 'owner' ? 'Open the app as the owner' : `Open the app as ${person.name}`}
          </button>
        </div>
      </div>
    </div>
  );
};
