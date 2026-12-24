import React, { useState } from 'react';
import { ArrowLeftRight, Boxes, Edit3, PackagePlus, Plus, Warehouse as WarehouseIcon } from 'lucide-react';
import { Badge, Bar, Card, Empty, Field, fmtDateTime, Modal, PageHeader, rupees, Tabs, toPaise } from '../ui';
import { useOwner } from './OwnerConsole';
import { LocationField } from '../LocationField';

type ProductRow = ReturnType<typeof useOwner>['view']['products'][number];
type WarehouseRow = ReturnType<typeof useOwner>['view']['warehouses'][number];

export const InventoryPage: React.FC = () => {
  const { view } = useOwner();
  const [tab, setTab] = useState<'products' | 'godowns' | 'moves'>(view.warehouses.length === 0 ? 'godowns' : 'products');
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null);
  const [whEdit, setWhEdit] = useState<WarehouseRow | 'new' | null>(null);
  const [stockIn, setStockIn] = useState<string | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [q, setQ] = useState('');
  const mfr = (id: string | null) => view.manufacturers.find((m) => m.id === id)?.name || '—';
  const products = view.products.filter((p) => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader
        title="Products & godowns"
        subtitle="What you sell, what it costs you, where it is kept and how much space is left."
        actions={
          <>
            <button className="ws-btn" onClick={() => setTransfer(true)} disabled={view.warehouses.length < 2}>
              <ArrowLeftRight size={15} /> Transfer
            </button>
            <button className="ws-btn" onClick={() => setStockIn('')} disabled={!view.products.length || !view.warehouses.length}>
              <PackagePlus size={15} /> Stock in
            </button>
            <button className="ws-btn ws-btn-primary" onClick={() => (tab === 'godowns' ? setWhEdit('new') : setEditing('new'))}>
              <Plus size={15} /> {tab === 'godowns' ? 'Add godown' : 'Add product'}
            </button>
          </>
        }
      />
      <Card>
        <div className="px-3 pt-1 flex flex-wrap items-center justify-between gap-2">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'products', label: 'Products', count: view.products.length },
              { id: 'godowns', label: 'Godowns', count: view.warehouses.length },
              { id: 'moves', label: 'Stock movements' },
            ]}
          />
          {tab === 'products' && <input className="ws-input my-2" style={{ maxWidth: 240, height: 32 }} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />}
        </div>

        {tab === 'products' &&
          (view.products.length === 0 ? (
            <Empty icon={<Boxes size={18} />} title="No products yet" body="Add each item you sell with its selling price and your cost. Staff never see these prices." action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => setEditing('new')}>Add product</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Manufacturer</th>
                    <th className="ws-num">Sell</th>
                    <th className="ws-num">Cost</th>
                    <th className="ws-num">Margin</th>
                    <th className="ws-num">In stock</th>
                    <th>By godown</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const margin = p.sellingPrice ? Math.round(((p.sellingPrice - p.costPrice) / p.sellingPrice) * 1000) / 10 : 0;
                    const low = p.reorderLevel > 0 && p.stock <= p.reorderLevel;
                    return (
                      <tr key={p.id} className={p.active ? '' : 'opacity-50'}>
                        <td className="c-main">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-[11.5px] ws-muted mono">{p.sku} · {p.unit} · GST {p.gstRate}%</div>
                        </td>
                        <td className="c-line text-[12.5px]">{mfr(p.manufacturerId)}</td>
                        <td data-l="Sell" className="ws-num">{rupees(p.sellingPrice, true)}</td>
                        <td data-l="Cost" className="ws-num ws-muted">{rupees(p.costPrice, true)}</td>
                        <td data-l="Margin" className={`ws-num ${margin < 5 ? 'text-[var(--red)]' : ''}`}>{margin}%</td>
                        <td data-l="In stock" className="c-side ws-num">
                          <span className="font-medium">{p.stock.toLocaleString('en-IN')}</span>
                          {low && <div><Badge tone="warn">Low · reorder {p.reorderLevel}</Badge></div>}
                        </td>
                        <td className="c-line text-[12px] ws-muted">
                          {p.byWarehouse.map((s) => `${view.warehouses.find((w) => w.id === s.warehouseId)?.name}: ${s.qty}`).join(' · ') || '—'}
                        </td>
                        <td className="c-acts text-right whitespace-nowrap space-x-1">
                          <button className="ws-btn ws-btn-sm" onClick={() => setStockIn(p.id)} disabled={!view.warehouses.length}>Stock in</button>
                          <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                            <Edit3 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

        {tab === 'godowns' &&
          (view.warehouses.length === 0 ? (
            <Empty icon={<WarehouseIcon size={18} />} title="Add your first godown" body="Give it a name, a location, and the most units it can hold. ChannelPro warns before it overflows." action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => setWhEdit('new')}>Add godown</button>} />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
              {view.warehouses.map((w) => {
                const pct = Math.round((w.used / w.capacity) * 100);
                return (
                  <div key={w.id} className="ws-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold">{w.name}</div>
                        <div className="text-[12px] ws-muted">{w.location || 'No location'}</div>
                      </div>
                      <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => setWhEdit(w)} aria-label={`Edit ${w.name}`}>
                        <Edit3 size={13} />
                      </button>
                    </div>
                    <Bar value={w.used} max={w.capacity} />
                    <div className="flex justify-between text-[12.5px]">
                      <span>
                        <b>{w.used.toLocaleString('en-IN')}</b> of {w.capacity.toLocaleString('en-IN')} units
                      </span>
                      <span className={pct >= 95 ? 'text-[var(--red)]' : pct >= 80 ? 'text-[var(--amber)]' : 'ws-muted'}>{pct}% full</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'moves' &&
          (view.stockMoves.length === 0 ? (
            <Empty title="No stock movements yet" />
          ) : (
            <div className="overflow-x-auto max-h-[560px]">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Product</th>
                    <th>Godown</th>
                    <th className="ws-num">Change</th>
                    <th>Reason</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {view.stockMoves.map((m) => (
                    <tr key={m.id}>
                      <td className="text-[12px] whitespace-nowrap">{fmtDateTime(m.at)}</td>
                      <td className="c-main">{view.products.find((p) => p.id === m.productId)?.name}</td>
                      <td className="text-[12.5px]">{view.warehouses.find((w) => w.id === m.warehouseId)?.name}</td>
                      <td className={`c-side ws-num font-medium ${m.delta < 0 ? 'text-[var(--red)]' : 'text-[var(--green)]'}`}>{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                      <td className="text-[12.5px] ws-muted">{m.reason}</td>
                      <td data-l="by" className="text-[12.5px]">{m.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </Card>

      {editing && <ProductModal product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {whEdit && <WarehouseModal warehouse={whEdit === 'new' ? null : whEdit} onClose={() => setWhEdit(null)} />}
      {stockIn !== null && <StockInModal productId={stockIn} onClose={() => setStockIn(null)} />}
      {transfer && <TransferModal onClose={() => setTransfer(false)} />}
    </div>
  );
};

export const ProductModal: React.FC<{ product: ProductRow | null; onClose: () => void }> = ({ product, onClose }) => {
  const { view, run } = useOwner();
  const [f, setF] = useState({
    sku: product?.sku || '',
    name: product?.name || '',
    unit: product?.unit || 'Pcs',
    sellingPrice: product ? String(product.sellingPrice / 100) : '',
    costPrice: product ? String(product.costPrice / 100) : '',
    manufacturerId: product?.manufacturerId || view.manufacturers[0]?.id || '',
    reorderLevel: product ? String(product.reorderLevel) : '',
    gstRate: String(product?.gstRate ?? 18),
    hsn: product?.hsn || '',
    active: product?.active ?? true,
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const sell = toPaise(f.sellingPrice || '0');
  const cost = toPaise(f.costPrice || '0');
  const save = async () => {
    const ok = await run(
      'saveProduct',
      { ...f, id: product?.id, sellingPrice: sell, costPrice: cost, reorderLevel: f.reorderLevel || 0, gstRate: Number(f.gstRate) },
      `${f.name} saved`
    );
    if (ok) onClose();
  };
  return (
    <Modal title={product ? `Edit ${product.name}` : 'Add product'} onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={() => void save()}>Save product</button>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Product name" className="col-span-2">
          <input className="ws-input" value={f.name} onChange={set('name')} autoFocus />
        </Field>
        <Field label="Code / SKU">
          <input className="ws-input mono uppercase" value={f.sku} onChange={set('sku')} placeholder="RICE-5KG" />
        </Field>
        <Field label="Unit">
          <input className="ws-input" value={f.unit} onChange={set('unit')} placeholder="Pcs, Box, Bag…" />
        </Field>
        <Field label="Selling price to shops (₹)">
          <input className="ws-input" inputMode="decimal" value={f.sellingPrice} onChange={set('sellingPrice')} />
        </Field>
        <Field label="Your cost price (₹)" hint={sell > 0 ? `Margin ${Math.round(((sell - cost) / sell) * 1000) / 10}% · ${rupees(sell - cost, true)} per ${f.unit || 'unit'}` : undefined}>
          <input className="ws-input" inputMode="decimal" value={f.costPrice} onChange={set('costPrice')} />
        </Field>
        <Field label="Manufacturer" className="col-span-2">
          <select className="ws-input" value={f.manufacturerId} onChange={set('manufacturerId')}>
            <option value="">Not set</option>
            {view.manufacturers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reorder when stock falls to">
          <input className="ws-input" inputMode="numeric" value={f.reorderLevel} onChange={set('reorderLevel')} placeholder="0 = never warn" />
        </Field>
        <Field label="GST rate">
          <select className="ws-input" value={f.gstRate} onChange={set('gstRate')}>
            {[0, 5, 12, 18, 28].map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </select>
        </Field>
        <Field label="HSN code (optional)">
          <input className="ws-input mono" value={f.hsn} onChange={set('hsn')} />
        </Field>
        {product && (
          <label className="flex items-center gap-2 text-[13px] self-end pb-2">
            <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> On sale
          </label>
        )}
      </div>
    </Modal>
  );
};

export const WarehouseModal: React.FC<{ warehouse: WarehouseRow | null; onClose: () => void }> = ({ warehouse, onClose }) => {
  const { run } = useOwner();
  const [f, setF] = useState({ name: warehouse?.name || '', location: warehouse?.location || '', capacity: warehouse ? String(warehouse.capacity) : '' });
  const [at, setAt] = useState({ lat: warehouse?.lat ?? null, lng: warehouse?.lng ?? null });
  const save = async () => {
    if (await run('saveWarehouse', { ...f, ...at, id: warehouse?.id, capacity: Number(f.capacity) }, `${f.name} saved`)) onClose();
  };
  return (
    <Modal title={warehouse ? `Edit ${warehouse.name}` : 'Add godown'} onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={() => void save()}>Save godown</button>}>
      <Field label="Name">
        <input className="ws-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Main Godown" autoFocus />
      </Field>
      <Field label="Location">
        <input className="ws-input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Area, city" />
      </Field>
      <Field label="Maximum capacity (units)" hint="The most items it can hold. ChannelPro blocks stock-in that would overflow it.">
        <input className="ws-input" inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} />
      </Field>
      <LocationField value={at} onChange={setAt} hint="Delivery routes start from here." />
    </Modal>
  );
};

export const StockInModal: React.FC<{ productId: string; onClose: () => void }> = ({ productId, onClose }) => {
  const { view, run } = useOwner();
  const [f, setF] = useState({ productId: productId || view.products[0]?.id || '', warehouseId: view.warehouses[0]?.id || '', qty: '', reason: 'Opening stock' });
  const w = view.warehouses.find((x) => x.id === f.warehouseId);
  const save = async () => {
    if (await run('stockIn', { ...f, qty: Number(f.qty) }, 'Stock added')) onClose();
  };
  return (
    <Modal title="Stock in" onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={() => void save()}>Add stock</button>}>
      <Field label="Product">
        <select className="ws-input" value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}>
          {view.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.stock} now)
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Godown" hint={w ? `${(w.capacity - w.used).toLocaleString('en-IN')} units free` : undefined}>
          <select className="ws-input" value={f.warehouseId} onChange={(e) => setF({ ...f, warehouseId: e.target.value })}>
            {view.warehouses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <input className="ws-input" inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} autoFocus />
        </Field>
      </div>
      <Field label="Reason">
        <input className="ws-input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
      </Field>
    </Modal>
  );
};

/** What is filled in already when the form opens. */
export type TransferStart = { productId?: string; fromId?: string; toId?: string; qty?: number };
export const TransferModal: React.FC<{ start?: TransferStart; onClose: () => void }> = ({ start, onClose }) => {
  const { view, run } = useOwner();
  const [f, setF] = useState({ productId: start?.productId || view.products[0]?.id || '', fromId: start?.fromId || view.warehouses[0]?.id || '', toId: start?.toId || view.warehouses[1]?.id || '', qty: start?.qty ? String(start.qty) : '' });
  const have = view.products.find((p) => p.id === f.productId)?.byWarehouse.find((s) => s.warehouseId === f.fromId)?.qty || 0;
  return (
    <Modal
      title="Move stock between godowns"
      onClose={onClose}
      footer={
        <button className="ws-btn ws-btn-primary" onClick={async () => (await run('transferStock', { ...f, qty: Number(f.qty) }, 'Stock moved')) && onClose()}>
          Move stock
        </button>
      }
    >
      <Field label="Product">
        <select className="ws-input" value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}>
          {view.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" hint={`${have} available`}>
          <select className="ws-input" value={f.fromId} onChange={(e) => setF({ ...f, fromId: e.target.value })}>
            {view.warehouses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="To">
          <select className="ws-input" value={f.toId} onChange={(e) => setF({ ...f, toId: e.target.value })}>
            {view.warehouses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Quantity">
        <input className="ws-input" inputMode="numeric" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
      </Field>
    </Modal>
  );
};
