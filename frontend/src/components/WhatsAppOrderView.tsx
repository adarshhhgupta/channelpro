import React, { useEffect, useState } from 'react';
import { MessageSquare, Wand2, ShoppingCart, AlertCircle } from 'lucide-react';
import { useDistributor } from '../context/DistributorContext';
import { api } from '../lib/api';
import { parseOrderMessage, ParsedOrderLine } from '../lib/insights.engine';

interface EditableLine extends ParsedOrderLine {
  key: number;
}

export const WhatsAppOrderView: React.FC<{ asRetailer: boolean }> = ({ asRetailer }) => {
  const { products, retailers, dataMode, showToast, placeOrder, refreshFromBackend } = useDistributor();
  const [retailerId, setRetailerId] = useState<string>(retailers[0]?.id || '');
  const [text, setText] = useState('');
  const [lines, setLines] = useState<EditableLine[]>([]);
  const [parsing, setParsing] = useState(false);

  useEffect(() => {
    if (!retailers.some((r) => r.id === retailerId)) setRetailerId(retailers[0]?.id || '');
  }, [retailers, retailerId]);

  const samples = [
    products.length >= 3
      ? `Bhai ${products[0].name.split(' ').slice(0, 2).join(' ')} 20 pcs, 2 dozen ${products[1].name.split(' ')[0]} aur ${products[2].name.split(' ')[0]} x15 bhejo kal tak`
      : '',
    products.length >= 2
      ? `Hi sir, need fifty ${products[products.length - 1].name.split(' ')[0].toLowerCase()}\n10 ${products[0].name.split(' ')[0].toLowerCase()}\n5 boxes dettol`
      : '',
  ].filter(Boolean);

  const parse = async () => {
    if (!text.trim()) return;
    setParsing(true);
    try {
      const result =
        dataMode === 'live'
          ? await api.parseOrderMessage(text)
          : parseOrderMessage(text, products.map((p) => ({ sku: p.sku, name: p.name })));
      setLines(result.lines.map((l, i) => ({ ...l, key: i })));
      if (result.lines.length === 0) showToast('No order lines found in that message');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not read the message');
    } finally {
      setParsing(false);
    }
  };

  const update = (key: number, patch: Partial<EditableLine>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const ready = lines.filter((l) => l.sku && l.quantity && l.quantity > 0);
  const total = ready.reduce((s, l) => s + (products.find((p) => p.sku === l.sku)?.price || 0) * (l.quantity || 0), 0);

  const submit = async () => {
    if (ready.length === 0) return;
    const items = ready.map((l) => ({ sku: l.sku as string, quantity: l.quantity as number }));
    if (dataMode === 'live') {
      try {
        const res = await api.placeMultiOrder(retailerId, items);
        showToast(`${res.order.id} placed from WhatsApp message (${res.order.status.toUpperCase()})`);
        await refreshFromBackend();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Order failed');
        return;
      }
    } else {
      // The demo store holds one SKU per order, so each line becomes its own order.
      items.forEach((it) => placeOrder(retailerId, it.sku, it.quantity));
    }
    setLines([]);
    setText('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="display font-semibold text-lg">{asRetailer ? 'Order by Message' : 'WhatsApp Order Inbox'}</h2>
        <p className="mono text-xs text-slate-500">
          Paste a chat message — English, Hindi or Hinglish — and it becomes a draft order you can check before placing.
          WhatsApp delivery itself is simulated.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm inline-flex items-center gap-2">
              <MessageSquare size={14} /> Incoming message
            </span>
          </div>
          <div className="p-4 space-y-3">
            {!asRetailer && (
              <label className="block">
                <span className="mono text-[10px] uppercase text-slate-500">From retailer</span>
                <select
                  value={retailerId}
                  onChange={(e) => setRetailerId(e.target.value)}
                  className="mt-1 w-full border border-[var(--line)] rounded-sm px-2 py-1.5 text-xs bg-white"
                >
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.mode})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              placeholder="e.g. Bhai 20 soap, 2 dozen honey aur 50 ORS bhejo"
              className="w-full border border-[var(--line)] rounded-sm p-2.5 text-xs bg-[#E7F6E7]/40 focus:outline-none focus:ring-1 focus:ring-[var(--slate)]"
              aria-label="WhatsApp message text"
            />
            <div className="flex flex-wrap gap-2">
              {samples.map((s, i) => (
                <button
                  key={i}
                  onClick={() => setText(s)}
                  className="px-2 py-1 border border-dashed border-[var(--line)] rounded-sm mono text-[10.5px] text-slate-600 hover:bg-slate-50"
                >
                  Sample {i + 1}
                </button>
              ))}
            </div>
            <button
              onClick={() => void parse()}
              disabled={parsing || !text.trim()}
              className="w-full px-3 py-2 bg-[var(--ink)] text-white rounded-sm mono text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <Wand2 size={12} /> {parsing ? 'Reading…' : 'Read message'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm">Draft order</span>
            <span className="mono text-xs text-slate-500">
              {ready.length}/{lines.length} lines ready
            </span>
          </div>
          {lines.length === 0 ? (
            <div className="p-10 text-center mono text-xs text-slate-400">Parsed lines appear here.</div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {lines.map((l) => {
                const lowConfidence = l.sku !== null && l.confidence < 0.75;
                return (
                  <div key={l.key} className="p-3.5 space-y-2">
                    <div className="mono text-[10.5px] text-slate-500 flex items-center gap-1.5">
                      “{l.raw}”
                      {(!l.sku || lowConfidence) && (
                        <span className="inline-flex items-center gap-1 text-[#B45309]">
                          <AlertCircle size={11} /> {l.sku ? 'check match' : 'no match'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={l.sku || ''}
                        onChange={(e) => update(l.key, { sku: e.target.value || null, confidence: 1 })}
                        className={`flex-1 border rounded-sm px-2 py-1.5 text-xs bg-white ${l.sku ? 'border-[var(--line)]' : 'border-[#FBBF24]'}`}
                        aria-label="Product"
                      >
                        <option value="">— choose product or skip —</option>
                        {products.map((p) => (
                          <option key={p.sku} value={p.sku}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={l.quantity ?? ''}
                        placeholder="qty"
                        onChange={(e) => update(l.key, { quantity: e.target.value ? Number(e.target.value) : null })}
                        className={`w-24 border rounded-sm px-2 py-1.5 mono text-xs ${l.quantity ? 'border-[var(--line)]' : 'border-[#FBBF24]'}`}
                        aria-label="Quantity"
                      />
                    </div>
                  </div>
                );
              })}
              <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FCFCFA]">
                <div className="mono text-xs">
                  Est. total <span className="font-bold">₹{total.toLocaleString('en-IN')}</span>
                  <span className="text-slate-500"> · payment check runs on submit</span>
                </div>
                <button
                  onClick={() => void submit()}
                  disabled={ready.length === 0}
                  className="px-3 py-2 bg-emerald-700 text-white rounded-sm mono text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <ShoppingCart size={12} /> Place order
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
