import React, { useState } from 'react';
import { CheckCircle2, FileUp, Wand2 } from 'lucide-react';
import type { BankMatch } from '../../lib/accounts.engine';
import { useBooks, useBooksReport } from '../../lib/books';
import { btnCls, btnPrimaryCls, DemoBanner, fmtDate, inputCls, inr, Masters, PageHeader, Panel, todayIst } from './BooksUi';

const STATUS_STYLE: Record<BankMatch['status'], string> = {
  matched: 'good',
  suggested: 'warn',
  unmatched: 'bad',
  already_recorded: 'slate',
  outgoing: 'slate',
};

function sampleStatement(): string {
  const d = (n: number) => {
    const x = new Date(`${todayIst()}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() - n);
    return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`;
  };
  return [
    'Date,Narration,Ref No,Debit,Credit',
    `${d(1)},NEFT CR SRI KRISHNA STORES INV-8801,UTR${Date.now().toString().slice(-6)}1,,12400.00`,
    `${d(1)},UPI/RAGHAV AGENCIES/part payment,UTR${Date.now().toString().slice(-6)}2,,8000.00`,
    `${d(2)},IMPS VENKATESH ENTERPRISES,UTR${Date.now().toString().slice(-6)}3,,10000.00`,
    `${d(2)},ELECTRICITY BILL BESCOM,UTR${Date.now().toString().slice(-6)}4,3250.00,`,
    `${d(3)},CASH DEP BRANCH 0042,UTR${Date.now().toString().slice(-6)}5,,1999.00`,
  ].join('\n');
}

export const BankReconView: React.FC = () => {
  const { client, run, showToast } = useBooks();
  const masters = useBooksReport<Masters>('masters');
  const [csv, setCsv] = useState('');
  const [matches, setMatches] = useState<BankMatch[] | null>(null);
  const [errors, setErrors] = useState<{ line: number; message: string }[]>([]);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [partyFor, setPartyFor] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  const match = async (text = csv) => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await client.report<{ matches: BankMatch[]; errors: { line: number; message: string }[] }>('bankMatch', { csv: text });
      setMatches(res.matches);
      setErrors(res.errors);
      setPicked(Object.fromEntries(res.matches.filter((m) => m.status === 'matched').map((m) => [m.line.line, true])));
      setPartyFor({});
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not read the statement');
    } finally {
      setBusy(false);
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setCsv(text);
      void match(text);
    };
    reader.readAsText(file);
  };

  const confirm = async () => {
    if (!matches) return;
    const chosen = matches
      .filter((m) => picked[m.line.line] && m.line.amount > 0 && m.status !== 'already_recorded')
      .map((m) => {
        const override = partyFor[m.line.line];
        const retailerId = override || m.retailerId;
        return {
          date: m.line.date,
          amount: m.line.amount,
          reference: m.line.reference,
          description: m.line.description,
          retailerId,
          allocations: override && override !== m.retailerId ? undefined : m.allocations,
        };
      })
      .filter((m) => m.retailerId);
    if (chosen.length === 0) return;
    setBusy(true);
    const res = await run<unknown[]>('bankConfirm', { matches: chosen }, (r) => `${r.length} receipt(s) recorded from the bank statement`);
    setBusy(false);
    if (res) void match();
  };

  const selectedCount = matches?.filter((m) => picked[m.line.line] && m.line.amount > 0 && m.status !== 'already_recorded' && (partyFor[m.line.line] || m.retailerId)).length || 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bank Reconciliation"
        subtitle="Paste or upload your bank statement (CSV). Money in is matched to parties and open bills; confirm to post receipts."
      />
      <DemoBanner />

      <Panel title="Statement">
        <div className="p-4 space-y-3">
          <textarea
            className={`${inputCls} font-mono h-36`}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={'Date,Narration,Ref No,Debit,Credit\n15/12/2026,NEFT CR SRI KRISHNA STORES,UTR123,,12400.00'}
            aria-label="Bank statement CSV"
          />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void match()} className={btnPrimaryCls} disabled={busy || !csv.trim()}>
              <Wand2 size={12} /> Match
            </button>
            <label className={`${btnCls} cursor-pointer`}>
              <FileUp size={12} /> Upload CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <button
              onClick={() => {
                const s = sampleStatement();
                setCsv(s);
                void match(s);
              }}
              className={btnCls}
            >
              Try a sample statement
            </button>
          </div>
          <p className="mono text-[10px] text-slate-400">
            Columns are detected by name: Date, Narration/Description, Ref/UTR, Credit and Debit (or a signed Amount). Dates can be DD/MM/YYYY.
          </p>
          {errors.length > 0 && (
            <ul className="text-[11px] text-rose-700 list-disc pl-5">
              {errors.map((e) => (
                <li key={e.line}>Line {e.line}: {e.message}</li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      {matches && (
        <Panel title="Matches" right={`${matches.filter((m) => m.status === 'matched').length} matched · ${matches.filter((m) => m.status === 'suggested').length} to review`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                  <th className="p-3 w-8" />
                  <th className="p-3 text-left">Bank line</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-left">Party & bills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {matches.map((m) => {
                  const selectable = m.line.amount > 0 && m.status !== 'already_recorded';
                  return (
                    <tr key={m.line.line} className="align-top">
                      <td className="p-3">
                        {selectable && (
                          <input
                            type="checkbox"
                            checked={Boolean(picked[m.line.line])}
                            onChange={(e) => setPicked({ ...picked, [m.line.line]: e.target.checked })}
                            aria-label={`Post line ${m.line.line}`}
                          />
                        )}
                      </td>
                      <td className="p-3">
                        <div>{m.line.description || '—'}</div>
                        <div className="mono text-[10px] text-slate-500">
                          {fmtDate(m.line.date)} · {m.line.reference}
                        </div>
                      </td>
                      <td className={`p-3 text-right mono font-semibold ${m.line.amount < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{inr(m.line.amount)}</td>
                      <td className="p-3">
                        <span className={`badge ${STATUS_STYLE[m.status]}`}>{m.status.replace('_', ' ')}</span>
                        {m.confidence > 0 && <div className="mono text-[10px] text-slate-400 mt-1">{m.confidence}% · {m.why}</div>}
                        {!m.confidence && <div className="mono text-[10px] text-slate-400 mt-1">{m.why}</div>}
                      </td>
                      <td className="p-3 space-y-1">
                        {selectable && masters.data && (
                          <select
                            className={inputCls}
                            value={partyFor[m.line.line] ?? m.retailerId ?? ''}
                            onChange={(e) => {
                              setPartyFor({ ...partyFor, [m.line.line]: e.target.value });
                              setPicked({ ...picked, [m.line.line]: Boolean(e.target.value) });
                            }}
                            aria-label={`Party for line ${m.line.line}`}
                          >
                            <option value="">Choose party…</option>
                            {masters.data.parties.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {m.allocations.length > 0 && !(partyFor[m.line.line] && partyFor[m.line.line] !== m.retailerId) && (
                          <div className="mono text-[10px] text-slate-500">
                            {m.allocations.map((a) => `${a.invoiceId} ${inr(a.amount)}`).join(' · ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-3 border-t border-[var(--line)] flex justify-between items-center">
            <span className="mono text-[11px] text-slate-500">Each confirmed line becomes a receipt voucher with its bank reference, so it can't be posted twice.</span>
            <button onClick={() => void confirm()} className={btnPrimaryCls} disabled={busy || selectedCount === 0}>
              <CheckCircle2 size={12} /> Post {selectedCount} receipt{selectedCount === 1 ? '' : 's'}
            </button>
          </div>
        </Panel>
      )}
    </div>
  );
};
