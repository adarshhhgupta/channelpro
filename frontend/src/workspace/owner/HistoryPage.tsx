import React, { useState } from 'react';
import { History, ShieldCheck } from 'lucide-react';
import { AuditEntry, smartApi } from '../api';
import { Card, Empty, fmtDateTime, PageHeader, rupees, useWs } from '../ui';
import { LoadError, Loading, useReport } from './useReport';

const MONEY = new Set(['sellingPrice', 'costPrice', 'amount', 'total', 'creditLimit']);
const LABEL: Record<string, string> = { sellingPrice: 'Selling price', costPrice: 'Cost price', creditLimit: 'Credit limit', creditDays: 'Days to pay', reorderLevel: 'Reorder level', qty: 'Quantity', status: 'Status', active: 'Active', secretHash: 'PIN or password', recoveryHash: 'Recovery code', email: 'Email', name: 'Name', shopName: 'Shop name', amount: 'Amount', total: 'Total', phone: 'Phone' };
const words = (s: string) => s.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** "Selling price ₹140 → ₹150". Internal ids are left out because they mean nothing to people. */
export function describe(e: AuditEntry): string[] {
  return (e.detail.changes || []).flatMap((c) => {
    if (c.deleted) return [];
    return Object.entries(c.fields || {}).flatMap(([k, v]) => {
      if (!LABEL[k]) return [];
      const show = (x: unknown) => (x === null || x === '' ? 'empty' : typeof x === 'boolean' ? (x ? 'yes' : 'no') : typeof x === 'number' && MONEY.has(k) ? rupees(x) : String(x).replace(/_/g, ' '));
      return [Array.isArray(v) ? `${LABEL[k]} ${show(v[0])} → ${show(v[1])}` : `${LABEL[k]} ${show(v)}`];
    });
  }).slice(0, 6);
}

export const HistoryPage: React.FC = () => {
  const { toast } = useWs();
  const { data, error, reload, setData } = useReport(() => smartApi.audit());
  const [end, setEnd] = useState(false);
  if (error) return <LoadError message={error} retry={reload} />;
  if (!data) return <Loading />;
  const list = data.entries;
  const more = async () => {
    try {
      const next = await smartApi.audit(list[list.length - 1].seq);
      setData({ entries: [...list, ...next.entries] });
      if (next.entries.length < 50) setEnd(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load more', true);
    }
  };
  const verify = async () => {
    try {
      const r = await smartApi.verifyAudit();
      toast(r.ok ? `All ${r.checked} entries are intact` : `Entry ${r.brokenAt} has been altered`, !r.ok);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not check', true);
    }
  };
  return (
    <div>
      <PageHeader title="Change history" subtitle="Who changed what, and when. Entries cannot be edited or removed." actions={<button className="ws-btn" onClick={() => void verify()}><ShieldCheck size={15} /> Check it is intact</button>} />
      <Card>
        {list.length === 0 ? (
          <Empty icon={<History size={18} />} title="No changes yet" body="Price changes, approvals, payments and stock changes will be listed here from now on." />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {list.map((e) => (
              <li key={e.seq} className="px-4 py-3">
                <div className="flex justify-between gap-3 text-[13.5px]">
                  <span><b className="font-medium">{e.actorName}</b> <span className="ws-muted">· {words(e.action)}{e.detail.override ? ' (credit limit overridden)' : ''}</span></span>
                  <span className="text-[12px] ws-muted whitespace-nowrap">{fmtDateTime(e.at)}</span>
                </div>
                <div className="text-[12.5px] ws-muted mt-0.5">{describe(e).join(' · ')}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {!end && list.length >= 50 && <button className="ws-btn w-full mt-3" onClick={() => void more()}>Show older</button>}
    </div>
  );
};
