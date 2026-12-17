import React from 'react';
import { AlertTriangle, ArrowRight, Banknote, CheckCircle2, Circle, IndianRupee, Package, ShoppingCart, Wallet } from 'lucide-react';
import { Avatar, Badge, Bar, Card, CATEGORY_LABEL, Empty, fmtDate, fmtTime, greeting, Kpi, rupees, timeAgo } from '../ui';
import { OwnerPage, useOwner } from './OwnerConsole';

export const OverviewPage: React.FC<{ go: (p: OwnerPage) => void }> = ({ go }) => {
  const { view } = useOwner();
  const d = view.dashboard;
  const s = d.setup;
  const steps: { done: boolean; label: string; body: string; page: OwnerPage }[] = [
    { done: s.warehouse, label: 'Add your godown', body: 'Name, location and how many units it can hold', page: 'inventory' },
    { done: s.manufacturer, label: 'Add manufacturers', body: 'The companies you buy from', page: 'purchases' },
    { done: s.product, label: 'Add products', body: 'Selling price, cost price and reorder level', page: 'inventory' },
    { done: s.stock, label: 'Enter opening stock', body: 'What is in each godown today', page: 'inventory' },
    { done: s.retailer, label: 'Add retail shops', body: 'Shops you supply, with credit limits', page: 'shops' },
    { done: s.staff, label: 'Add your team', body: 'Each person gets a phone + PIN login', page: 'team' },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const maxDay = Math.max(1, ...d.last7.map((x) => Math.max(x.sales, x.collected)));
  const present = d.staffToday.filter((x) => x.checkIn).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="ws-h1">
            {greeting()}, {view.me.name.split(' ')[0]}
          </h1>
          <p className="text-[13px] ws-muted mt-1">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })} · {present} of {d.staffToday.length} staff checked in
          </p>
        </div>
        {d.ordersToApprove > 0 && (
          <button onClick={() => go('orders')} className="ws-btn ws-btn-accent">
            {d.ordersToApprove} order{d.ordersToApprove > 1 ? 's' : ''} to approve <ArrowRight size={14} />
          </button>
        )}
      </div>

      {doneCount < steps.length && (
        <Card title={`Set up your workspace · ${doneCount} of ${steps.length} done`} action={<span className="text-[12px] ws-muted">about 10 minutes</span>}>
          <div className="px-5 pt-3">
            <Bar value={doneCount} max={steps.length} />
          </div>
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 p-4">
            {steps.map((x) => (
              <li key={x.label}>
                <button onClick={() => go(x.page)} className={`w-full text-left flex gap-3 p-3 rounded-lg border ${x.done ? 'border-transparent bg-[var(--green-soft)]' : 'border-[var(--line)] hover:border-[var(--ink-faint)]'}`}>
                  {x.done ? <CheckCircle2 size={18} className="text-[var(--green)] shrink-0" /> : <Circle size={18} className="ws-faint shrink-0" />}
                  <span>
                    <span className={`block text-[13px] font-medium ${x.done ? 'line-through opacity-70' : ''}`}>{x.label}</span>
                    <span className="block text-[11.5px] ws-muted">{x.body}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Sales today" value={rupees(d.salesToday)} hint={`${rupees(d.month.sales)} this month`} icon={<IndianRupee size={15} />} onClick={() => go('money')} />
        <Kpi label="Collected today" value={rupees(d.collectedToday)} hint={d.cashWithStaff ? `${rupees(d.cashWithStaff)} cash still with staff` : 'all cash deposited'} tone={d.cashWithStaff ? 'warn' : 'good'} icon={<Banknote size={15} />} onClick={() => go('money')} />
        <Kpi label="Shops owe you" value={rupees(d.outstanding)} hint={d.overdue ? `${rupees(d.overdue)} overdue` : 'nothing overdue'} tone={d.overdue ? 'bad' : 'good'} icon={<Wallet size={15} />} onClick={() => go('shops')} />
        <Kpi label="Profit this month" value={rupees(d.month.netProfit)} hint={`after ${rupees(d.month.expenses)} expenses`} tone={d.month.netProfit >= 0 ? 'good' : 'bad'} icon={<BarChart icon />} onClick={() => go('money')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Last 7 days" className="lg:col-span-2" action={<span className="flex gap-3 text-[11.5px] ws-muted"><Legend color="var(--ink)" label="Sales" /><Legend color="var(--accent)" label="Collected" /></span>}>
          <div className="px-5 pt-5 pb-4">
            <div className="h-44 flex items-end gap-2 sm:gap-4">
              {d.last7.map((x) => (
                <div key={x.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-full">
                    <div className="w-1/2 max-w-[22px] rounded-t bg-[var(--ink)] transition-all" style={{ height: `${(x.sales / maxDay) * 100}%`, minHeight: x.sales ? 3 : 0 }} title={`Sales ${rupees(x.sales)}`} />
                    <div className="w-1/2 max-w-[22px] rounded-t bg-[var(--accent)] transition-all" style={{ height: `${(x.collected / maxDay) * 100}%`, minHeight: x.collected ? 3 : 0 }} title={`Collected ${rupees(x.collected)}`} />
                  </div>
                  <span className="text-[10.5px] ws-faint">{fmtDate(x.date)}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card title="Godown space" action={<button className="ws-btn ws-btn-sm" onClick={() => go('inventory')}>Manage</button>}>
          {d.warehouses.length === 0 ? (
            <Empty icon={<Package size={18} />} title="No godown yet" action={<button className="ws-btn ws-btn-sm ws-btn-primary" onClick={() => go('inventory')}>Add godown</button>} />
          ) : (
            <ul className="p-5 space-y-4">
              {d.warehouses.map((w) => (
                <li key={w.id}>
                  <div className="flex justify-between text-[13px] mb-1.5">
                    <span className="font-medium">{w.name}</span>
                    <span className="ws-muted tabular-nums">
                      {w.used.toLocaleString('en-IN')} / {w.capacity.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <Bar value={w.used} max={w.capacity} />
                  <div className="text-[11px] ws-faint mt-1">{Math.round((w.used / w.capacity) * 100)}% full · {(w.capacity - w.used).toLocaleString('en-IN')} units free</div>
                </li>
              ))}
              <li className="text-[12px] ws-muted pt-1 border-t border-[var(--line)]">Stock value at cost: <b className="text-[var(--ink)]">{rupees(d.stockValue)}</b></li>
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Team today" className="lg:col-span-2" action={<button className="ws-btn ws-btn-sm" onClick={() => go('team')}>Open team</button>}>
          {d.staffToday.length === 0 ? (
            <Empty title="No staff yet" body="Add your delivery agents, salespeople, collectors and godown staff. Each gets their own phone login." action={<button className="ws-btn ws-btn-sm ws-btn-primary" onClick={() => go('team')}>Add staff</button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Attendance</th>
                    <th>Tasks</th>
                    <th className="ws-num">Cash in hand</th>
                    <th>Day report</th>
                  </tr>
                </thead>
                <tbody>
                  {d.staffToday.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={x.name} size={28} />
                          <div>
                            <div className="font-medium">{x.name}</div>
                            <div className="text-[11.5px] ws-muted">{CATEGORY_LABEL[x.category || ''] || x.category}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {x.checkIn ? (
                          <span className="text-[12.5px]">
                            In {fmtTime(x.checkIn)}
                            {x.checkOut ? ` · out ${fmtTime(x.checkOut)}` : ''}
                          </span>
                        ) : (
                          <Badge tone="bad">Not in</Badge>
                        )}
                      </td>
                      <td className="min-w-[120px]">
                        <div className="text-[12px] ws-muted mb-1">
                          {x.tasksDone} of {x.tasksTotal}
                        </div>
                        <Bar value={x.tasksDone} max={Math.max(1, x.tasksTotal)} />
                      </td>
                      <td className={`ws-num ${x.cashInHand ? 'text-[var(--amber)] font-medium' : 'ws-faint'}`}>{x.cashInHand ? rupees(x.cashInHand) : '—'}</td>
                      <td>{x.reported ? <Badge tone="good">Sent</Badge> : <span className="text-[12px] ws-faint">Pending</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card title="Needs attention">
            <ul className="divide-y divide-[var(--line)]">
              {d.lowStock.length === 0 && d.overdue === 0 && d.deliveriesOpen === 0 && (
                <li className="px-5 py-4 text-[13px] ws-muted">Nothing urgent. Good day!</li>
              )}
              {d.lowStock.slice(0, 4).map((p) => (
                <li key={p.id}>
                  <button onClick={() => go('purchases')} className="w-full text-left px-5 py-3 flex gap-2.5 hover:bg-[var(--panel-2)]">
                    <AlertTriangle size={15} className="text-[var(--amber)] mt-0.5 shrink-0" />
                    <span className="text-[13px]">
                      <b>{p.name}</b> is low: {p.stock} left (reorder at {p.reorderLevel})
                    </span>
                  </button>
                </li>
              ))}
              {d.overdue > 0 && (
                <li>
                  <button onClick={() => go('shops')} className="w-full text-left px-5 py-3 flex gap-2.5 hover:bg-[var(--panel-2)]">
                    <AlertTriangle size={15} className="text-[var(--red)] mt-0.5 shrink-0" />
                    <span className="text-[13px]">{rupees(d.overdue)} of bills are past due</span>
                  </button>
                </li>
              )}
              {d.deliveriesOpen > 0 && (
                <li>
                  <button onClick={() => go('orders')} className="w-full text-left px-5 py-3 flex gap-2.5 hover:bg-[var(--panel-2)]">
                    <ShoppingCart size={15} className="ws-muted mt-0.5 shrink-0" />
                    <span className="text-[13px]">{d.deliveriesOpen} approved order{d.deliveriesOpen > 1 ? 's' : ''} not delivered yet</span>
                  </button>
                </li>
              )}
            </ul>
          </Card>
          <Card title="Recent activity">
            <ul className="px-5 py-3 space-y-3 max-h-[300px] overflow-y-auto">
              {d.activity.map((a) => (
                <li key={a.id} className="text-[12.5px] leading-snug">
                  <span className="font-medium">{a.actor}</span> <span className="ws-muted">· {timeAgo(a.at)}</span>
                  <div className="ws-muted">{a.text}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
};

const Legend: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
    {label}
  </span>
);

const BarChart: React.FC<{ icon?: boolean }> = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M3 3v18h18M7 15l4-4 3 3 5-6" />
  </svg>
);
