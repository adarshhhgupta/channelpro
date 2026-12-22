import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { AskReply, smartApi } from '../api';
import { Card, PageHeader } from '../ui';
import { Loading } from './useReport';

const EXAMPLES = ['What is low on stock?', 'Which shops owe money?', 'Who checked in today?', 'What should I reorder?', 'Top 5 shops by sales this month'];
const SOURCE = { live: 'From your live data', sql: 'From a query on your data', policy: 'From the policy documents', assistant: 'Written by the AI assistant. Check important facts.' };

export const AskPage: React.FC = () => {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<{ q: string; reply?: AskReply; error?: string }[]>([]);
  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setBusy(true);
    setQ('');
    try {
      const reply = await smartApi.ask(question);
      setItems((l) => [{ q: question, reply }, ...l]);
    } catch (e) {
      setItems((l) => [{ q: question, error: e instanceof Error ? e.message : 'Something went wrong' }, ...l]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 max-w-3xl">
      <PageHeader title="Ask a question" subtitle="Ask about stock, dues, staff, sales or your policies, in English or Hinglish." />
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <input className="ws-input" style={{ height: 44 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. kiska paisa baki hai" aria-label="Your question" maxLength={1000} />
        <button className="ws-btn ws-btn-primary ws-btn-lg" disabled={busy || !q.trim()} aria-label="Ask"><Send size={16} /></button>
      </form>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((x) => <button key={x} className="ws-btn ws-btn-sm" disabled={busy} onClick={() => void ask(x)}>{x}</button>)}
      </div>
      {busy && <Loading text="Looking…" />}
      {items.map((it, i) => (
        <Card key={items.length - i} title={it.q}>
          <div className="p-4 text-[13.5px] whitespace-pre-line">{it.error ? <span className="text-[var(--red)]">{it.error}</span> : it.reply?.answer}</div>
          {it.reply?.rows && it.reply.rows.length > 0 && (
            <div className="overflow-x-auto border-t border-[var(--line)]">
              <table className="ws-table">
                <thead><tr>{it.reply.columns?.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{it.reply.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {it.reply && <div className="px-4 py-2.5 text-[11.5px] ws-muted border-t border-[var(--line)]">{it.reply.citations?.length ? `From ${it.reply.citations.map((c) => `${c.source}, ${c.section}`).join('; ')}` : it.reply.via === 'policy' ? 'Answered without paid AI' : SOURCE[it.reply.via]}</div>}
        </Card>
      ))}
    </div>
  );
};
