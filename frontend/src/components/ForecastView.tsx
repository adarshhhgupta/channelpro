import React, { useEffect, useMemo, useState } from 'react';
import { LineChart, RefreshCw } from 'lucide-react';
import { useDistributor } from '../context/DistributorContext';
import { api, ApiSkuForecast } from '../lib/api';
import { demoForecasts } from '../lib/demoInsights';

const W = 720;
const H = 260;
const PAD = { l: 44, r: 16, t: 16, b: 30 };

function weekLabel(offset: number): string {
  if (offset === 0) return 'now';
  return offset > 0 ? `+${offset}w` : `${offset}w`;
}

const ForecastChart: React.FC<{ f: ApiSkuForecast }> = ({ f }) => {
  const n = f.history.length;
  const total = n + f.forecast.length;
  const holdout = f.backtest.actual.length;
  const values = [...f.history, ...f.forecast, ...f.backtest.predicted, ...f.fitted.filter((v): v is number => v !== null)];
  const max = Math.max(10, ...values) * 1.12;
  const x = (i: number) => PAD.l + (i / (total - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const path = (pts: [number, number][]) => pts.map(([i, v], k) => `${k === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const historyPath = path(f.history.map((v, i) => [i, v]));
  const fittedPts = f.fitted.map((v, i) => [i, v] as [number, number | null]).filter((p): p is [number, number] => p[1] !== null);
  const backtestPath = path(f.backtest.predicted.map((v, k) => [n - holdout + k, v]));
  const forecastPts: [number, number][] = [[n - 1, f.history[n - 1]], ...f.forecast.map((v, k) => [n + k, v] as [number, number])];
  const ticks = 4;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Weekly demand and forecast for ${f.productName}`}>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = (max / ticks) * i;
        return (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--line)' }} />
            <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" style={{ fill: 'var(--ink-soft)' }} fontFamily="monospace">
              {Math.round(v)}
            </text>
          </g>
        );
      })}
      <rect x={x(n - 1)} y={PAD.t} width={x(total - 1) - x(n - 1)} height={H - PAD.t - PAD.b} fill="rgba(201,161,92,0.08)" />
      <rect x={x(n - holdout)} y={PAD.t} width={x(n - 1) - x(n - holdout)} height={H - PAD.t - PAD.b} style={{ fill: 'var(--slate-soft)' }} />
      <path d={path(fittedPts)} fill="none" stroke="#46637A" strokeWidth="1.25" strokeDasharray="3 3" opacity="0.7" />
      <path d={historyPath} fill="none" style={{ stroke: 'var(--ink)' }} strokeWidth="2" />
      {f.history.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="2.5" style={{ fill: 'var(--ink)' }} />
      ))}
      <path d={backtestPath} fill="none" stroke="#B45309" strokeWidth="2" strokeDasharray="5 3" />
      <path d={path(forecastPts)} fill="none" stroke="#C9A15C" strokeWidth="2.5" strokeDasharray="6 4" />
      {f.forecast.map((v, k) => (
        <g key={k}>
          <circle cx={x(n + k)} cy={y(v)} r="3.5" fill="#C9A15C" />
          <text x={x(n + k)} y={y(v) - 8} textAnchor="middle" fontSize="10" fill="#8A6A2F" fontFamily="monospace">
            {v}
          </text>
        </g>
      ))}
      {Array.from({ length: total }, (_, i) => i)
        .filter((i) => i % 2 === 1 || i === n - 1)
        .map((i) => (
          <text key={i} x={x(i)} y={H - 10} textAnchor="middle" fontSize="10" style={{ fill: 'var(--ink-soft)' }} fontFamily="monospace">
            {weekLabel(i - (n - 1))}
          </text>
        ))}
    </svg>
  );
};

export const ForecastView: React.FC = () => {
  const { products, dataMode, showToast } = useDistributor();
  const [forecasts, setForecasts] = useState<ApiSkuForecast[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (dataMode !== 'live') {
      setForecasts(demoForecasts(products));
      return;
    }
    setLoading(true);
    try {
      const res = await api.getForecasts();
      setForecasts(res.forecasts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load forecasts');
      setForecasts(demoForecasts(products));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataMode, products.length]);

  useEffect(() => {
    if (forecasts.length > 0 && !forecasts.some((f) => f.sku === selected)) setSelected(forecasts[0].sku);
  }, [forecasts, selected]);

  const current = useMemo(() => forecasts.find((f) => f.sku === selected), [forecasts, selected]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="display font-semibold text-lg">Demand Forecast</h2>
          <p className="mono text-xs text-slate-500">
            Holt's linear exponential smoothing on weekly order demand · 4-week horizon · backtested on the last 4 weeks
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="px-3 py-1.5 border border-[var(--line)] rounded-sm mono text-xs hover:bg-slate-100 inline-flex items-center gap-1.5 self-start"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 panel-card overflow-hidden">
          <div className="panel-header">
            <span className="display font-semibold text-sm">SKUs</span>
            <span className="mono text-xs text-slate-500">next 4 wks</span>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {forecasts.map((f) => {
              const next4 = f.forecast.reduce((a, b) => a + b, 0);
              const cover = f.avgWeeklyForecast > 0 ? f.currentStock / f.avgWeeklyForecast : Infinity;
              return (
                <button
                  key={f.sku}
                  onClick={() => setSelected(f.sku)}
                  className={`w-full text-left p-3.5 transition-colors ${f.sku === selected ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{f.productName}</span>
                    <span className="mono text-xs font-bold">{next4}</span>
                  </div>
                  <div className="flex items-center justify-between mono text-[10.5px] text-slate-500 mt-0.5">
                    <span>{f.sku}</span>
                    <span className={cover < 2 ? 'text-rose-700 font-semibold' : ''}>
                      {Number.isFinite(cover) ? `${cover.toFixed(1)} wks cover` : '—'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 panel-card overflow-hidden">
          {current ? (
            <>
              <div className="panel-header">
                <div className="flex items-center gap-2 min-w-0">
                  <LineChart size={16} className="text-[var(--slate)] shrink-0" />
                  <span className="display font-semibold text-sm truncate">{current.productName}</span>
                </div>
                {current.source === 'synthetic-demo' ? (
                  <span className="badge warn mono" title="Fewer than 4 weeks of real orders, so a seeded demo history is used">
                    DEMO HISTORY
                  </span>
                ) : (
                  <span className="badge good mono">REAL ORDERS</span>
                )}
              </div>
              <div className="p-4 sm:p-6 space-y-4">
                <ForecastChart f={current} />
                <div className="flex flex-wrap gap-x-5 gap-y-2 mono text-[11px] text-slate-600">
                  <Legend color="var(--ink)" label="Actual weekly demand" />
                  <Legend color="#46637A" label="Model fit" dashed />
                  <Legend color="#B45309" label="Backtest prediction" dashed />
                  <Legend color="#C9A15C" label="Forecast" dashed />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Stat label="Avg weekly forecast" value={current.avgWeeklyForecast.toFixed(1)} />
                  <Stat label="Trend / week" value={`${current.trend >= 0 ? '+' : ''}${current.trend.toFixed(1)}`} />
                  <Stat
                    label="Backtest MAPE"
                    value={current.backtest.mape === null ? '—' : `${current.backtest.mape.toFixed(1)}%`}
                    tone={current.backtest.mape !== null && current.backtest.mape > 30 ? 'bad' : 'good'}
                  />
                  <Stat label="On hand" value={String(current.currentStock)} />
                </div>
                <p className="mono text-[10.5px] text-slate-500">
                  α = {current.alpha}, β = {current.beta}. MAPE compares the model trained without the shaded blue weeks against what actually sold in them.
                </p>
              </div>
            </>
          ) : (
            <div className="p-10 text-center mono text-xs text-slate-400">Loading forecasts…</div>
          )}
        </div>
      </div>
    </div>
  );
};

const Legend: React.FC<{ color: string; label: string; dashed?: boolean }> = ({ color, label, dashed }) => (
  <span className="inline-flex items-center gap-1.5">
    <svg width="18" height="6" aria-hidden="true">
      <line x1="0" y1="3" x2="18" y2="3" style={{ stroke: color }} strokeWidth="2" strokeDasharray={dashed ? '4 3' : undefined} />
    </svg>
    {label}
  </span>
);

export const Stat: React.FC<{ label: string; value: string; tone?: 'good' | 'bad' }> = ({ label, value, tone }) => (
  <div className="border border-[var(--line)] rounded-sm p-3">
    <div className="mono text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
    <div className={`mono text-base font-bold mt-0.5 ${tone === 'bad' ? 'text-rose-700' : tone === 'good' ? 'text-emerald-800' : 'text-slate-900'}`}>
      {value}
    </div>
  </div>
);
