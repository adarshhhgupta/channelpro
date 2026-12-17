import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { billwiseReport, PaymentMode, Voucher } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import {
  btnCls,
  btnPrimaryCls,
  DemoBanner,
  ErrorNote,
  Field,
  fmtDate,
  inputCls,
  inr,
  Loading,
  Masters,
  PageHeader,
  Panel,
  rupeesToPaiseInput,
  todayIst,
  VoucherDrawer,
} from './BooksUi';

type Billwise = ReturnType<typeof billwiseReport>;
type Tab = 'receipt' | 'payment' | 'journal' | 'creditNote' | 'debitNote' | 'stock';

const TABS: { id: Tab; label: string; key: string }[] = [
  { id: 'receipt', label: 'Receipt', key: 'F6' },
  { id: 'payment', label: 'Payment', key: 'F5' },
  { id: 'journal', label: 'Journal', key: 'F7' },
  { id: 'creditNote', label: 'Credit Note', key: 'Ctrl+F8' },
  { id: 'debitNote', label: 'Debit Note', key: 'Ctrl+F9' },
  { id: 'stock', label: 'Stock Journal', key: 'Alt+F7' },
];

export const VoucherEntryView: React.FC<{ initialTab?: Tab; onlyStock?: boolean }> = ({ initialTab = 'receipt', onlyStock = false }) => {
  const [tab, setTab] = useState<Tab>(onlyStock ? 'stock' : initialTab);
  const tabs = onlyStock ? TABS.filter((t) => t.id === 'stock') : TABS;
  const [last, setLast] = useState<Voucher | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const masters = useBooksReport<Masters>('masters');

  // Tally's voucher keys. F5 normally reloads the page, so it is taken over only on this screen.
  useEffect(() => {
    if (onlyStock) return;
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Tab | undefined> = {
        F5: !e.ctrlKey && !e.altKey ? 'payment' : undefined,
        F6: !e.ctrlKey && !e.altKey ? 'receipt' : undefined,
        F7: e.altKey ? 'stock' : !e.ctrlKey ? 'journal' : undefined,
        F8: e.ctrlKey ? 'creditNote' : undefined,
        F9: e.ctrlKey ? 'debitNote' : undefined,
      };
      const next = map[e.key];
      if (next) {
        e.preventDefault();
        setTab(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onlyStock]);

  const done = (v: Voucher | null) => {
    if (v) setLast(v);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={onlyStock ? 'Stock Journal' : 'Voucher Entry'}
        subtitle={onlyStock ? 'Move stock between godowns or write off damaged and expired stock. Ctrl+Enter saves.' : 'Keyboard-first, like Tally: press F6 for a receipt, F5 payment, F7 journal. Ctrl+Enter saves.'}
      />
      <DemoBanner />
      <div className="flex flex-wrap gap-1 border-b border-[var(--line)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs border-b-2 -mb-px ${tab === t.id ? 'border-[var(--ink)] font-semibold' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
          >
            {t.label} <span className="mono text-[10px] text-slate-400 ml-1">{t.key}</span>
          </button>
        ))}
      </div>

      <ErrorNote error={masters.error} onRetry={() => void masters.reload()} />
      {!masters.data ? (
        <Loading what="masters" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8">
            {tab === 'receipt' && <ReceiptForm m={masters.data} onDone={done} />}
            {tab === 'payment' && <PaymentForm m={masters.data} onDone={done} />}
            {tab === 'journal' && <JournalForm m={masters.data} onDone={done} />}
            {tab === 'creditNote' && <NoteForm kind="credit" m={masters.data} onDone={done} />}
            {tab === 'debitNote' && <NoteForm kind="debit" m={masters.data} onDone={done} />}
            {tab === 'stock' && <StockForm m={masters.data} onDone={done} />}
          </div>
          <div className="lg:col-span-4 space-y-4">
            {last && (
              <Panel title="Saved" right={last.number}>
                <div className="p-4 space-y-2 text-xs">
                  <div>
                    {last.narration} <span className="mono font-semibold">{inr(last.amount)}</span>
                  </div>
                  <button onClick={() => setOpen(last.id)} className={btnCls}>
                    Open voucher
                  </button>
                </div>
              </Panel>
            )}
            {!onlyStock && (
            <Panel title="How each voucher posts">
              <div className="p-4 text-[11px] text-slate-600 space-y-2 leading-relaxed">
                <p><b>Receipt:</b> Bank/Cash/UPI Dr, Party Cr, settled against bills.</p>
                <p><b>Payment:</b> Supplier or expense Dr, Bank/Cash Cr.</p>
                <p><b>Credit note:</b> Sales Returns + Output GST Dr, Party Cr.</p>
                <p><b>Debit note:</b> Supplier Dr, Purchase Returns + Input GST Cr.</p>
                <p><b>Stock journal:</b> moves stock between godowns, or writes off damage as Loss by Damage Dr, Purchases Cr.</p>
                <p className="text-slate-400">Sales and purchases are posted automatically from invoices and goods receipts.</p>
              </div>
            </Panel>
            )}
          </div>
        </div>
      )}
      <VoucherDrawer voucherId={open} onClose={() => setOpen(null)} />
    </div>
  );
};

/** Ctrl+Enter submits, like Tally's Ctrl+A accept. */
const FormShell: React.FC<{ title: string; onSubmit: () => void; busy: boolean; submitLabel: string; children: React.ReactNode }> = ({
  title,
  onSubmit,
  busy,
  submitLabel,
  children,
}) => (
  <Panel title={title}>
    <form
      className="p-4 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          onSubmit();
        }
      }}
    >
      {children}
      <div className="flex justify-end">
        <button type="submit" disabled={busy} className={btnPrimaryCls}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  </Panel>
);

const ModeSelect: React.FC<{ value: PaymentMode; onChange: (m: PaymentMode) => void }> = ({ value, onChange }) => (
  <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as PaymentMode)}>
    <option value="bank">Bank (NEFT/RTGS/cheque)</option>
    <option value="upi">UPI</option>
    <option value="cash">Cash</option>
  </select>
);

/* ------------------------------- Receipt -------------------------------- */

const ReceiptForm: React.FC<{ m: Masters; onDone: (v: Voucher | null) => void }> = ({ m, onDone }) => {
  const { client, run } = useBooks();
  const [retailerId, setRetailerId] = useState(m.parties[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('bank');
  const [date, setDate] = useState(todayIst());
  const [ref, setRef] = useState('');
  const [auto, setAuto] = useState(true);
  const [bills, setBills] = useState<Billwise['parties'][number] | null>(null);
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const loadBills = async () => {
    try {
      const r = await client.report<Billwise>('billwise', { retailerId });
      setBills(r.parties[0] || null);
    } catch {
      setBills(null);
    }
  };
  useEffect(() => {
    setAlloc({});
    void loadBills();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retailerId]);

  const amountPaise = amount ? rupeesToPaiseInput(amount) : 0;
  const manualTotal = Object.values(alloc).reduce((s, v) => s + (v ? rupeesToPaiseInput(v) : 0), 0);
  const autoPreview = useMemo(() => {
    let left = amountPaise;
    return (bills?.bills || []).map((b) => {
      const take = Math.max(0, Math.min(left, b.outstanding));
      left -= take;
      return { invoiceId: b.invoiceId, amount: take };
    });
  }, [bills, amountPaise]);
  const onAccount = auto ? amountPaise - autoPreview.reduce((s, a) => s + a.amount, 0) : amountPaise - manualTotal;

  const submit = async () => {
    if (!amountPaise || amountPaise <= 0) return;
    setBusy(true);
    const allocations = auto
      ? null
      : Object.entries(alloc)
          .map(([invoiceId, v]) => ({ invoiceId, amount: v ? rupeesToPaiseInput(v) : 0 }))
          .filter((a) => a.amount > 0);
    const v = await run<Voucher>(
      'receipt',
      { retailerId, amount: amountPaise, mode, date, allocations: auto ? null : allocations, bankRef: ref.trim() || undefined },
      (r) => `Receipt ${r.number} saved`
    );
    setBusy(false);
    if (v) {
      setAmount('');
      setRef('');
      setAlloc({});
      void loadBills();
    }
    onDone(v);
  };

  return (
    <FormShell title="Receipt (F6)" onSubmit={() => void submit()} busy={busy} submitLabel="Save receipt">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Received from">
          <select className={inputCls} value={retailerId} onChange={(e) => setRetailerId(e.target.value)}>
            {m.parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount (₹)">
          <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus />
        </Field>
        <Field label="Mode">
          <ModeSelect value={mode} onChange={setMode} />
        </Field>
        <Field label="Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Bank / UPI reference" hint="Optional. Stops the same transfer being recorded twice.">
          <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="UTR / cheque no." />
        </Field>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="mono text-[10px] uppercase tracking-wider text-slate-500">Bill-wise details</span>
          <label className="mono text-[11px] flex items-center gap-1.5">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto (oldest bill first)
          </label>
        </div>
        {(!bills || bills.bills.length === 0) && <div className="mono text-[11px] text-slate-400">No open bills: the whole amount goes on account as an advance.</div>}
        {bills && bills.bills.length > 0 && (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] mono text-[10px] uppercase text-slate-500">
                <th className="py-1.5 text-left">Bill</th>
                <th className="py-1.5 text-left">Due</th>
                <th className="py-1.5 text-right">Outstanding</th>
                <th className="py-1.5 text-right w-32">Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {bills.bills.map((b) => {
                const preview = autoPreview.find((a) => a.invoiceId === b.invoiceId)?.amount || 0;
                return (
                  <tr key={b.invoiceId}>
                    <td className="py-1.5 mono">{b.invoiceId}</td>
                    <td className={`py-1.5 ${b.daysPastDue > 0 ? 'text-rose-700' : ''}`}>
                      {fmtDate(b.dueDate)}
                      {b.daysPastDue > 0 ? ` · ${b.daysPastDue}d late` : ''}
                    </td>
                    <td className="py-1.5 text-right mono">{inr(b.outstanding)}</td>
                    <td className="py-1.5 text-right">
                      {auto ? (
                        <span className="mono">{preview ? inr(preview) : '—'}</span>
                      ) : (
                        <input
                          className={`${inputCls} text-right`}
                          inputMode="decimal"
                          value={alloc[b.invoiceId] || ''}
                          onChange={(e) => setAlloc({ ...alloc, [b.invoiceId]: e.target.value })}
                          placeholder="0"
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className={`mono text-[11px] ${onAccount < 0 ? 'text-rose-700' : 'text-slate-600'}`}>
          {onAccount < 0 ? `Allocated ${inr(-onAccount)} more than the amount` : onAccount > 0 ? `${inr(onAccount)} will sit on account (advance)` : amountPaise ? 'Fully allocated' : ''}
        </div>
      </div>
    </FormShell>
  );
};

/* ------------------------------- Payment -------------------------------- */

const PaymentForm: React.FC<{ m: Masters; onDone: (v: Voucher | null) => void }> = ({ m, onDone }) => {
  const { run } = useBooks();
  const targets = m.ledgers.filter((l) => ['Sundry Creditors', 'Direct Expenses', 'Indirect Expenses'].includes(l.group));
  const [payTo, setPayTo] = useState(targets[0]?.key || '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('bank');
  const [date, setDate] = useState(todayIst());
  const [narration, setNarration] = useState('');
  const [cc, setCc] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const v = await run<Voucher>(
      'payment',
      { payTo, amount: rupeesToPaiseInput(amount || '0'), mode, date, narration, costCentreId: cc || null },
      (r) => `Payment ${r.number} saved`
    );
    setBusy(false);
    if (v) {
      setAmount('');
      setNarration('');
    }
    onDone(v);
  };

  return (
    <FormShell title="Payment (F5)" onSubmit={() => void submit()} busy={busy} submitLabel="Save payment">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Paid to">
          <select className={inputCls} value={payTo} onChange={(e) => setPayTo(e.target.value)}>
            {['Sundry Creditors', 'Direct Expenses', 'Indirect Expenses'].map((g) => (
              <optgroup key={g} label={g}>
                {targets.filter((t) => t.group === g).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Amount (₹)">
          <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus />
        </Field>
        <Field label="Mode">
          <ModeSelect value={mode} onChange={setMode} />
        </Field>
        <Field label="Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Cost centre" hint="Optional: charge this expense to a salesman or route">
          <select className={inputCls} value={cc} onChange={(e) => setCc(e.target.value)}>
            <option value="">None</option>
            {m.costCentres.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.category})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Narration">
          <input className={inputCls} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="What was this for?" />
        </Field>
      </div>
    </FormShell>
  );
};

/* ------------------------------- Journal -------------------------------- */

interface JLine {
  ledger: string;
  dr: string;
  cr: string;
}

const JournalForm: React.FC<{ m: Masters; onDone: (v: Voucher | null) => void }> = ({ m, onDone }) => {
  const { run } = useBooks();
  const [date, setDate] = useState(todayIst());
  const [narration, setNarration] = useState('');
  const [cc, setCc] = useState('');
  const [lines, setLines] = useState<JLine[]>([
    { ledger: 'Delivery Expenses', dr: '', cr: '' },
    { ledger: 'Cash', dr: '', cr: '' },
  ]);
  const [busy, setBusy] = useState(false);
  const groups = [...new Set(m.ledgers.map((l) => l.group))];
  const dr = lines.reduce((s, l) => s + (l.dr ? rupeesToPaiseInput(l.dr) : 0), 0);
  const cr = lines.reduce((s, l) => s + (l.cr ? rupeesToPaiseInput(l.cr) : 0), 0);
  const set = (i: number, patch: Partial<JLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = async () => {
    setBusy(true);
    const v = await run<Voucher>(
      'journal',
      {
        date,
        narration,
        costCentreId: cc || null,
        entries: lines
          .filter((l) => l.dr || l.cr)
          .map((l) => ({ ledger: l.ledger, debit: l.dr ? rupeesToPaiseInput(l.dr) : 0, credit: l.cr ? rupeesToPaiseInput(l.cr) : 0 })),
      },
      (r) => `Journal ${r.number} saved`
    );
    setBusy(false);
    if (v) {
      setLines(lines.map((l) => ({ ...l, dr: '', cr: '' })));
      setNarration('');
    }
    onDone(v);
  };

  return (
    <FormShell title="Journal (F7)" onSubmit={() => void submit()} busy={busy} submitLabel="Save journal">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="mono text-[10px] uppercase text-slate-500">
            <th className="text-left py-1">Ledger</th>
            <th className="text-right py-1 w-28">Debit ₹</th>
            <th className="text-right py-1 w-28">Credit ₹</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="py-1 pr-2">
                <select className={inputCls} value={l.ledger} onChange={(e) => set(i, { ledger: e.target.value })}>
                  {groups.map((g) => (
                    <optgroup key={g} label={g}>
                      {m.ledgers.filter((x) => x.group === g).map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </td>
              <td className="py-1 pr-1">
                <input className={`${inputCls} text-right`} inputMode="decimal" value={l.dr} onChange={(e) => set(i, { dr: e.target.value, cr: '' })} />
              </td>
              <td className="py-1 pr-1">
                <input className={`${inputCls} text-right`} inputMode="decimal" value={l.cr} onChange={(e) => set(i, { cr: e.target.value, dr: '' })} />
              </td>
              <td className="py-1 text-right">
                {lines.length > 2 && (
                  <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-700" aria-label="Remove line">
                    <Trash2 size={13} />
                  </button>
                )}
              </td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-1.5">
              <button type="button" onClick={() => setLines([...lines, { ledger: 'Cash', dr: '', cr: '' }])} className={btnCls}>
                <Plus size={12} /> Line
              </button>
            </td>
            <td className="py-1.5 text-right mono">{inr(dr)}</td>
            <td className="py-1.5 text-right mono">{inr(cr)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <div className={`mono text-[11px] ${dr === cr ? 'text-emerald-700' : 'text-rose-700'}`}>
        {dr === cr ? (dr ? 'Balanced' : 'Enter amounts') : `Difference ${inr(Math.abs(dr - cr))}: debits must equal credits`}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Cost centre">
          <select className={inputCls} value={cc} onChange={(e) => setCc(e.target.value)}>
            <option value="">None</option>
            {m.costCentres.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.category})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Narration">
          <input className={inputCls} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Required" />
        </Field>
      </div>
    </FormShell>
  );
};

/* ------------------------- Credit and debit notes ------------------------ */

interface NLine {
  sku: string;
  qty: string;
  unit: string;
  rate: string;
}

const NoteForm: React.FC<{ kind: 'credit' | 'debit'; m: Masters; onDone: (v: Voucher | null) => void }> = ({ kind, m, onDone }) => {
  const { client, run } = useBooks();
  const [partyId, setPartyId] = useState(kind === 'credit' ? m.parties[0]?.id || '' : m.manufacturers[0]?.id || '');
  const [against, setAgainst] = useState('');
  const [bills, setBills] = useState<{ invoiceId: string; outstanding: number }[]>([]);
  const [date, setDate] = useState(todayIst());
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<NLine[]>([{ sku: m.items[0]?.sku || '', qty: '1', unit: '', rate: '' }]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPartyId(kind === 'credit' ? m.parties[0]?.id || '' : m.manufacturers[0]?.id || '');
  }, [kind, m]);

  useEffect(() => {
    setAgainst('');
    if (kind !== 'credit' || !partyId) return;
    client
      .report<Billwise>('billwise', { retailerId: partyId })
      .then((r) => setBills(r.parties[0]?.bills || []))
      .catch(() => setBills([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyId, kind]);

  const items = kind === 'debit' ? m.items.filter((i) => !i.manufacturerId || i.manufacturerId === partyId) : m.items;
  const set = (i: number, patch: Partial<NLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = async () => {
    setBusy(true);
    const payloadLines = lines
      .filter((l) => l.sku && Number(l.qty) > 0)
      .map((l) => ({ sku: l.sku, qty: Number(l.qty), unit: l.unit || null, rate: l.rate ? rupeesToPaiseInput(l.rate) : null }));
    const v =
      kind === 'credit'
        ? await run<Voucher>('creditNote', { retailerId: partyId, date, reason, againstInvoiceId: against || null, lines: payloadLines }, (r) => `Credit note ${r.number} saved`)
        : await run<Voucher>('debitNote', { manufacturerId: partyId, date, reason, lines: payloadLines }, (r) => `Debit note ${r.number} saved`);
    setBusy(false);
    if (v) setReason('');
    onDone(v);
  };

  return (
    <FormShell
      title={kind === 'credit' ? 'Credit Note: sales return (Ctrl+F8)' : 'Debit Note: purchase return (Ctrl+F9)'}
      onSubmit={() => void submit()}
      busy={busy}
      submitLabel={`Save ${kind} note`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label={kind === 'credit' ? 'Retailer' : 'Manufacturer'}>
          <select className={inputCls} value={partyId} onChange={(e) => setPartyId(e.target.value)}>
            {(kind === 'credit' ? m.parties : m.manufacturers).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'credit' && (
          <Field label="Against bill" hint="Reduces that bill; otherwise kept on account">
            <select className={inputCls} value={against} onChange={(e) => setAgainst(e.target.value)}>
              <option value="">On account</option>
              {bills.map((b) => (
                <option key={b.invoiceId} value={b.invoiceId}>
                  {b.invoiceId} ({inr(b.outstanding)} due)
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="mono text-[10px] uppercase text-slate-500">
            <th className="text-left py-1">Item</th>
            <th className="text-right py-1 w-20">Qty</th>
            <th className="text-left py-1 w-28">Unit</th>
            <th className="text-right py-1 w-28">{kind === 'credit' ? 'Rate incl. GST ₹' : 'Cost rate ₹'}</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const item = m.items.find((x) => x.sku === l.sku);
            return (
              <tr key={i}>
                <td className="py-1 pr-2">
                  <select className={inputCls} value={l.sku} onChange={(e) => set(i, { sku: e.target.value, unit: '' })}>
                    {items.map((x) => (
                      <option key={x.sku} value={x.sku}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-1 pr-1">
                  <input className={`${inputCls} text-right`} inputMode="numeric" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} />
                </td>
                <td className="py-1 pr-1">
                  <select className={inputCls} value={l.unit} onChange={(e) => set(i, { unit: e.target.value })}>
                    <option value="">{item?.unitOfMeasure || 'Base unit'}</option>
                    {item?.profile.altUnit && <option value={item.profile.altUnit}>{item.profile.altUnit} (= {item.profile.altConversion})</option>}
                  </select>
                </td>
                <td className="py-1 pr-1">
                  <input className={`${inputCls} text-right`} inputMode="decimal" value={l.rate} onChange={(e) => set(i, { rate: e.target.value })} placeholder="auto" />
                </td>
                <td className="py-1 text-right">
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-700" aria-label="Remove line">
                      <Trash2 size={13} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" onClick={() => setLines([...lines, { sku: items[0]?.sku || '', qty: '1', unit: '', rate: '' }])} className={btnCls}>
        <Plus size={12} /> Item
      </button>
      <Field label="Reason" hint={kind === 'credit' ? 'Blank rate uses the bill rate (or list price). GST is reversed at the item rate.' : 'Blank rate uses the cost price. Input GST is reversed.'}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Damaged in transit" />
      </Field>
    </FormShell>
  );
};

/* ---------------------------- Stock journal ----------------------------- */

const StockForm: React.FC<{ m: Masters; onDone: (v: Voucher | null) => void }> = ({ m, onDone }) => {
  const { run } = useBooks();
  const [action, setAction] = useState<'transfer' | 'write_off'>('transfer');
  const [sku, setSku] = useState(m.items[0]?.sku || '');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState('');
  const [from, setFrom] = useState(m.godowns[0]?.id || 'gd_main');
  const [to, setTo] = useState(m.godowns[1]?.id || '');
  const [date, setDate] = useState(todayIst());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const item = m.items.find((i) => i.sku === sku);

  const submit = async () => {
    setBusy(true);
    const v =
      action === 'transfer'
        ? await run<Voucher>('stockTransfer', { sku, qty: Number(qty), unit: unit || null, fromGodownId: from, toGodownId: to, date, narration: reason || undefined }, (r) => `Stock journal ${r.number} saved`)
        : await run<Voucher>('stockWriteOff', { sku, qty: Number(qty), unit: unit || null, godownId: from, date, reason }, (r) => `Write-off ${r.number} saved`);
    setBusy(false);
    if (v) setReason('');
    onDone(v);
  };

  return (
    <FormShell title="Stock Journal (Alt+F7)" onSubmit={() => void submit()} busy={busy} submitLabel={action === 'transfer' ? 'Move stock' : 'Write off'}>
      <div className="flex gap-2">
        {(['transfer', 'write_off'] as const).map((a) => (
          <button key={a} type="button" onClick={() => setAction(a)} className={`${btnCls} ${action === a ? 'bg-[var(--ink)] text-[var(--paper)]' : ''}`}>
            {a === 'transfer' ? 'Godown transfer' : 'Damage / expiry write-off'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Item">
          <select className={inputCls} value={sku} onChange={(e) => { setSku(e.target.value); setUnit(''); }}>
            {m.items.map((x) => (
              <option key={x.sku} value={x.sku}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <input className={inputCls} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="Unit">
          <select className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">{item?.unitOfMeasure || 'Base unit'}</option>
            {item?.profile.altUnit && <option value={item.profile.altUnit}>{item.profile.altUnit} (= {item.profile.altConversion})</option>}
          </select>
        </Field>
        <Field label={action === 'transfer' ? 'From godown' : 'Godown'}>
          <select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)}>
            {m.godowns.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>
        {action === 'transfer' && (
          <Field label="To godown">
            <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
              {m.godowns.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Date">
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label={action === 'transfer' ? 'Note (optional)' : 'Reason'} hint={action === 'write_off' ? 'Removes the stock (FEFO) and posts Loss by Damage Dr, Purchases Cr at cost.' : undefined}>
        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={action === 'transfer' ? 'e.g. Restock Hubballi depot' : 'e.g. Leaking cans'} />
      </Field>
    </FormShell>
  );
};
