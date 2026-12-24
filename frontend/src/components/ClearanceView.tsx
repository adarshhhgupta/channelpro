import React, { useMemo } from 'react';
import { Tag, Timer } from 'lucide-react';
import { useDistributor } from '../context/DistributorContext';
import { demoClearance } from '../lib/demoInsights';
import { DEFAULT_DISCOUNT_RULES, EXPIRY_DISCOUNT_RULES } from '../lib/insights.engine';

export const ClearanceView: React.FC = () => {
  const { products } = useDistributor();
  const { offers, batches } = useMemo(() => demoClearance(products), [products]);
  const discounted = batches.filter((b) => b.discountPercent > 0);
  const expired = batches.filter((b) => b.daysToExpiry !== null && b.daysToExpiry < 0);
  const tiedUp = offers.reduce((s, o) => s + o.quantity * o.listUnitPrice, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="display font-semibold text-lg">Aging Stock & Clearance</h2>
        <p className="mono text-xs text-slate-500">Batch age and expiry drive automatic discounts; the larger of the two rules applies.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Kpi label="Batches on clearance" value={String(discounted.length)} />
        <Kpi label="Stock value on clearance (list)" value={`₹${tiedUp.toLocaleString('en-IN')}`} />
        <Kpi label="Expired batches to quarantine" value={String(expired.length)} tone={expired.length ? 'bad' : undefined} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {offers.length === 0 && (
          <div className="panel-card p-8 text-center mono text-xs text-slate-400 md:col-span-2 xl:col-span-3">
            No aging or short-dated stock right now.
          </div>
        )}
        {offers.map((o) => (
          <div key={o.batchId} className="panel-card overflow-hidden flex flex-col">
            <div className="p-4 space-y-2 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-snug">{o.productName}</div>
                  <div className="mono text-[10.5px] text-slate-500">{o.sku} · batch {o.batchId}</div>
                </div>
                <span className="badge bad shrink-0">-{o.discountPercent}%</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="mono text-lg font-bold text-emerald-800">₹{o.clearanceUnitPrice.toFixed(2)}</span>
                <span className="mono text-xs text-slate-400 line-through">₹{o.listUnitPrice.toFixed(2)}</span>
              </div>
              <div className="mono text-[11px] text-slate-600 flex items-center gap-1.5">
                {o.daysToExpiry !== null && o.daysToExpiry <= 60 ? <Timer size={12} /> : <Tag size={12} />}
                {o.reason}
              </div>
              <div className="mono text-[11px] text-slate-500">{o.quantity} units available at this price</div>
            </div>
          </div>
        ))}
      </div>

          <div className="panel-card overflow-hidden">
            <div className="panel-header">
              <span className="display font-semibold text-sm">All batches (FEFO view)</span>
              <span className="mono text-xs text-slate-500">{batches.length} batches</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[#FCFCFA] mono text-[11px] uppercase tracking-wider text-[var(--ink-soft)]">
                    <th className="p-3">Batch</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3 text-right">Qty</th>
                    <th className="p-3 text-right">Age</th>
                    <th className="p-3 text-right">Expires in</th>
                    <th className="p-3 text-right">Discount</th>
                    <th className="p-3">Rule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {[...batches]
                    .sort((a, b) => (a.daysToExpiry ?? 1e9) - (b.daysToExpiry ?? 1e9))
                    .map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="p-3 mono">{b.id}</td>
                        <td className="p-3 mono">{b.sku}</td>
                        <td className="p-3 text-right mono">{b.quantity}</td>
                        <td className="p-3 text-right mono">{b.ageDays}d</td>
                        <td className={`p-3 text-right mono ${b.daysToExpiry !== null && b.daysToExpiry <= 60 ? 'text-rose-700 font-semibold' : ''}`}>
                          {b.daysToExpiry === null ? '—' : b.daysToExpiry < 0 ? 'EXPIRED' : `${b.daysToExpiry}d`}
                        </td>
                        <td className="p-3 text-right mono font-bold">{b.discountPercent ? `${b.discountPercent}%` : '—'}</td>
                        <td className="p-3 text-slate-600">{b.reason}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel-card p-4 mono text-[11px] text-slate-600 space-y-1">
            <div className="font-semibold text-slate-800">Discount rules</div>
            {DEFAULT_DISCOUNT_RULES.filter((r) => r.discountPercent > 0).map((r) => (
              <div key={r.description}>
                Age {r.minAgeDays}–{r.maxAgeDays > 999 ? '∞' : r.maxAgeDays} days → {r.discountPercent}%
              </div>
            ))}
            {EXPIRY_DISCOUNT_RULES.map((r) => (
              <div key={r.description}>
                Expires within {r.maxDaysToExpiry} days → {r.discountPercent}%
              </div>
            ))}
          </div>
    </div>
  );
};

const Kpi: React.FC<{ label: string; value: string; tone?: 'bad' }> = ({ label, value, tone }) => (
  <div className="panel-card p-4">
    <div className="mono text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
    <div className={`mono text-xl font-bold mt-1 ${tone === 'bad' ? 'text-rose-700' : 'text-slate-900'}`}>{value}</div>
  </div>
);
