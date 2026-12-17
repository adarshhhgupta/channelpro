import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyMutations,
  billStatus,
  BooksError,
  BooksSource,
  BooksState,
  CommandContext,
  createSeedBooks,
  creditCheck,
  formatQty,
  gstReport,
  gstinCheckDigit,
  matchBankStatement,
  parseCsv,
  runCommand,
  runReport,
  stockByGodown,
  toBaseQty,
  toCsv,
  toTallyXml,
  trialBalance,
  validateGstin,
} from '../engines/accounts.engine';

const TODAY = '2026-12-17';

function source(): BooksSource {
  return {
    today: TODAY,
    retailers: [
      { id: 'ret_01', name: 'Sri Krishna Stores', city: 'Bengaluru', phone: '', paymentMode: 'credit-limit', creditLimit: 8000000 },
      { id: 'ret_03', name: 'Raghav Agencies', city: 'Bengaluru', phone: '', paymentMode: 'credit-limit', creditLimit: 5000000 },
      { id: 'ret_09', name: 'Goa Mart', city: 'Panaji', phone: '', paymentMode: 'credit-limit', creditLimit: 0 },
    ],
    products: [
      { sku: 'GC-SOAP-75G', name: 'Cinthol Soap', category: 'Personal Care', manufacturerId: 'mfg_01', unitPrice: 14000, costPrice: 11200, unitOfMeasure: 'Packs', currentStock: 180 },
      { sku: 'CH-ORSL-200ML', name: 'Cipla ORS', category: 'Pharma', manufacturerId: 'mfg_02', unitPrice: 3500, costPrice: 2650, unitOfMeasure: 'Tetrapacks', currentStock: 320 },
    ],
    manufacturers: [
      { id: 'mfg_01', name: 'Godrej Consumer Products' },
      { id: 'mfg_02', name: 'Cipla Health' },
    ],
    orders: [
      { id: 'PO-1', retailerId: 'ret_01', date: '2026-12-10', status: 'approved', total: 1180000, items: [{ sku: 'GC-SOAP-75G', qty: 80, unitPrice: 14000 }] },
      { id: 'PO-2', retailerId: 'ret_03', date: '2026-10-01', status: 'delivered', total: 2150000, items: [] },
      { id: 'PO-3', retailerId: 'ret_09', date: '2026-12-12', status: 'approved', total: 7000000, items: [{ sku: 'CH-ORSL-200ML', qty: 2000, unitPrice: 3500 }] },
      { id: 'PO-4', retailerId: 'ret_01', date: '2026-11-01', status: 'delivered', total: 100000, items: [] },
    ],
    invoices: [
      { id: 'INV-1', orderId: 'PO-1', retailerId: 'ret_01', amount: 1120000, status: 'pending', date: '2026-12-10', dueDate: '2026-12-25' },
      { id: 'INV-2', orderId: 'PO-2', retailerId: 'ret_03', amount: 2150000, status: 'overdue', date: '2026-10-01', dueDate: '2026-10-16' },
      { id: 'INV-3', orderId: 'PO-3', retailerId: 'ret_09', amount: 7000000, status: 'pending', date: '2026-12-12', dueDate: '2026-12-27' },
      { id: 'INV-4', orderId: 'PO-4', retailerId: 'ret_01', amount: 100000, status: 'paid', date: '2026-11-01', dueDate: '2026-11-16' },
    ],
    goodsReceipts: [{ id: 'gr_1', poId: 'PO-MFG-1', sku: 'GC-SOAP-75G', manufacturerId: 'mfg_01', qty: 100, status: 'verified', date: '2026-12-05' }],
  };
}

function state(): BooksState {
  const s = createSeedBooks(TODAY);
  return {
    ...s,
    vouchers: [],
    parties: [
      { retailerId: 'ret_01', gstin: '29AAPFS4321K1ZQ', state: 'Karnataka', creditDays: 21, blockOnOverdue: false },
      { retailerId: 'ret_03', gstin: null, state: 'Karnataka', creditDays: 30, blockOnOverdue: true },
      { retailerId: 'ret_09', gstin: null, state: 'Goa', creditDays: 15, blockOnOverdue: false },
    ],
    orderCostCentres: [{ orderId: 'PO-1', costCentreId: 'cc_ravi' }],
  };
}

let seq = 0;
const ctx = (): CommandContext => ({ now: `${TODAY}T10:00:00.000Z`, actor: 'Tester', newId: (p) => `${p}_${++seq}` });

function run(s: BooksState, src: BooksSource, name: Parameters<typeof runCommand>[0], input: unknown) {
  const res = runCommand(name, s, src, ctx(), input);
  return { ...res, state: applyMutations(s, res.mutations) };
}

describe('accounts engine', () => {
  it('keeps the trial balance balanced with derived sales, purchases and legacy receipts', () => {
    const tb = trialBalance(state(), source());
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebit).toBeGreaterThan(0);
    const sales = tb.rows.find((r) => r.ledger === 'Sales Account');
    expect(sales?.credit).toBeGreaterThan(0);
    // INV-4 was paid before the books existed: a legacy receipt clears it.
    const bills = billStatus(state(), source());
    expect(bills.find((b) => b.invoiceId === 'INV-4')?.outstanding).toBe(0);
  });

  it('splits GST-inclusive invoices into CGST/SGST, or IGST for another state', () => {
    const report = gstReport(state(), source(), '2026-12');
    const inv1 = report.gstr1.b2b.find((r) => r.invoiceId === 'INV-1');
    expect(inv1).toBeDefined();
    expect(inv1!.taxable + inv1!.cgst + inv1!.sgst).toBe(1120000);
    expect(inv1!.cgst).toBeGreaterThan(0);
    expect(inv1!.igst).toBe(0);
    const goa = report.gstr1.b2cs.find((r) => r.placeOfSupply === 'Goa');
    expect(goa?.igst).toBeGreaterThan(0);
    expect(goa?.cgst).toBe(0);
    expect(report.ewayBills.map((e) => e.invoiceId)).toContain('INV-3');
    expect(report.gstr1.hsn.find((h) => h.hsn === '3401')?.qty).toBe(80);
    expect(report.gstr3b.itc.cgst).toBeGreaterThan(0);
  });

  it('settles receipts bill-wise, oldest first, with the rest on account', () => {
    const src = source();
    const s0 = state();
    const r = run(s0, src, 'receipt', { retailerId: 'ret_01', amount: 1500000, mode: 'upi', date: TODAY });
    expect(r.result).toMatchObject({ onAccount: 380000, allocations: [{ invoiceId: 'INV-1', amount: 1120000 }] });
    expect(r.effects).toEqual([{ kind: 'invoice.paid', invoiceId: 'INV-1' }]);
    expect(trialBalance(r.state, src).balanced).toBe(true);
    expect(creditCheck(r.state, src, 'ret_01').outstanding).toBe(-380000);
  });

  it('rejects over-allocation and allocation to another party', () => {
    const src = source();
    expect(() =>
      runCommand('receipt', state(), src, ctx(), {
        retailerId: 'ret_01',
        amount: 100000,
        mode: 'cash',
        date: TODAY,
        allocations: [{ invoiceId: 'INV-1', amount: 200000 }],
      })
    ).toThrow(/exceed/);
    expect(() =>
      runCommand('receipt', state(), src, ctx(), {
        retailerId: 'ret_01',
        amount: 100000,
        mode: 'cash',
        date: TODAY,
        allocations: [{ invoiceId: 'INV-2', amount: 100000 }],
      })
    ).toThrow(/not an open bill/);
  });

  it('adjusts an advance against a later bill', () => {
    const src = source();
    const adv = run(state(), src, 'receipt', { retailerId: 'ret_03', amount: 1000000, mode: 'bank', date: TODAY, allocations: [] });
    // Empty allocations means auto FIFO, so it went to INV-2. Use a fresh party advance instead.
    expect((adv.result as { allocations: unknown[] }).allocations).toHaveLength(1);
    const credit = run(state(), src, 'creditNote', {
      retailerId: 'ret_01',
      date: TODAY,
      reason: 'Damaged on arrival',
      lines: [{ sku: 'GC-SOAP-75G', qty: 2 }],
    });
    const cn = credit.result as { id: string; onAccount: number; amount: number };
    expect(cn.onAccount).toBe(cn.amount);
    const adj = run(credit.state, src, 'adjustAdvance', { voucherId: cn.id });
    expect((adj.result as { onAccount: number }).onAccount).toBe(0);
    expect(billStatus(adj.state, src).find((b) => b.invoiceId === 'INV-1')?.outstanding).toBe(1120000 - cn.amount);
  });

  it('reverses output GST on a credit note against an invoice', () => {
    const src = source();
    const r = run(state(), src, 'creditNote', {
      retailerId: 'ret_01',
      date: TODAY,
      againstInvoiceId: 'INV-1',
      reason: 'Short supply',
      lines: [{ sku: 'GC-SOAP-75G', qty: 1, unit: 'Carton' }],
    });
    const v = r.result as { items: { qty: number }[]; entries: { ledger: string; debit: number }[]; allocations: unknown[] };
    expect(v.items[0].qty).toBe(24);
    expect(v.entries.find((e) => e.ledger === 'Output CGST')?.debit).toBeGreaterThan(0);
    expect(v.allocations).toHaveLength(1);
    const g = gstReport(r.state, src, '2026-12');
    expect(g.gstr1.cdnr).toHaveLength(1);
    expect(trialBalance(r.state, src).balanced).toBe(true);
  });

  it('enforces balanced journals and the period lock, and cancels instead of deleting', () => {
    const src = source();
    expect(() =>
      runCommand('journal', state(), src, ctx(), {
        date: TODAY,
        narration: 'x',
        entries: [
          { ledger: 'Rent', debit: 100, credit: 0 },
          { ledger: 'Cash', debit: 0, credit: 90 },
        ],
      })
    ).toThrow(/must be equal/);
    const j = run(state(), src, 'journal', {
      date: '2026-12-01',
      narration: 'Salary',
      entries: [
        { ledger: 'Salaries', debit: 2000000, credit: 0 },
        { ledger: 'Bank Account', debit: 0, credit: 2000000 },
      ],
    });
    const locked = run(j.state, src, 'periodLock', { lockedUntil: '2026-12-05' });
    expect(() => runCommand('cancel', locked.state, src, ctx(), { voucherId: (j.result as { id: string }).id, reason: 'oops' })).toThrow(BooksError);
    expect(() =>
      runCommand('receipt', locked.state, src, ctx(), { retailerId: 'ret_01', amount: 100, mode: 'cash', date: '2026-12-02' })
    ).toThrow(/locked/);
    const unlocked = run(locked.state, src, 'periodLock', { lockedUntil: null });
    const c = run(unlocked.state, src, 'cancel', { voucherId: (j.result as { id: string }).id, reason: 'Posted twice' });
    expect(c.state.vouchers[0].status).toBe('cancelled');
    expect(trialBalance(c.state, src).rows.find((r) => r.ledger === 'Salaries')).toBeUndefined();
    expect(c.state.audit.map((a) => a.action)).toEqual(expect.arrayContaining(['create', 'lock', 'unlock', 'cancel']));
  });

  it('numbers vouchers per type and financial year', () => {
    const src = source();
    const a = run(state(), src, 'receipt', { retailerId: 'ret_01', amount: 100, mode: 'cash', date: TODAY });
    const b = run(a.state, src, 'receipt', { retailerId: 'ret_01', amount: 100, mode: 'cash', date: TODAY });
    expect((a.result as { number: string }).number).toBe('RCT/26-27/0001');
    expect((b.result as { number: string }).number).toBe('RCT/26-27/0002');
  });

  it('blocks parties with overdue bills when the profile says so', () => {
    const src = source();
    const check = creditCheck(state(), src, 'ret_03', 100000);
    expect(check.status).toBe('block');
    expect(check.reasons.join(' ')).toMatch(/credit days/);
    expect(creditCheck(state(), src, 'ret_01', 0).status).toBe('ok');
    expect(creditCheck(state(), src, 'ret_01', 8000000).status).toBe('warn');
  });

  it('converts alternate units and moves stock between godowns', () => {
    const src = source();
    const s = state();
    expect(toBaseQty(s, src.products[0], 2, 'Carton')).toBe(48);
    expect(formatQty(s, src.products[0], 50)).toBe('2 Carton 2 Packs');
    expect(() => toBaseQty(s, src.products[0], 1, 'Pallet')).toThrow(/no unit/);
    const t = run(s, src, 'stockTransfer', { sku: 'GC-SOAP-75G', qty: 1, unit: 'Carton', fromGodownId: 'gd_main', toGodownId: 'gd_hubli', date: TODAY });
    const stock = stockByGodown(t.state, src).rows.find((r) => r.sku === 'GC-SOAP-75G')!;
    expect(stock.byGodown.gd_hubli).toBe(24);
    expect(stock.byGodown.gd_main).toBe(156);
    expect(() =>
      runCommand('stockTransfer', t.state, src, ctx(), { sku: 'GC-SOAP-75G', qty: 30, fromGodownId: 'gd_hubli', toGodownId: 'gd_main', date: TODAY })
    ).toThrow(/Only/);
    const w = run(t.state, src, 'stockWriteOff', { sku: 'GC-SOAP-75G', qty: 4, godownId: 'gd_hubli', reason: 'Water damage', date: TODAY });
    expect(w.effects[0]).toMatchObject({ kind: 'stock.adjust', delta: -4 });
    expect(trialBalance(w.state, src).rows.find((r) => r.ledger === 'Loss by Damage')?.debit).toBe(4 * 11200);
    const undo = run(w.state, src, 'cancel', { voucherId: (w.result as { id: string }).id, reason: 'Recovered' });
    expect(undo.effects[0]).toMatchObject({ kind: 'stock.adjust', delta: 4 });
  });

  it('reports profit by cost centre', () => {
    const src = source();
    const r = runReport('costCentres', state(), src, { category: 'Salesman' }) as { rows: { name: string; sales: number; cost: number }[] };
    const ravi = r.rows.find((x) => x.name === 'Ravi Kumar')!;
    expect(ravi.sales).toBeGreaterThan(0);
    expect(ravi.cost).toBe(80 * 11200);
    expect(r.rows.find((x) => x.name === 'Not tagged')).toBeDefined();
  });

  it('matches bank statement lines to parties and bills', () => {
    const src = source();
    const csv = [
      'Date,Narration,Ref No,Credit,Debit',
      '15/12/2026,NEFT SRI KRISHNA STORES INV-1,UTR001,11200.00,',
      '16/12/2026,IMPS RAGHAV AGENCIES,UTR002,5000,',
      '16/12/2026,ATM WDL,UTR003,,2000',
      '16/12/2026,UNKNOWN PARTY,UTR004,77,',
    ].join('\n');
    const { matches } = matchBankStatement(state(), src, csv);
    expect(matches[0]).toMatchObject({ status: 'matched', retailerId: 'ret_01', allocations: [{ invoiceId: 'INV-1', amount: 1120000 }] });
    expect(matches[1]).toMatchObject({ retailerId: 'ret_03' });
    expect(matches[2].status).toBe('outgoing');
    expect(matches[3].status).toBe('unmatched');
    const confirmed = run(state(), src, 'bankConfirm', {
      matches: [{ date: '2026-12-15', amount: 1120000, reference: 'UTR001', retailerId: 'ret_01', allocations: matches[0].allocations }],
    });
    expect(matchBankStatement(confirmed.state, src, csv).matches[0].status).toBe('already_recorded');
  });

  it('imports items and parties from CSV with validation', () => {
    const src = source();
    const items = runCommand('importItems', state(), src, ctx(), {
      csv: 'sku,name,unit_price,cost_price,uom,hsn,gst_rate,alt_unit,alt_conversion\nNEW-1,New Item,"1,200.50",900,Pcs,3401,18,Box,6\nBAD-1,Bad,10,5,Pcs,12,7,,',
    });
    expect(items.result).toMatchObject({ errors: [{ line: 3 }] });
    expect(items.effects).toHaveLength(0);
    const ok = runCommand('importItems', state(), src, ctx(), {
      csv: 'sku,name,unit_price,cost_price,uom,hsn,gst_rate,alt_unit,alt_conversion\nNEW-1,New Item,"1,200.50",900,Pcs,3401,18,Box,6',
    });
    expect(ok.effects[0]).toMatchObject({ kind: 'products.upsert', products: [{ sku: 'NEW-1', unitPrice: 120050 }] });
    const parties = runCommand('importParties', state(), src, ctx(), {
      csv: `name,city,payment_mode,credit_limit,credit_days,gstin\nNew Shop,Mysuru,credit,25000,20,27AABCT1111A1Z${gstinCheckDigit('27AABCT1111A1Z')}`,
    });
    expect(parties.effects[0]).toMatchObject({ kind: 'retailers.upsert', retailers: [{ name: 'New Shop', creditLimit: 2500000 }] });
    expect(parties.mutations.find((m) => m.kind === 'party.upsert')).toMatchObject({ profile: { state: 'Maharashtra', creditDays: 20 } });
  });

  it('validates GSTIN check digits', () => {
    expect(validateGstin('27AAPFU0939F1ZV')).toBeNull();
    expect(validateGstin('27AAPFU0939F1ZX')).toMatch(/check digit/);
    expect(validateGstin('hello')).toMatch(/look like/);
  });

  it('exports Tally XML and CSV', () => {
    const src = source();
    const xml = toTallyXml(state(), src);
    expect(xml).toContain('<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>');
    expect(xml).toContain('<LEDGERNAME>Sri Krishna Stores</LEDGERNAME>');
    expect(xml).toContain('<AMOUNT>-11200.00</AMOUNT>');
    expect(parseCsv(toCsv([['a,b', 'say "hi"'], ['1', '']]))).toEqual([['a,b', 'say "hi"'], ['1', '']]);
  });

  it('stays identical to the frontend mirror', () => {
    const backend = fs.readFileSync(path.resolve(__dirname, '../engines/accounts.engine.ts'), 'utf8');
    const frontend = fs.readFileSync(path.resolve(__dirname, '../../../frontend/src/lib/accounts.engine.ts'), 'utf8');
    expect(frontend).toBe(backend);
  });
});
