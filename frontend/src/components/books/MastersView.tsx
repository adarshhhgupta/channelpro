import React, { useEffect, useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import { ITEM_IMPORT_HEADER, ImportPreview, PARTY_IMPORT_HEADER } from '../../lib/accounts.engine';
import { downloadText, useBooks, useBooksReport } from '../../lib/books';
import { btnCls, btnPrimaryCls, DemoBanner, ErrorNote, Field, inputBase, inputCls, inr, Loading, Masters, PageHeader, Panel } from './BooksUi';

export const MastersView: React.FC = () => {
  const masters = useBooksReport<Masters>('masters');
  const m = masters.data;
  return (
    <div className="space-y-6">
      <PageHeader title="Masters & Import" subtitle="Company GST details, item HSN and units, party GSTINs. Bring data in from Tally or Excel as CSV." />
      <DemoBanner />
      <ErrorNote error={masters.error} onRetry={() => void masters.reload()} />
      {!m ? (
        <Loading what="masters" />
      ) : (
        <>
          <CompanyPanel m={m} onSaved={() => void masters.reload()} />
          <ItemsPanel m={m} onSaved={() => void masters.reload()} />
          <PartiesPanel m={m} onSaved={() => void masters.reload()} />
          <ImportPanel onDone={() => void masters.reload()} />
        </>
      )}
    </div>
  );
};

const CompanyPanel: React.FC<{ m: Masters; onSaved: () => void }> = ({ m, onSaved }) => {
  const { run } = useBooks();
  const [name, setName] = useState(m.settings.companyName);
  const [gstin, setGstin] = useState(m.settings.companyGstin);
  const [days, setDays] = useState(String(m.settings.defaultCreditDays));
  useEffect(() => {
    setName(m.settings.companyName);
    setGstin(m.settings.companyGstin);
    setDays(String(m.settings.defaultCreditDays));
  }, [m.settings]);
  const save = async () => {
    const ok = await run('company', { companyName: name, companyGstin: gstin, defaultCreditDays: Number(days) }, 'Company settings saved');
    if (ok) onSaved();
  };
  return (
    <Panel title="Company" right={`state: ${m.settings.companyState} (from GSTIN)`}>
      <form
        className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Company name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="GSTIN" hint="Check digit is verified">
          <input className={`${inputCls} mono uppercase`} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} />
        </Field>
        <Field label="Default credit days">
          <input className={inputCls} value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" />
        </Field>
        <button type="submit" className={`${btnPrimaryCls} justify-center`}>
          Save
        </button>
      </form>
    </Panel>
  );
};

const ItemsPanel: React.FC<{ m: Masters; onSaved: () => void }> = ({ m, onSaved }) => {
  const { run } = useBooks();
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState({ hsn: '', gstRate: '18', altUnit: '', altConversion: '' });

  const start = (sku: string) => {
    const it = m.items.find((i) => i.sku === sku);
    if (!it) return;
    setEdit(sku);
    setForm({
      hsn: it.profile.hsn || '',
      gstRate: String(it.profile.gstRate ?? it.effectiveGstRate),
      altUnit: it.profile.altUnit || '',
      altConversion: it.profile.altConversion ? String(it.profile.altConversion) : '',
    });
  };
  const save = async () => {
    if (!edit) return;
    const ok = await run(
      'item',
      {
        sku: edit,
        hsn: form.hsn || null,
        gstRate: Number(form.gstRate),
        altUnit: form.altUnit || null,
        altConversion: form.altConversion ? Number(form.altConversion) : null,
      },
      `${edit} updated`
    );
    if (ok) {
      setEdit(null);
      onSaved();
    }
  };

  return (
    <Panel title="Stock items" right="HSN, GST rate, alternate unit">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
              <th className="p-3 text-left">Item</th>
              <th className="p-3 text-right">Price / cost</th>
              <th className="p-3 text-left">HSN</th>
              <th className="p-3 text-left">GST</th>
              <th className="p-3 text-left">Alternate unit</th>
              <th className="p-3 w-24" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {m.items.map((it) =>
              edit === it.sku ? (
                <tr key={it.sku} className="bg-slate-50">
                  <td className="p-3 font-medium">{it.name}</td>
                  <td className="p-3 text-right mono">{inr(it.unitPrice)} / {inr(it.costPrice)}</td>
                  <td className="p-2">
                    <input className={`${inputBase} mono w-24`} value={form.hsn} onChange={(e) => setForm({ ...form, hsn: e.target.value })} placeholder="4–8 digits" />
                  </td>
                  <td className="p-2">
                    <select className={`${inputBase} w-20`} value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })}>
                      {m.gstRates.map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      1
                      <input className={`${inputBase} w-20`} value={form.altUnit} onChange={(e) => setForm({ ...form, altUnit: e.target.value })} placeholder="Carton" />=
                      <input className={`${inputBase} w-14`} value={form.altConversion} onChange={(e) => setForm({ ...form, altConversion: e.target.value })} inputMode="numeric" />
                      <span className="text-slate-500">{it.unitOfMeasure}</span>
                    </div>
                  </td>
                  <td className="p-2 text-right whitespace-nowrap">
                    <button onClick={() => void save()} className={btnPrimaryCls}>Save</button>
                    <button onClick={() => setEdit(null)} className="ml-1 mono text-[11px] text-slate-500">cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={it.sku}>
                  <td className="p-3">
                    <div className="font-medium">{it.name}</div>
                    <div className="mono text-[10px] text-slate-500">{it.sku} · {it.category}</div>
                  </td>
                  <td className="p-3 text-right mono">{inr(it.unitPrice)} / {inr(it.costPrice)}</td>
                  <td className={`p-3 mono ${it.profile.hsn ? '' : 'text-rose-700'}`}>{it.profile.hsn || 'missing'}</td>
                  <td className="p-3 mono">{it.effectiveGstRate}%{it.profile.gstRate === null ? ' (default)' : ''}</td>
                  <td className="p-3 mono">{it.profile.altUnit ? `1 ${it.profile.altUnit} = ${it.profile.altConversion} ${it.unitOfMeasure}` : '—'}</td>
                  <td className="p-3 text-right">
                    <button onClick={() => start(it.sku)} className={btnCls}>Edit</button>
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
};

const PartiesPanel: React.FC<{ m: Masters; onSaved: () => void }> = ({ m, onSaved }) => {
  const { run } = useBooks();
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState({ gstin: '', state: '' });
  const save = async () => {
    if (!edit) return;
    const ok = await run('party', { retailerId: edit, gstin: form.gstin || null, state: form.gstin ? undefined : form.state || null }, 'Party updated');
    if (ok) {
      setEdit(null);
      onSaved();
    }
  };
  return (
    <Panel title="Parties (Sundry Debtors)" right="GSTIN decides B2B vs B2C and CGST/SGST vs IGST">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-[var(--line)] bg-[var(--panel-2)] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
              <th className="p-3 text-left">Party</th>
              <th className="p-3 text-left">GSTIN</th>
              <th className="p-3 text-left">Place of supply</th>
              <th className="p-3 text-right">Credit limit</th>
              <th className="p-3 w-24" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {m.parties.map((p) =>
              edit === p.id ? (
                <tr key={p.id} className="bg-slate-50">
                  <td className="p-3 font-medium">{p.name}</td>
                  <td className="p-2">
                    <input className={`${inputBase} mono uppercase w-44`} value={form.gstin} maxLength={15} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="Unregistered" />
                  </td>
                  <td className="p-2">
                    <select className={inputCls} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} disabled={Boolean(form.gstin)}>
                      <option value="">Same as company</option>
                      {m.states.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-right mono">{p.creditLimit ? inr(p.creditLimit) : '—'}</td>
                  <td className="p-2 text-right whitespace-nowrap">
                    <button onClick={() => void save()} className={btnPrimaryCls}>Save</button>
                    <button onClick={() => setEdit(null)} className="ml-1 mono text-[11px] text-slate-500">cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={p.id}>
                  <td className="p-3">
                    <div className="font-medium">{p.name}</div>
                    <div className="mono text-[10px] text-slate-500">{p.id} · {p.city} · {p.paymentMode}</div>
                  </td>
                  <td className="p-3 mono">{p.profile.gstin || <span className="text-slate-400">unregistered (B2C)</span>}</td>
                  <td className="p-3">{p.placeOfSupply}</td>
                  <td className="p-3 text-right mono">{p.creditLimit ? inr(p.creditLimit) : '—'}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => {
                        setEdit(p.id);
                        setForm({ gstin: p.profile.gstin || '', state: p.profile.state || '' });
                      }}
                      className={btnCls}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
};

const ImportPanel: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { client, showToast } = useBooks();
  const [kind, setKind] = useState<'items' | 'parties'>('items');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<ImportPreview<{ sku?: string; id?: string; name: string }> | null>(null);
  const [busy, setBusy] = useState(false);
  const command = kind === 'items' ? 'importItems' : 'importParties';

  const check = async (text = csv) => {
    setBusy(true);
    try {
      const res = await client.command<ImportPreview<{ sku?: string; id?: string; name: string }>>(command, { csv: text, dryRun: true });
      setPreview(res.result);
    } catch (err) {
      setPreview(null);
      showToast(err instanceof Error ? err.message : 'Could not read the CSV');
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    setBusy(true);
    try {
      const res = await client.command<ImportPreview<{ name: string }>>(command, { csv });
      showToast(`Imported ${res.result.rows.length} ${kind}`);
      setCsv('');
      setPreview(null);
      onDone();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const template = () => {
    const sample =
      kind === 'items'
        ? `${ITEM_IMPORT_HEADER}\nGC-GOOD-100G,Good Knight Refill 45ml,Household,85,68,Pcs,3808,18,Box,24,mfg_01`
        : `${PARTY_IMPORT_HEADER}\nret_06,Lakshmi General Stores,Tumakuru,+91 98450 67890,credit,40000,21,,Karnataka,no`;
    downloadText(`channelpro-${kind}-template.csv`, sample, 'text/csv');
  };

  return (
    <Panel title="Import from Tally or Excel" right="CSV with a header row">
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          {(['items', 'parties'] as const).map((k) => (
            <button key={k} onClick={() => { setKind(k); setPreview(null); }} className={`${btnCls} ${kind === k ? 'bg-[var(--ink)] text-[var(--paper)]' : ''}`}>
              {k === 'items' ? 'Stock items' : 'Parties'}
            </button>
          ))}
          <button onClick={template} className={btnCls}>
            <Download size={12} /> Template
          </button>
          <label className={`${btnCls} cursor-pointer`}>
            <FileUp size={12} /> Choose file
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const r = new FileReader();
                r.onload = () => {
                  const text = String(r.result || '');
                  setCsv(text);
                  void check(text);
                };
                r.readAsText(f);
              }}
            />
          </label>
        </div>
        <textarea
          className={`${inputCls} font-mono h-28`}
          value={csv}
          onChange={(e) => {
            setCsv(e.target.value);
            setPreview(null);
          }}
          placeholder={kind === 'items' ? ITEM_IMPORT_HEADER : PARTY_IMPORT_HEADER}
          aria-label="CSV to import"
        />
        <p className="mono text-[10px] text-slate-400">
          Export "Stock Items" or "Ledgers" from Tally to Excel, save as CSV, and rename the headers to match the template. Common Tally names
          (Stock Item Name, HSN/SAC, Ledger Name, GST No.) are recognised too. Existing records are updated, new ones created.
        </p>
        <div className="flex gap-2">
          <button onClick={() => void check()} className={btnCls} disabled={busy || !csv.trim()}>
            Check
          </button>
          <button onClick={() => void commit()} className={btnPrimaryCls} disabled={busy || !preview || preview.errors.length > 0 || preview.rows.length === 0}>
            <Upload size={12} /> Import {preview?.rows.length || 0}
          </button>
        </div>
        {preview && (
          <div className="text-xs space-y-1">
            {preview.errors.map((e) => (
              <div key={e.line} className="text-rose-700">Line {e.line}: {e.message}</div>
            ))}
            {preview.rows.map((r) => (
              <div key={r.line} className="text-slate-600">
                <span className={`badge ${r.action === 'create' ? 'good' : 'slate'} mr-2`}>{r.action}</span>
                <span className="mono">{r.sku || r.id}</span> {r.name}
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
};
