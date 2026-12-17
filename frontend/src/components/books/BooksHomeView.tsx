import React from 'react';
import type { overviewReport } from '../../lib/accounts.engine';
import { useBooksReport } from '../../lib/books';
import { DemoBanner, ErrorNote, inr, Loading, PageHeader, Stat } from './BooksUi';

type Overview = ReturnType<typeof overviewReport>;

const TALLY_IDEAS: { view: string; title: string; body: string }[] = [
  { view: 'books_daybook', title: 'Day Book', body: 'Every voucher in date order, with drill-down to its ledger lines. Cancel, never delete.' },
  { view: 'books_entry', title: 'Voucher Entry', body: 'Receipt, payment, journal, credit and debit notes, stock journal. Keyboard shortcuts like Tally (F5, F6, F7…).' },
  { view: 'books_ledgers', title: 'Ledgers & Trial Balance', body: 'Double-entry balances grouped like Tally: Sundry Debtors, Duties & Taxes, Bank Accounts…' },
  { view: 'books_billwise', title: 'Bill-wise & Credit', body: 'Settle receipts against specific invoices, hold advances on account, set credit days and blocks.' },
  { view: 'books_gst', title: 'GST Returns', body: 'GSTR-1 (B2B, B2C, credit notes, HSN), GSTR-3B summary, e-way bill flags, CSV export.' },
  { view: 'books_godowns', title: 'Godowns & Units', body: 'Stock by location, transfers, damage write-offs, and cartons vs packs.' },
  { view: 'books_costcentres', title: 'Cost Centres', body: 'Profit by salesman or route, with expenses tagged to each.' },
  { view: 'books_bank', title: 'Bank Reconciliation', body: 'Paste a bank statement and match credits to parties and bills automatically.' },
  { view: 'books_masters', title: 'Masters & Import', body: 'Company GSTIN, HSN and GST rates, party GSTINs. Import items and parties from CSV.' },
  { view: 'books_audit', title: 'Audit & Period Lock', body: 'Who changed what and when. Lock a closed month so nobody can back-date entries.' },
];

export const BooksHomeView: React.FC<{ onNavigate: (view: string) => void }> = ({ onNavigate }) => {
  const { data, error, loading, reload } = useBooksReport<Overview>('overview');

  return (
    <div className="space-y-6">
      <PageHeader title="Accounts" subtitle="Tally's accounting discipline, built into your distribution workflow" />
      <DemoBanner />
      <ErrorNote error={error} onRetry={() => void reload()} />
      {loading && !data && <Loading />}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Receivables" value={inr(data.receivables)} hint={data.advances ? `${inr(data.advances)} advances on account` : 'bill-wise outstanding'} tone="warn" onClick={() => onNavigate('books_billwise')} />
          <Stat label="Payables" value={inr(data.payables)} hint="owed to manufacturers" onClick={() => onNavigate('books_ledgers')} />
          <Stat label="Cash & bank" value={inr(data.cashAndBank)} hint="Cash + Bank + UPI ledgers" tone={data.cashAndBank >= 0 ? 'good' : 'bad'} onClick={() => onNavigate('books_ledgers')} />
          <Stat label="GST payable this month" value={inr(data.gstPayableThisMonth)} hint={data.gstWarnings ? `${data.gstWarnings} GST warning(s)` : 'after input tax credit'} tone={data.gstWarnings ? 'warn' : 'plain'} onClick={() => onNavigate('books_gst')} />
          <Stat label="Credit blocked" value={String(data.blockedParties)} hint={`${data.warnParties} more on warning`} tone={data.blockedParties ? 'bad' : 'good'} onClick={() => onNavigate('books_billwise')} />
          <Stat label="Vouchers today" value={String(data.vouchersToday)} hint="open the day book" onClick={() => onNavigate('books_daybook')} />
          <Stat label="Trial balance" value={data.trialBalanced ? 'Balanced' : 'Out of balance'} hint="debits = credits" tone={data.trialBalanced ? 'good' : 'bad'} onClick={() => onNavigate('books_ledgers')} />
          <Stat label="Books locked up to" value={data.lockedUntil || 'Open'} hint="period lock" onClick={() => onNavigate('books_audit')} />
        </div>
      )}

      <div>
        <div className="mono text-[10px] uppercase tracking-wider text-slate-500 mb-2">What came from Tally (and what we changed)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {TALLY_IDEAS.map((t) => (
            <button key={t.view} onClick={() => onNavigate(t.view)} className="panel-card p-4 text-left hover:border-[var(--ink)] transition-colors space-y-1">
              <div className="display font-semibold text-sm">{t.title}</div>
              <div className="text-xs text-slate-500 leading-relaxed">{t.body}</div>
            </button>
          ))}
        </div>
        <p className="mono text-[11px] text-slate-500 mt-3 leading-relaxed">
          Different from Tally: sales and purchase vouchers are created automatically from your invoices and verified goods receipts, so
          nobody enters a sale twice. Credit control holds risky orders for approval instead of only warning, and warehouse staff get the
          stock screens without seeing the finances.
        </p>
      </div>
    </div>
  );
};
