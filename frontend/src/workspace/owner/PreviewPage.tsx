import React, { useState } from 'react';
import { BillingView } from '../../components/BillingView';
import { AuditView } from '../../components/books/AuditView';
import { BankReconView } from '../../components/books/BankReconView';
import { BillwiseCreditView } from '../../components/books/BillwiseCreditView';
import { BooksHomeView } from '../../components/books/BooksHomeView';
import { CostCentresView } from '../../components/books/CostCentresView';
import { DayBookView } from '../../components/books/DayBookView';
import { GodownsView } from '../../components/books/GodownsView';
import { GstView } from '../../components/books/GstView';
import { LedgersView } from '../../components/books/LedgersView';
import { MastersView } from '../../components/books/MastersView';
import { VoucherEntryView } from '../../components/books/VoucherEntryView';
import { ClearanceView } from '../../components/ClearanceView';
import { ReceivablesView } from '../../components/ReceivablesView';
import { ReturnsDamageView } from '../../components/ReturnsDamageView';
import { ToastNotification } from '../../components/ToastNotification';
import { DistributorProvider } from '../../context/DistributorContext';
import { demoBooks } from '../../lib/demoBooks';
import { Tabs, useWs } from '../ui';

type Book = 'home' | 'daybook' | 'entry' | 'ledgers' | 'billwise' | 'gst' | 'godowns' | 'costcentres' | 'bank' | 'masters' | 'audit';
const BOOKS: { id: Book; label: string }[] = [
  { id: 'home', label: 'Overview' },
  { id: 'daybook', label: 'Day book' },
  { id: 'entry', label: 'Voucher entry' },
  { id: 'ledgers', label: 'Ledgers' },
  { id: 'billwise', label: 'Bill-wise & credit' },
  { id: 'gst', label: 'GST returns' },
  { id: 'godowns', label: 'Godowns' },
  { id: 'costcentres', label: 'Cost centres' },
  { id: 'bank', label: 'Bank' },
  { id: 'masters', label: 'Masters & import' },
  { id: 'audit', label: 'Audit & lock' },
];

const Books: React.FC = () => {
  const { view } = useWs();
  useState(() => demoBooks.begin(view.tenant.id));
  const [book, setBook] = useState<Book>('home');
  const [stock, setStock] = useState(false);
  /** The books' own links: `books_gst`, and `books_entry_stock` for a stock journal. */
  const open = (view: string) => {
    setStock(view === 'books_entry_stock');
    setBook((view === 'books_entry_stock' ? 'entry' : view.replace('books_', '')) as Book);
    window.scrollTo(0, 0);
  };
  return (
    <div className="space-y-5">
      <Tabs tabs={BOOKS} value={book} onChange={(b) => open(`books_${b}`)} />
      {book === 'home' && <BooksHomeView onNavigate={open} />}
      {book === 'daybook' && <DayBookView />}
      {book === 'entry' && <VoucherEntryView key={String(stock)} initialTab={stock ? 'stock' : undefined} />}
      {book === 'ledgers' && <LedgersView />}
      {book === 'billwise' && <BillwiseCreditView />}
      {book === 'gst' && <GstView />}
      {book === 'godowns' && <GodownsView onNavigate={open} canManage />}
      {book === 'costcentres' && <CostCentresView />}
      {book === 'bank' && <BankReconView />}
      {book === 'masters' && <MastersView />}
      {book === 'audit' && <AuditView />}
    </div>
  );
};

/** The tools of the older app that are not part of the workspace yet. They run on sample data of their own. */
export const PreviewPage: React.FC<{ tool: string }> = ({ tool }) => (
  <DistributorProvider>
    <p className="ws-card px-4 py-3 mb-5 text-[13px] leading-relaxed">
      <b className="font-semibold">Coming to your account.</b> This tool works, but still with sample data of its own, so its shops and figures differ from the rest of the demo.
    </p>
    {tool === 'books' && <Books />}
    {tool === 'invoices' && <BillingView />}
    {tool === 'reminders' && <ReceivablesView />}
    {tool === 'returns' && <ReturnsDamageView />}
    {tool === 'clearance' && <ClearanceView />}
    <ToastNotification />
  </DistributorProvider>
);
