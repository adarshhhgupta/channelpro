import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Boxes, FileText, Package, Plus, Search, ShoppingCart, Store, Truck, User } from 'lucide-react';
import type { OwnerView } from '../api';
import { CATEGORY_LABEL, fmtDate, rupees } from '../ui';
import type { Form } from './Forms';
import { useOwner } from './OwnerConsole';
import { type OwnerPage, PAGES } from './pages';
import type { Where } from './useYard';

/** Finds everything in the workspace, and does the everyday things: Ctrl K, two letters, Enter. */

interface Hit {
  key: string;
  group: string;
  title: string;
  text?: string;
  icon: React.ReactNode;
  /** Everything it can be found by, in small letters. */
  hay: string;
  to: Where;
}
/** What can be done from anywhere, for the search and for the "New" menu. */
export const TASKS: { title: string; text: string; words: string; to: Where; first?: boolean }[] = [
  { title: 'New order', text: 'For a shop that called or wrote', words: 'sell book', to: { form: { kind: 'order' } }, first: true },
  { title: 'Goods came in', text: 'Without a purchase order', words: 'stock add opening receive', to: { form: { kind: 'stock' } }, first: true },
  { title: 'Order stock', text: 'From a manufacturer', words: 'purchase buy reorder', to: { at: 'racks' }, first: true },
  { title: 'Deposit cash', text: 'Money your staff collected', words: 'bank money cheque', to: { at: 'bank' }, first: true },
  { title: 'New task', text: 'For somebody in your team', words: 'work assign', to: { page: 'tasks' }, first: true },
  { title: 'Move stock', text: 'From one godown to another', words: 'transfer', to: { form: { kind: 'move' } } },
  { title: 'Add a product', text: '', words: 'new item sku price', to: { form: { kind: 'product' } } },
  { title: 'Add a shop', text: '', words: 'new customer retailer', to: { form: { kind: 'retailer' } } },
  { title: 'Add a manufacturer', text: '', words: 'new supplier company', to: { form: { kind: 'manufacturer' } } },
  { title: 'Add a godown', text: '', words: 'new warehouse', to: { form: { kind: 'warehouse' } } },
  { title: 'Add staff', text: '', words: 'new employee pin login team', to: { form: { kind: 'staff' } } },
];

const form = (f: Form): Where => ({ form: f });
/** Everything that can be found, newest first where that matters. Made only when the search opens. */
function everything(view: OwnerView): Hit[] {
  const shop = new Map(view.retailers.map((r) => [r.id, r]));
  const row = (group: string, id: string, title: string, text: string, icon: React.ReactNode, to: Where, more = ''): Hit => ({ key: `${group}${id}`, group, title, text, icon, to, hay: `${title} ${text} ${more}`.toLowerCase() });
  return [
    ...TASKS.map((t) => row('Do', t.title, t.title, t.text, <Plus size={16} />, t.to, t.words)),
    ...PAGES.map((p) => row('Go to', p.id, p.label, '', p.icon, { page: p.id }, p.words)),
    ...view.retailers.map((r) => row('Shops', r.id, r.shopName, `${r.area}${r.outstanding ? `, owes ${rupees(r.outstanding)}` : ''}`, <Store size={16} />, form({ kind: 'shop', id: r.id }), `${r.ownerName} ${r.phone}`)),
    ...view.products.map((p) => row('Products', p.id, p.name, `${p.stock.toLocaleString('en-IN')} in stock, ${rupees(p.sellingPrice)}`, <Boxes size={16} />, form({ kind: 'product', id: p.id }), p.sku)),
    ...view.orders.map((o) => row('Orders', o.id, o.number, `${shop.get(o.retailerId)?.shopName ?? ''}, ${rupees(o.total)}, ${o.status.replace(/_/g, ' ')}`, <ShoppingCart size={16} />, o.status === 'placed' ? { at: 'desk', on: `order:${o.id}` } : o.status === 'approved' ? { at: 'bay', on: `order:${o.id}` } : form({ kind: 'shop', id: o.retailerId }))),
    ...view.invoices.map((i) => row('Bills', i.id, i.number, `${shop.get(i.retailerId)?.shopName ?? ''}, ${i.outstanding ? `${rupees(i.outstanding)} due ${fmtDate(i.dueDate)}` : 'paid'}`, <FileText size={16} />, form({ kind: 'shop', id: i.retailerId }))),
    ...view.accounts.filter((a) => a.role === 'staff' && a.active).map((a) => row('Team', a.id, a.name, a.staffCategory ? CATEGORY_LABEL[a.staffCategory] : '', <User size={16} />, { page: 'team' }, a.phone ?? '')),
    ...view.manufacturers.map((m) => row('Manufacturers', m.id, m.name, m.contactName, <Truck size={16} />, { page: 'purchases' }, m.phone)),
  ];
}

const PER_GROUP = 5;
/** Every word has to be found. A word that begins with what was typed comes before one that only has it inside. */
export function search(all: Hit[], typed: string): Hit[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const open = words.length ? all : all.filter((h) => h.group === 'Go to' || TASKS.some((t) => t.first && t.title === h.title));
  const found = open.flatMap((hit) => {
    let score = 0;
    const title = ` ${hit.title.toLowerCase()}`;
    for (const w of words) {
      const s = title.includes(` ${w}`) ? 4 : title.includes(w) ? 3 : hit.hay.includes(` ${w}`) ? 2 : hit.hay.includes(w) ? 1 : 0;
      if (!s) return [];
      score += s;
    }
    return [{ hit, score }];
  });
  const groups = [...new Set(found.map((f) => f.hit.group))].map((group) => {
    const mine = found.filter((f) => f.hit.group === group).sort((a, b) => b.score - a.score).slice(0, words.length ? PER_GROUP : 20);
    return { mine, best: mine[0].score };
  });
  return groups.sort((a, b) => b.best - a.best).flatMap((g) => g.mine.map((f) => f.hit));
}

export const CommandBar: React.FC<{ onClose: () => void; open: (to: Where) => void }> = ({ onClose, open }) => {
  const { view } = useOwner();
  const all = useMemo(() => everything(view), [view]);
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(0);
  const hits = useMemo(() => search(all, typed), [all, typed]);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const before = useRef(document.activeElement as HTMLElement | null);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    field.current?.focus();
    const back = before.current;
    return () => {
      document.body.style.overflow = overflow;
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [at, hits]);

  const choose = (hit?: Hit) => {
    if (!hit) return;
    onClose();
    // The dialog that may open next takes the keyboard after this one has given it back
    window.setTimeout(() => open(hit.to), 0);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by && hits.length) setAt((at + by + hits.length) % hits.length);
    else if (e.key === 'Enter' && e.target === field.current) choose(hits[at]);
    else if (e.key === 'Escape') onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return createPortal(
    <div className="find-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="find" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKey}>
        <div className="find-field">
          <Search size={18} aria-hidden="true" />
          <input
            ref={field}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setAt(0);
            }}
            placeholder="A shop, a product, an order, or what you want to do"
            role="combobox"
            aria-expanded="true"
            aria-controls="find-list"
            aria-activedescendant={hits[at] ? `find-${at}` : undefined}
            aria-label="Search"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="find-close" onClick={onClose}>Close</button>
        </div>
        <ul id="find-list" ref={list} role="listbox" aria-label="Results">
          {hits.map((h, i) => (
            <React.Fragment key={h.key}>
              {h.group !== hits[i - 1]?.group && <li role="presentation" className="menu-title">{h.group}</li>}
              <li id={`find-${i}`} role="option" aria-selected={i === at} className="find-hit" onMouseMove={() => i !== at && setAt(i)} onClick={() => choose(h)}>
                <span className="menu-icon">{h.icon}</span>
                <b>{h.title}</b>
                <span className="find-text">{h.text}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </li>
            </React.Fragment>
          ))}
          {!hits.length && (
            <li role="presentation" className="find-none">
              <Package size={18} aria-hidden="true" /> Nothing found for “{typed}”.
            </li>
          )}
        </ul>
      </div>
    </div>,
    document.body
  );
};

/** Ctrl K (or Cmd K) from anywhere, and the slash key when nobody is typing. */
export function useSearchKey(show: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]');
      const wanted = ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey);
      if (!wanted || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      show();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show]);
}
export type { OwnerPage };
