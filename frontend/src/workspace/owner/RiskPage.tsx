import React from 'react';
import { Banknote, Boxes, ShieldCheck, ShoppingCart } from 'lucide-react';
import { smartApi } from '../api';
import { Badge, Card, Empty, fmtDate, PageHeader, rupees } from '../ui';
import { LoadError, Loading, useReport } from './useReport';

const ICON = { order: <ShoppingCart size={16} />, stock: <Boxes size={16} />, cash: <Banknote size={16} /> };

export const RiskPage: React.FC = () => {
  const { data, error, reload } = useReport(smartApi.risk);
  if (error) return <LoadError message={error} retry={reload} />;
  if (!data) return <Loading text="Checking orders, stock and payments…" />;
  return (
    <div className="space-y-5">
      <PageHeader title="Risk alerts" subtitle="Things worth a second look. An alert is a reason to ask, not proof that someone did wrong." />
      <Card title={`To check · ${data.alerts.length}`}>
        {data.alerts.length === 0 ? (
          <Empty icon={<ShieldCheck size={18} />} title="Nothing unusual in the last 30 days" body="ChannelPro watches for orders far from the usual size, large stock write-offs, and cash that has not been deposited." />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {data.alerts.map((a) => (
              <li key={a.id} className="flex gap-3 px-4 py-3.5">
                <span className={`mt-0.5 ${a.severity === 'high' ? 'text-[var(--red)]' : 'text-[var(--amber)]'}`}>{ICON[a.kind]}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] font-medium">{a.title}</div>
                  <div className="text-[12.5px] ws-muted mt-0.5">{a.why.join('. ')}</div>
                </div>
                <span className="text-[12px] ws-muted whitespace-nowrap">{fmtDate(a.date)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Who may pay late">
        {data.shops.length === 0 ? (
          <Empty title="No shop owes you money" />
        ) : (
          <div className="overflow-x-auto">
            <table className="ws-table ws-cards">
              <thead>
                <tr><th>Shop</th><th className="ws-num">Owes</th><th className="ws-num">Chance of paying late</th><th>Why</th></tr>
              </thead>
              <tbody>
                {data.shops.map((s) => (
                  <tr key={s.shopId}>
                    <td className="c-main font-medium">{s.name}</td>
                    <td className="c-side ws-num">{rupees(s.outstanding)}</td>
                    <td data-l="Chance of paying late" className="ws-num"><Badge tone={s.level === 'high' ? 'bad' : s.level === 'medium' ? 'warn' : 'good'}>{Math.round(s.lateChance * 100)}%</Badge></td>
                    <td className="c-line text-[12.5px] ws-muted">{s.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="px-4 py-3 text-[12px] ws-muted border-t border-[var(--line)]">
          {data.model.kind === 'learned'
            ? `Learned from ${data.model.bills} past bills. On newer bills it had not seen, it ranked a late bill above an on-time one ${Math.round((data.model.auc || 0) * 100)}% of the time.`
            : `Based on each shop's own record across ${data.model.bills} past bills. A learned model takes over once there is enough history and it proves more accurate.`}
        </p>
      </Card>
    </div>
  );
};
