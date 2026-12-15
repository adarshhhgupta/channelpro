import React, { useEffect, useState } from 'react';
import { TrendingUp, DollarSign, ShieldAlert } from 'lucide-react';
import { useDistributor } from '../context/DistributorContext';
import { api, ApiProfitLoss } from '../lib/api';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export const ProfitLossView: React.FC = () => {
  const { dataMode, showToast } = useDistributor();
  const [live, setLive] = useState<ApiProfitLoss | null>(null);

  useEffect(() => {
    if (dataMode !== 'live') return;
    api
      .getProfitAndLoss()
      .then(setLive)
      .catch((err) => showToast(err instanceof Error ? err.message : 'Could not load P&L'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataMode]);

  const demoMonthly = [
    { month: 'Mar', revenue: 410, cost: 320, margin: 90 },
    { month: 'Apr', revenue: 445, cost: 345, margin: 100 },
    { month: 'May', revenue: 430, cost: 338, margin: 92 },
    { month: 'Jun', revenue: 460, cost: 358, margin: 102 },
    { month: 'Jul', revenue: 472, cost: 367, margin: 105 },
    { month: 'Aug', revenue: 485, cost: 378, margin: 107 },
  ];

  // Live values arrive in rupees; the chart works in ₹ thousands.
  const monthlyData = live && live.monthlyHistory.length > 0
    ? live.monthlyHistory.map((m) => ({
        month: m.month.split(' ')[0],
        revenue: Math.round(m.revenue / 100) / 10,
        cost: Math.round(m.cost / 100) / 10,
        margin: Math.round(m.margin / 100) / 10,
      }))
    : demoMonthly;
  const chartMax = Math.max(1, ...monthlyData.map((d) => Math.max(d.revenue, d.cost))) * 1.1;
  const snap = live
    ? live.snapshot
    : { revenue: 485000, costOfGoods: 378000, grossMargin: 107000, grossMarginPercent: '22.06', flaggedBadDebt: 21000, netProfit: 86000 };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: 6-Month Visual Bar Chart */}
      <div className="lg:col-span-7 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">{live ? 'Monthly Revenue vs. Cost' : '6-Month Revenue vs. Cost Margin (demo)'}</span>
          <span className="mono text-xs text-slate-500">Values in ₹ Thousands</span>
        </div>
        <div className="p-6 space-y-6">
          <div className="h-64 flex items-end justify-between gap-4 pt-4 border-b border-slate-200">
            {monthlyData.map(d => (
              <div key={d.month} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                <div className="w-full flex items-end justify-center gap-1.5 h-full">
                  {/* Revenue Bar */}
                  <div
                    className="w-5 bg-[var(--slate)] rounded-t-sm transition-all hover:opacity-80"
                    style={{ height: `${(d.revenue / chartMax) * 100}%` }}
                    title={`Revenue: ₹${d.revenue}k`}
                  />
                  {/* Cost Bar */}
                  <div
                    className="w-5 bg-slate-300 rounded-t-sm transition-all hover:opacity-80"
                    style={{ height: `${(d.cost / chartMax) * 100}%` }}
                    title={`Cost: ₹${d.cost}k`}
                  />
                </div>
                <span className="mono text-[11px] text-slate-600 font-semibold">{d.month}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-center gap-6 mono text-xs">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 bg-[var(--slate)] rounded-sm" />
              <span>Revenue</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 bg-slate-300 rounded-sm" />
              <span>Cost of Goods Sold</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Monthly Financial Snapshot */}
      <div className="lg:col-span-5 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">{live ? 'All-Time Financial Snapshot' : 'August 2026 Financial Snapshot (demo)'}</span>
          <span className="badge good mono">{String(snap.grossMarginPercent).replace('%', '')}% MARGIN</span>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600 font-medium">Gross Revenue</span>
            <span className="mono font-bold text-sm text-slate-900">{inr(snap.revenue)}</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600 font-medium">Cost of Goods Sold (COGS)</span>
            <span className="mono font-semibold text-sm text-slate-700">{inr(snap.costOfGoods)}</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100 bg-[var(--green-soft)] p-3 rounded-sm">
            <span className="text-xs font-semibold text-[var(--green)]">Gross Profit Margin</span>
            <span className="mono font-bold text-base text-[var(--green)]">{inr(snap.grossMargin)} ({String(snap.grossMarginPercent).replace('%', '')}%)</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100 bg-[var(--red-soft)] p-3 rounded-sm">
            <span className="text-xs font-semibold text-[var(--red)]">Flagged Bad Debt Risk</span>
            <span className="mono font-bold text-sm text-[var(--red)]">-{inr(snap.flaggedBadDebt)}</span>
          </div>

          <div className="pt-2 flex justify-between items-center">
            <span className="display font-bold text-sm text-slate-900">Net Operational Profit</span>
            <span className="mono font-bold text-lg text-slate-900">{inr(snap.netProfit)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
