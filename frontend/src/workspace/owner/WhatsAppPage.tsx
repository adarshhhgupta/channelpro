import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { smartApi } from '../api';
import { Line, OrderBuilder } from '../OrderBuilder';
import { Badge, Card, Empty, Field, fmtDateTime, Modal, PageHeader } from '../ui';
import { useOwner } from './OwnerConsole';

type Msg = ReturnType<typeof useOwner>['view']['messages'][number];
const STATUS = {
  ordered: { tone: 'good', label: 'Order made' },
  needs_review: { tone: 'warn', label: 'Please check' },
  unknown_sender: { tone: 'warn', label: 'Unknown number' },
  handled: { tone: 'plain', label: 'Done' },
} as const;

export const WhatsAppPage: React.FC<{ goSettings: () => void }> = ({ goSettings }) => {
  const { view, run } = useOwner();
  const [edit, setEdit] = useState<{ message: Msg | null } | null>(null);
  const connected = view.settings.some((s) => s.id === 'whatsapp' && s.enabled);
  return (
    <div>
      <PageHeader title="WhatsApp orders" subtitle="Turn shop messages into orders. You still approve every order before stock moves." actions={<button className="ws-btn ws-btn-primary" onClick={() => setEdit({ message: null })}>Paste a message</button>} />
      {!connected && (
        <div className="ws-card p-4 mb-4 flex flex-wrap items-center gap-3 text-[13px]">
          <span className="flex-1 min-w-[220px]">WhatsApp is not connected yet. You can paste messages by hand, or connect your business number and they arrive here by themselves.</span>
          <button className="ws-btn ws-btn-sm" onClick={goSettings}>Connect WhatsApp</button>
        </div>
      )}
      <Card>
        {view.messages.length === 0 ? (
          <Empty icon={<MessageCircle size={18} />} title="No messages yet" body={'Shops can write the way they always do: "10 cinthol soap aur 5 honey bhejo".'} />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {view.messages.map((m) => {
              const s = STATUS[m.status];
              const order = view.orders.find((o) => o.id === m.orderId);
              return (
                <li key={m.id} className="px-4 py-3.5">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="font-medium">{view.retailers.find((r) => r.id === m.retailerId)?.shopName || `+${m.from}`}</span>
                    <Badge tone={s.tone}>{s.label}</Badge>
                    {order && <span className="mono text-[12px] ws-muted">{order.number}</span>}
                    <span className="ml-auto text-[12px] ws-muted">{fmtDateTime(m.at)}</span>
                  </div>
                  <p className="text-[13.5px] mt-1.5 whitespace-pre-line">{m.text}</p>
                  {m.note && <p className="text-[12px] text-[var(--amber)] mt-1">{m.note}</p>}
                  {(m.status === 'needs_review' || m.status === 'unknown_sender') && (
                    <div className="flex gap-2 mt-2">
                      <button className="ws-btn ws-btn-sm" onClick={() => setEdit({ message: m })}>{order ? 'Add another order' : 'Make an order'}</button>
                      <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => void run('resolveMessage', { id: m.id }, 'Marked as done')}>Mark as done</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {edit && <MessageOrder message={edit.message} onClose={() => setEdit(null)} />}
    </div>
  );
};

const MessageOrder: React.FC<{ message: Msg | null; onClose: () => void }> = ({ message, onClose }) => {
  const { view, run, toast } = useOwner();
  const [text, setText] = useState(message?.text || '');
  const [retailerId, setRetailer] = useState(message?.retailerId || '');
  const [lines, setLines] = useState<Line[] | null>(null);
  const [unclear, setUnclear] = useState<string[]>([]);
  const read = async () => {
    try {
      const r = await smartApi.parseMessage(text);
      setLines(r.items);
      setUnclear(r.unclear);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not read the message', true);
    }
  };
  const save = async () => {
    const o = await run<{ id: string; number: string }>('createOrder', { retailerId, items: lines, note: `WhatsApp: ${text}`.slice(0, 240) }, (x) => `Order ${x.number} is ready for approval`);
    if (!o) return;
    if (message) await run('resolveMessage', { id: message.id, orderId: o.id });
    onClose();
  };
  return (
    <Modal title="Order from a message" onClose={onClose} footer={lines ? <button className="ws-btn ws-btn-primary" disabled={!retailerId || !lines.length} onClick={() => void save()}>Create order</button> : <button className="ws-btn ws-btn-primary" disabled={!text.trim()} onClick={() => void read()}>Read message</button>}>
      <Field label="Shop">
        <select className="ws-input" value={retailerId} onChange={(e) => setRetailer(e.target.value)}>
          <option value="">Choose the shop</option>
          {view.retailers.map((r) => <option key={r.id} value={r.id}>{r.shopName}</option>)}
        </select>
      </Field>
      <Field label="Message">
        <textarea className="ws-input" rows={3} value={text} onChange={(e) => { setText(e.target.value); setLines(null); }} placeholder="10 cinthol soap, 5 dabur honey" />
      </Field>
      {unclear.length > 0 && lines && <p className="text-[12.5px] text-[var(--amber)]" role="alert">Not understood: {unclear.join('; ')}. Add these by hand.</p>}
      {lines && <OrderBuilder products={view.products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit, price: p.sellingPrice, stock: p.stock }))} lines={lines} onChange={setLines} showStock />}
    </Modal>
  );
};
