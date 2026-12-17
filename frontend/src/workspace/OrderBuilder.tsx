import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import { rupees } from './ui';

export interface BuilderProduct {
  id: string;
  name: string;
  sku: string;
  unit: string;
  price?: number;
  stock?: number;
  inStock?: boolean;
}

export interface Line {
  productId: string;
  qty: number;
}

/** Pick products and quantities. Prices appear only when the caller passes them. */
export const OrderBuilder: React.FC<{ products: BuilderProduct[]; lines: Line[]; onChange: (l: Line[]) => void; showStock?: boolean }> = ({
  products,
  lines,
  onChange,
  showStock,
}) => {
  const [q, setQ] = useState('');
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => !s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s)).slice(0, 8);
  }, [products, q]);
  const setQty = (productId: string, qty: number) => {
    if (qty <= 0) onChange(lines.filter((l) => l.productId !== productId));
    else if (lines.some((l) => l.productId === productId)) onChange(lines.map((l) => (l.productId === productId ? { ...l, qty } : l)));
    else onChange([...lines, { productId, qty }]);
  };
  const total = lines.reduce((t, l) => t + l.qty * (products.find((p) => p.id === l.productId)?.price || 0), 0);
  const hasPrices = products.some((p) => p.price !== undefined);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 ws-faint" />
        <input className="ws-input pl-9" placeholder="Search product or code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
      </div>
      <ul className="ws-card divide-y divide-[var(--line)] max-h-[260px] overflow-y-auto">
        {found.length === 0 && <li className="p-4 text-[13px] ws-muted">No product matches.</li>}
        {found.map((p) => {
          const qty = lines.find((l) => l.productId === p.id)?.qty || 0;
          return (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] font-medium truncate">{p.name}</div>
                <div className="text-[11.5px] ws-muted">
                  {p.sku} · {p.unit}
                  {p.price !== undefined && ` · ${rupees(p.price)}`}
                  {showStock && p.stock !== undefined && ` · ${p.stock} in stock`}
                  {p.inStock === false && ' · out of stock'}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="ws-btn ws-btn-sm px-2" onClick={() => setQty(p.id, qty - 1)} disabled={qty === 0} aria-label={`Less ${p.name}`}>
                  <Minus size={13} />
                </button>
                <input
                  className="ws-input text-center px-1"
                  style={{ width: 56, height: 30 }}
                  inputMode="numeric"
                  value={qty || ''}
                  placeholder="0"
                  onChange={(e) => setQty(p.id, Math.max(0, Math.floor(Number(e.target.value.replace(/\D/g, '')) || 0)))}
                  aria-label={`Quantity of ${p.name}`}
                />
                <button type="button" className="ws-btn ws-btn-sm px-2" onClick={() => setQty(p.id, qty + 1)} aria-label={`More ${p.name}`}>
                  <Plus size={13} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {lines.length > 0 && (
        <div className="rounded-lg bg-[var(--panel-2)] border border-[var(--line)] p-3 space-y-1.5">
          <div className="text-[11.5px] ws-muted font-medium">In this order</div>
          {lines.map((l) => {
            const p = products.find((x) => x.id === l.productId);
            return (
              <div key={l.productId} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="truncate">
                  {p?.name} × {l.qty}
                </span>
                <span className="flex items-center gap-2">
                  {p?.price !== undefined && <span className="tabular-nums">{rupees(p.price * l.qty)}</span>}
                  <button type="button" className="ws-faint hover:text-[var(--red)]" onClick={() => setQty(l.productId, 0)} aria-label={`Remove ${p?.name}`}>
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
            );
          })}
          {hasPrices && (
            <div className="flex justify-between pt-1.5 border-t border-[var(--line)] font-semibold text-[13.5px]">
              <span>Total</span>
              <span className="tabular-nums">{rupees(total)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
