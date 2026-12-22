import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, TrendingUp } from 'lucide-react';
import { ProductForecast, smartApi } from '../api';
import { Badge, Card, Empty, Kpi, PageHeader, rupees, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';
import { LoadError, Loading, useReport } from './useReport';

const CONFIDENCE = { good: { tone: 'good', label: 'Reliable' }, fair: { tone: 'warn', label: 'Rough guide' }, low: { tone: 'plain', label: 'Too little data' } } as const;

export const ForecastPage: React.FC = () => {
  const { view, run } = useOwner();
  const { data, error, reload } = useReport(smartApi.forecast);
  const [open, setOpen] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const confirm = useConfirm();
  const product = useMemo(() => new Map(view.products.map((p) => [p.id, p])), [view.products]);

  if (error) return <LoadError message={error} retry={reload} />;
  if (!data) return <Loading text="Studying your past orders…" />;
  const amount = (p: ProductForecast) => (qty[p.productId] !== undefined ? Math.max(0, Math.floor(Number(qty[p.productId])) || 0) : p.suggestedQty);
  const rows = data.products
    .filter((p) => product.has(p.productId))
    .sort((a, b) => Number(b.suggestedQty > 0) - Number(a.suggestedQty > 0) || (a.daysOfCover ?? 9999) - (b.daysOfCover ?? 9999));
  const toOrder = rows.filter((r) => amount(r) > 0 && (r.suggestedQty > 0 || qty[r.productId] !== undefined));
  const cost = toOrder.reduce((t, r) => t + amount(r) * (product.get(r.productId)?.costPrice || 0), 0);
  const makers = new Map<string, ProductForecast[]>();
  for (const r of toOrder) {
    const m = product.get(r.productId)?.manufacturerId;
    if (m) makers.set(m, [...(makers.get(m) || []), r]);
  }

  const send = async () => {
    const names = [...makers.keys()].map((id) => view.manufacturers.find((m) => m.id === id)?.name).join(', ');
    if (!(await confirm.ask(`Send ${makers.size} purchase order${makers.size > 1 ? 's' : ''} to ${names}, for ${rupees(cost)} in total?`))) return;
    for (const [manufacturerId, items] of makers) {
      const po = await run('createPurchaseOrder', { manufacturerId, items: items.map((i) => ({ productId: i.productId, qty: amount(i) })), note: 'From the demand forecast' }, 'Purchase orders sent');
      if (!po) break;
    }
    setQty({});
    reload();
  };

  return (
    <div>
      <PageHeader
        title="Forecast & reorder"
        subtitle="What you are likely to sell in the next four weeks, and what to order before it runs out."
        actions={
          <button className="ws-btn ws-btn-primary" disabled={!makers.size} onClick={() => void send()}>
            Send purchase orders{cost ? ` · ${rupees(cost)}` : ''}
          </button>
        }
      />
      <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <Kpi label="Order now" value={String(rows.filter((r) => r.suggestedQty > 0).length)} hint="products that would run short" tone={rows.some((r) => r.suggestedQty > 0) ? 'warn' : 'good'} />
        <Kpi label="Typical forecast error" value={data.overall.errorPct === null ? '-' : `${data.overall.errorPct}%`} hint={data.overall.naiveErrorPct === null ? 'needs about 9 weeks of orders to measure' : `${data.overall.naiveErrorPct}% if you just repeat last week`} />
        <Kpi label="History used" value={`${data.weeks} weeks`} hint={`${data.overall.backtests} past weeks re-tested`} />
      </div>
      <Card>
        {rows.length === 0 ? (
          <Empty icon={<TrendingUp size={18} />} title="No products yet" body="Add products and take a few orders. Forecasts start as soon as there is something to learn from." />
        ) : (
          <div className="overflow-x-auto">
            <table className="ws-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="ws-num">In stock</th>
                  <th className="ws-num">Sells per week</th>
                  <th className="ws-num">Lasts</th>
                  <th>Forecast</th>
                  <th className="ws-num">Order</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const p = product.get(r.productId)!;
                  const c = CONFIDENCE[r.confidence];
                  const isOpen = open === r.productId;
                  return (
                    <React.Fragment key={r.productId}>
                      <tr>
                        <td>
                          <button className="flex items-center gap-1.5 text-left font-medium" onClick={() => setOpen(isOpen ? null : r.productId)} aria-expanded={isOpen}>
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {p.name}
                          </button>
                        </td>
                        <td className="ws-num">{p.stock.toLocaleString('en-IN')}</td>
                        <td className="ws-num">{Math.round(r.dailyDemand * 7).toLocaleString('en-IN')}</td>
                        <td className={`ws-num ${r.suggestedQty > 0 ? 'text-[var(--red)] font-medium' : ''}`}>{r.daysOfCover === null ? '-' : r.daysOfCover > 180 ? '180+ days' : `${Math.round(r.daysOfCover)} days`}</td>
                        <td><Badge tone={c.tone}>{c.label}</Badge></td>
                        <td className="ws-num">
                          <input className="ws-input text-right" style={{ width: 84, height: 30 }} inputMode="numeric" value={qty[r.productId] ?? String(r.suggestedQty)} onChange={(e) => setQty({ ...qty, [r.productId]: e.target.value.replace(/\D/g, '') })} aria-label={`Order quantity of ${p.name}`} disabled={!p.manufacturerId} />
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={6} className="bg-[var(--panel-2)]">
                            <div className="grid md:grid-cols-[1.4fr_1fr] gap-5 py-2">
                              <Chart f={r} />
                              <div className="text-[12.5px] space-y-2 whitespace-normal">
                                <p>{r.reason}</p>
                                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 ws-muted">
                                  <dt>Safety stock</dt><dd>{r.safetyStock}</dd>
                                  <dt>Method that fits best</dt><dd>{r.model}</dd>
                                  <dt>Error on past weeks</dt><dd>{r.errorPct === null ? 'not enough history' : `${r.errorPct}%`}</dd>
                                  <dt>Weeks of history</dt><dd>{r.weeksOfHistory}</dd>
                                </dl>
                                {!p.manufacturerId && <p className="text-[var(--amber)]">Set this product's manufacturer to order it from here.</p>}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {confirm.node}
    </div>
  );
};

/** Past weeks as bars, the coming four as a line inside its likely range. */
const Chart: React.FC<{ f: ProductForecast }> = ({ f }) => {
  const [hover, setHover] = useState<number | null>(null);
  const n = f.history.length + f.forecast.length;
  const max = Math.max(1, ...f.history, ...f.high);
  const W = 520, H = 170, base = 140;
  const step = W / n;
  const x = (i: number) => i * step + step / 2;
  const y = (v: number) => base - (v / max) * 122;
  const k = f.history.length;
  const band = `${f.high.map((v, i) => `${x(k + i)},${y(v)}`).join(' ')} ${[...f.low].map((v, i) => `${x(k + i)},${y(v)}`).reverse().join(' ')}`;
  const label = (i: number) => (i < k ? `${k - i === 1 ? 'Last week' : `${k - i} weeks ago`}: ${f.history[i]} sold` : `Week ${i - k + 1} from now: about ${f.forecast[i - k]} (likely ${f.low[i - k]} to ${f.high[i - k]})`);
  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Weekly sales and forecast. ${label(k)}`} onMouseLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={base} y2={base} stroke="var(--line-strong)" />
        {f.history.map((v, i) => (
          <rect key={i} x={x(i) - step * 0.34} width={step * 0.68} y={y(v)} height={base - y(v)} rx={2} fill="var(--ink-faint)" opacity={hover === null || hover === i ? 1 : 0.5} />
        ))}
        <polygon points={band} fill="var(--accent)" opacity={0.22} />
        <polyline points={f.forecast.map((v, i) => `${x(k + i)},${y(v)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
        {f.forecast.map((v, i) => <circle key={i} cx={x(k + i)} cy={y(v)} r={4} fill="var(--accent)" stroke="var(--panel-2)" strokeWidth={2} />)}
        {Array.from({ length: n }, (_, i) => <rect key={i} x={i * step} y={0} width={step} height={base} fill="transparent" onMouseEnter={() => setHover(i)} />)}
        <text x={2} y={H - 10} fontSize={11.5} fill="var(--ink-soft)">Past {k} weeks</text>
        <text x={W - 2} y={H - 10} fontSize={11.5} fill="var(--ink-soft)" textAnchor="end">Next 4 weeks</text>
      </svg>
      <figcaption className="text-[12px] ws-muted h-5">{hover !== null ? label(hover) : 'Bars: sold each week. Line: forecast with its likely range.'}</figcaption>
    </figure>
  );
};
