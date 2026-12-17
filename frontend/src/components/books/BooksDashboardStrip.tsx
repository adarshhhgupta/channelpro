import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { overviewReport } from '../../lib/accounts.engine';
import { useBooksReport } from '../../lib/books';
import { inr } from './BooksUi';

type Overview = ReturnType<typeof overviewReport>;

/** A one-line view of the books on the dashboard; every figure opens the screen behind it. */
export const BooksDashboardStrip: React.FC<{ onNavigate: (view: string) => void }> = ({ onNavigate }) => {
  const { data } = useBooksReport<Overview>('overview');
  if (!data) return null;
  const items: { label: string; value: string; view: string; tone?: string }[] = [
    { label: 'Receivables', value: inr(data.receivables), view: 'books_billwise' },
    { label: 'Cash & bank', value: inr(data.cashAndBank), view: 'books_ledgers' },
    { label: 'GST payable (month)', value: inr(data.gstPayableThisMonth), view: 'books_gst' },
    { label: 'Credit blocked', value: String(data.blockedParties), view: 'books_billwise', tone: data.blockedParties ? 'text-rose-700' : '' },
    { label: 'Vouchers today', value: String(data.vouchersToday), view: 'books_daybook' },
  ];
  return (
    <div className="panel-card px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-2">
      <button onClick={() => onNavigate('books_home')} className="mono text-[10px] uppercase tracking-wider text-[var(--accent)] font-semibold inline-flex items-center gap-1">
        Books <ArrowRight size={11} />
      </button>
      {items.map((i) => (
        <button key={i.label} onClick={() => onNavigate(i.view)} className="text-left hover:opacity-70" title={`Open ${i.label.toLowerCase()}`}>
          <span className="text-[11px] text-slate-500 mr-1.5">{i.label}</span>
          <span className={`mono text-xs font-bold ${i.tone || ''}`}>{i.value}</span>
        </button>
      ))}
    </div>
  );
};
