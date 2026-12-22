import React, { useState } from 'react';
import { ExternalLink, Map as MapIcon } from 'lucide-react';
import { RoutePlan, smartApi } from '../api';
import { Card, Empty, Field, Kpi, PageHeader } from '../ui';
import { useOwner } from './OwnerConsole';

const COLORS = ['var(--accent)', 'var(--green)', 'var(--slate)', 'var(--red)', 'var(--amber)', 'var(--ink)'];

export const RoutesPage: React.FC = () => {
  const { view, run, toast } = useOwner();
  const ready = view.orders.filter((o) => o.status === 'approved' || o.status === 'out_for_delivery');
  const vans = view.accounts.filter((a) => a.role === 'staff' && a.active && a.staffCategory === 'delivery');
  const [orders, setOrders] = useState(() => new Set(ready.map((o) => o.id)));
  const [staff, setStaff] = useState(() => new Set(vans.map((v) => v.id)));
  const [warehouseId, setWarehouse] = useState(view.warehouses[0]?.id || '');
  const [capacity, setCapacity] = useState('');
  const [plan, setPlan] = useState<RoutePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const shop = (id: string) => view.retailers.find((r) => r.id === id);
  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  const make = async () => {
    setBusy(true);
    try {
      setPlan(await smartApi.planRoutes({ warehouseId, staffIds: [...staff], orderIds: ready.filter((o) => orders.has(o.id)).map((o) => o.id), capacity: Number(capacity) || 0 }));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not plan the routes', true);
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    if (!plan) return;
    const ok = await run('dispatchRoutes', { routes: plan.routes.map((r) => ({ staffId: r.staffId, orderIds: r.stops.map((s) => s.orderId) })) }, 'Routes sent. Each delivery agent sees their stops in order.');
    if (ok) setPlan(null);
  };

  return (
    <div>
      <PageHeader title="Delivery routes" subtitle="Choose today's deliveries and who is driving. ChannelPro finds a short round trip for each van." />
      {ready.length === 0 ? (
        <Card><Empty icon={<MapIcon size={18} />} title="Nothing to deliver" body="Approved orders show up here, ready to be planned." /></Card>
      ) : (
        <div className="grid lg:grid-cols-[320px_1fr] gap-4 items-start">
          <Card pad>
            <div className="space-y-4">
              <Field label="Vans leave from">
                <select className="ws-input" value={warehouseId} onChange={(e) => setWarehouse(e.target.value)}>
                  {view.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.lat == null ? ' (no map location)' : ''}</option>)}
                </select>
              </Field>
              <fieldset>
                <legend className="ws-label">Delivery agents</legend>
                {vans.length === 0 && <p className="text-[12.5px] ws-muted">Add a delivery agent in Team & attendance first.</p>}
                {vans.map((v) => (
                  <label key={v.id} className="flex items-center gap-2 py-1 text-[13px]"><input type="checkbox" checked={staff.has(v.id)} onChange={() => setStaff(toggle(staff, v.id))} /> {v.name}</label>
                ))}
              </fieldset>
              <Field label="Most units one van can carry (optional)">
                <input className="ws-input" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ''))} placeholder="No limit" />
              </Field>
              <fieldset>
                <legend className="ws-label">Orders</legend>
                <div className="max-h-[260px] overflow-y-auto">
                  {ready.map((o) => (
                    <label key={o.id} className="flex items-start gap-2 py-1 text-[13px]">
                      <input type="checkbox" className="mt-1" checked={orders.has(o.id)} onChange={() => setOrders(toggle(orders, o.id))} />
                      <span>{shop(o.retailerId)?.shopName} <span className="ws-muted">{o.number}{shop(o.retailerId)?.lat == null ? ' · no map location' : ''}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button className="ws-btn ws-btn-primary w-full" disabled={busy || !staff.size || !orders.size} onClick={() => void make()}>{busy ? 'Planning…' : 'Plan routes'}</button>
            </div>
          </Card>
          {!plan ? (
            <Card><Empty icon={<MapIcon size={18} />} title="No plan yet" body="Shops need a map location. Add it when editing a shop, or ask your team to save it while they are there." /></Card>
          ) : (
            <div className="space-y-4">
              {(plan.missingLocation.length > 0 || plan.unassigned.length > 0) && (
                <div className="rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] px-4 py-3 text-[13px]" role="alert">
                  {plan.missingLocation.length > 0 && <div>Left out, no map location: {plan.missingLocation.map((m) => m.shopName).join(', ')}</div>}
                  {plan.unassigned.length > 0 && <div>Does not fit in the vans: {plan.unassigned.join(', ')}</div>}
                </div>
              )}
              {plan.routes.length > 0 && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Kpi label="Planned distance" value={`${plan.totalKm} km`} hint="estimate from straight lines, not live traffic" />
                    <Kpi label="In the order listed" value={`${plan.unplannedKm} km`} hint={plan.unplannedKm > plan.totalKm ? `${Math.round((1 - plan.totalKm / plan.unplannedKm) * 100)}% shorter when planned` : 'already the shortest'} tone={plan.unplannedKm > plan.totalKm ? 'good' : undefined} />
                  </div>
                  <Card title="Routes" action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => void send()}>Send to delivery agents</button>}>
                    <Sketch plan={plan} />
                    <div className="grid md:grid-cols-2 gap-4 p-4 border-t border-[var(--line)]">
                      {plan.routes.map((r, i) => (
                        <div key={r.staffId}>
                          <div className="flex items-center gap-2 text-[13.5px] font-semibold">
                            <span className="w-3 h-3 rounded-full" style={{ background: COLORS[i % COLORS.length] }} /> {r.staffName}
                            <span className="ws-muted font-normal">{r.km} km · {r.units} units</span>
                          </div>
                          <ol className="mt-2 space-y-1 text-[13px] list-decimal pl-5">
                            {r.stops.map((s) => <li key={s.orderId}>{s.shopName} <span className="ws-muted">{s.number}</span></li>)}
                          </ol>
                          <a className="ws-btn ws-btn-sm mt-2" target="_blank" rel="noreferrer" href={mapsLink(plan, i)}><ExternalLink size={12} /> Open in Google Maps</a>
                        </div>
                      ))}
                    </div>
                  </Card>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Google Maps accepts at most nine stops between start and end. */
export function mapsLink(plan: RoutePlan, i: number): string {
  const at = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`;
  const via = plan.routes[i].stops.slice(0, 9).map(at).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${at(plan.depot)}&destination=${at(plan.depot)}&waypoints=${encodeURIComponent(via)}&travelmode=driving`;
}

const Sketch: React.FC<{ plan: RoutePlan }> = ({ plan }) => {
  const pts = [plan.depot, ...plan.routes.flatMap((r) => r.stops)];
  const W = 640, H = 300, pad = 34;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats), minLng = Math.min(...lngs);
  const squash = Math.cos((minLat * Math.PI) / 180);
  const span = Math.max((Math.max(...lngs) - minLng) * squash * (H / W), Math.max(...lats) - minLat, 0.002);
  const scale = (H - pad * 2) / span;
  const x = (p: { lng: number }) => pad + (W - pad * 2 - (Math.max(...lngs) - minLng) * squash * scale) / 2 + (p.lng - minLng) * squash * scale;
  const y = (p: { lat: number }) => H - pad - (p.lat - minLat) * scale;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Sketch of ${plan.routes.length} routes from ${plan.depot.name}`}>
      {plan.routes.map((r, i) => (
        <polyline key={r.staffId} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth={2.5} strokeLinejoin="round" opacity={0.8} points={[plan.depot, ...r.stops, plan.depot].map((p) => `${x(p)},${y(p)}`).join(' ')} />
      ))}
      {plan.routes.flatMap((r, i) => r.stops.map((s, k) => (
        <g key={s.orderId}>
          <circle cx={x(s)} cy={y(s)} r={10} fill={COLORS[i % COLORS.length]} stroke="var(--panel)" strokeWidth={2} />
          <text x={x(s)} y={y(s) + 3.8} fontSize={11} fontWeight={600} textAnchor="middle" fill="var(--panel)">{k + 1}</text>
          <title>{s.shopName}</title>
        </g>
      )))}
      <rect x={x(plan.depot) - 8} y={y(plan.depot) - 8} width={16} height={16} rx={3} fill="var(--ink)" stroke="var(--panel)" strokeWidth={2} />
      <text x={x(plan.depot) + 13} y={y(plan.depot) - 8} fontSize={12} fontWeight={600} fill="var(--ink)">{plan.depot.name}</text>
    </svg>
  );
};
