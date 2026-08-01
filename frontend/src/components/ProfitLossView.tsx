import React from 'react';
import { TrendingUp, DollarSign, ShieldAlert } from 'lucide-react';

export const ProfitLossView: React.FC = () => {
  const monthlyData = [
    { month: 'Mar', revenue: 410, cost: 320, margin: 90 },
    { month: 'Apr', revenue: 445, cost: 345, margin: 100 },
    { month: 'May', revenue: 430, cost: 338, margin: 92 },
    { month: 'Jun', revenue: 460, cost: 358, margin: 102 },
    { month: 'Jul', revenue: 472, cost: 367, margin: 105 },
    { month: 'Aug', revenue: 485, cost: 378, margin: 107 },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: 6-Month Visual Bar Chart */}
      <div className="lg:col-span-7 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">6-Month Revenue vs. Cost Margin</span>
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
                    style={{ height: `${(d.revenue / 500) * 100}%` }}
                    title={`Revenue: ₹${d.revenue}k`}
                  />
                  {/* Cost Bar */}
                  <div
                    className="w-5 bg-slate-300 rounded-t-sm transition-all hover:opacity-80"
                    style={{ height: `${(d.cost / 500) * 100}%` }}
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
          <span className="display font-semibold text-sm">August 2026 Financial Snapshot</span>
          <span className="badge good mono">22.06% MARGIN</span>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600 font-medium">Gross Revenue</span>
            <span className="mono font-bold text-sm text-slate-900">₹4,85,000</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600 font-medium">Cost of Goods Sold (COGS)</span>
            <span className="mono font-semibold text-sm text-slate-700">₹3,78,000</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100 bg-[var(--green-soft)] p-3 rounded-sm">
            <span className="text-xs font-semibold text-[var(--green)]">Gross Profit Margin</span>
            <span className="mono font-bold text-base text-[var(--green)]">₹1,07,000 (22.06%)</span>
          </div>

          <div className="flex justify-between items-center pb-3 border-b border-slate-100 bg-[var(--red-soft)] p-3 rounded-sm">
            <span className="text-xs font-semibold text-[var(--red)]">Flagged Bad Debt Risk</span>
            <span className="mono font-bold text-sm text-[var(--red)]">-₹21,000</span>
          </div>

          <div className="pt-2 flex justify-between items-center">
            <span className="display font-bold text-sm text-slate-900">Net Operational Profit</span>
            <span className="mono font-bold text-lg text-slate-900">₹86,000</span>
          </div>
        </div>
      </div>
    </div>
  );
};
