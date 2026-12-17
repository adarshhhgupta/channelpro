import React, { useState } from 'react';
import { FileText } from 'lucide-react';
import { addDays, DailyReport } from '../engine';
import { Avatar, Badge, Card, CATEGORY_LABEL, Empty, fmtDate, fmtTime, PageHeader, rupees } from '../ui';
import { useOwner } from './OwnerConsole';

export const ReportsPage: React.FC = () => {
  const { view } = useOwner();
  const [date, setDate] = useState(view.today);
  const staff = view.accounts.filter((a) => a.role === 'staff' && a.active);
  const reports = view.reports.filter((r) => r.date === date);
  const missing = staff.filter((s) => !reports.some((r) => r.staffId === s.id));
  const collected = reports.reduce((t, r) => t + r.summary.collectedTotal, 0);

  return (
    <div>
      <PageHeader
        title="Day reports"
        subtitle="What each person did, collected and left pending, sent from their phone at the end of the day."
        actions={
          <div className="flex items-center gap-1.5">
            <button className="ws-btn ws-btn-sm" onClick={() => setDate(addDays(date, -1))}>←</button>
            <input className="ws-input" type="date" style={{ width: 160, height: 32 }} value={date} max={view.today} onChange={(e) => setDate(e.target.value)} aria-label="Report date" />
            <button className="ws-btn ws-btn-sm" onClick={() => setDate(addDays(date, 1))} disabled={date >= view.today}>→</button>
          </div>
        }
      />
      <div className="flex flex-wrap gap-2 mb-4 text-[13px]">
        <Badge tone="good">{reports.length} sent</Badge>
        {missing.length > 0 && <Badge tone="warn">{missing.length} not sent: {missing.map((m) => m.name.split(' ')[0]).join(', ')}</Badge>}
        {collected > 0 && <Badge tone="ink">{rupees(collected)} collected</Badge>}
      </div>
      {reports.length === 0 ? (
        <Card>
          <Empty icon={<FileText size={18} />} title={`No reports for ${fmtDate(date)}`} body="Staff send their report from the Report tab on their phone. It fills itself from the day's tasks, deliveries and collections." />
        </Card>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {reports.map((r) => (
            <ReportCard key={r.id} report={r} name={view.accounts.find((a) => a.id === r.staffId)?.name || ''} category={view.accounts.find((a) => a.id === r.staffId)?.staffCategory || ''} />
          ))}
        </div>
      )}
    </div>
  );
};

export const ReportCard: React.FC<{ report: DailyReport; name: string; category: string }> = ({ report: r, name, category }) => {
  const s = r.summary;
  return (
    <div className="ws-card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} size={36} />
        <div className="flex-1">
          <div className="font-semibold">{name}</div>
          <div className="text-[12px] ws-muted">
            {CATEGORY_LABEL[category]} · sent {fmtTime(r.submittedAt)}
            {s.hoursWorked !== null ? ` · ${s.hoursWorked} h worked` : ''}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-[var(--panel-2)] p-2">
          <div className="text-[11px] ws-muted">Tasks done</div>
          <div className="font-semibold">{s.tasksDone.length}/{s.tasksDone.length + s.tasksPending.length}</div>
        </div>
        <div className="rounded-lg bg-[var(--panel-2)] p-2">
          <div className="text-[11px] ws-muted">Delivered</div>
          <div className="font-semibold">{s.deliveries.length}</div>
        </div>
        <div className="rounded-lg bg-[var(--panel-2)] p-2">
          <div className="text-[11px] ws-muted">Collected</div>
          <div className="font-semibold">{rupees(s.collectedTotal)}</div>
        </div>
      </div>
      {s.collections.length > 0 && (
        <Section title="Collections">
          {s.collections.map((c) => (
            <Row key={c.number} left={`${c.shopName} · ${c.mode.toUpperCase()}`} right={rupees(c.amount)} />
          ))}
          {s.cashInHand > 0 && <Row left="Cash still with them" right={rupees(s.cashInHand)} tone="warn" />}
        </Section>
      )}
      {s.depositsMade.length > 0 && (
        <Section title="Deposited in bank">
          {s.depositsMade.map((d) => (
            <Row key={d.number} left={`${d.number} · ${d.ref || ''}`} right={rupees(d.amount)} />
          ))}
        </Section>
      )}
      {s.deliveries.length > 0 && (
        <Section title="Deliveries">
          {s.deliveries.map((d) => (
            <Row key={d.orderNumber} left={`${d.orderNumber} · ${d.shopName}`} right="✓" />
          ))}
        </Section>
      )}
      {s.ordersBooked.length > 0 && (
        <Section title="Orders booked">
          {s.ordersBooked.map((d) => (
            <Row key={d.orderNumber} left={`${d.orderNumber} · ${d.shopName}`} right="" />
          ))}
        </Section>
      )}
      {s.outstandingAtShops.length > 0 && (
        <Section title="Still owed at their shops">
          {s.outstandingAtShops.slice(0, 6).map((o) => (
            <Row key={o.shopName} left={o.shopName} right={rupees(o.outstanding)} tone="warn" />
          ))}
        </Section>
      )}
      {s.tasksPending.length > 0 && (
        <Section title="Not finished">
          {s.tasksPending.map((t) => (
            <Row key={t.id} left={t.title} right="" tone="bad" />
          ))}
        </Section>
      )}
      {r.notes && <div className="text-[13px] rounded-lg bg-[var(--panel-2)] p-3 whitespace-pre-wrap">“{r.notes}”</div>}
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <div className="text-[11.5px] font-medium ws-muted mb-1">{title}</div>
    <div className="space-y-1">{children}</div>
  </div>
);

const Row: React.FC<{ left: string; right: string; tone?: 'warn' | 'bad' }> = ({ left, right, tone }) => (
  <div className={`flex justify-between gap-2 text-[13px] ${tone === 'bad' ? 'text-[var(--red)]' : tone === 'warn' ? 'text-[var(--amber)]' : ''}`}>
    <span className="truncate">{left}</span>
    <span className="tabular-nums shrink-0">{right}</span>
  </div>
);
