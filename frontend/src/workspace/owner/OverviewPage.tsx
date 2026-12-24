import React from 'react';
import { Banknote, IndianRupee, Package, Wallet } from 'lucide-react';
import { Key } from '../../components/Rise';
import { YardView } from '../../components/yard/YardView';
import { Avatar, Badge, Bar, Card, CATEGORY_LABEL, Empty, fmtDate, fmtTime, greeting, Kpi, rupees, timeAgo } from '../ui';
import { OwnerPage, useOwner } from './OwnerConsole';
import { useYard, type Where, whereIs } from './useYard';
import { SetupPanel, TodoPanel } from './YardPanels';

export const OverviewPage: React.FC<{ go: (p: OwnerPage) => void; open: (to: Where) => void }> = ({ go, open }) => {
  const { view } = useOwner();
  const d = view.dashboard;
  const present = d.staffToday.filter((x) => x.checkIn).length;
  /** Before the first order there is nothing to count: a new owner sees only the yard to build. */
  const trading = view.orders.length > 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="ws-h1">
          {greeting()}, {view.me.name.split(' ')[0]}
        </h1>
        <p className="text-[13px] ws-muted mt-1">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}
          {d.staffToday.length > 0 && `, ${present} of ${d.staffToday.length} staff checked in`}
        </p>
      </div>

      <YardDoor open={open} />

      {trading && <Figures go={go} />}
    </div>
  );
};

/** The yard at a glance. Whatever is pressed here opens the yard's own page at that place. */
const YardDoor: React.FC<{ open: (to: Where) => void }> = ({ open }) => {
  const { view } = useOwner();
  const yard = useYard();
  const pick = (key: string) => open(yard.steps.find((s) => key === `plot:${s.step}`)?.to ?? whereIs(key, yard));
  return (
    <div>
      {!yard.building && (
        <div className="yard-keys" role="group" aria-label="Go to a place in the yard">
          {yard.places.map((p, i) => (
            <Key key={p.at} order={i} className="yard-key" aria-label={`${p.name}: ${p.count} ${p.text}`} onClick={() => open({ at: p.at })}>
              <span key={p.count} className={`display yard-count ${p.count ? 'is-open' : ''}`}>
                {p.count}
              </span>
              <span className="min-w-0 text-left">
                <span className="block font-semibold">{p.name}</span>
                <span className="yard-key-text">{p.text}</span>
              </span>
            </Key>
          ))}
        </div>
      )}
      <div className="yard-front">
        <YardView data={yard.data} owner={view.tenant.id} station="all" missing={yard.missing} tagOf={(key) => yard.tagOf(key, 'all')} onPick={pick}>
          <Key small tone="gold" onClick={() => open({ at: 'all' })}>
            Open the yard
          </Key>
        </YardView>
        {yard.building ? <SetupPanel steps={yard.steps} open={open} /> : <TodoPanel todos={yard.todos} open={open} />}
      </div>
    </div>
  );
};

/** The money, the space and the people behind the yard. */
const Figures: React.FC<{ go: (p: OwnerPage) => void }> = ({ go }) => {
  const { view } = useOwner();
  const d = view.dashboard;
  const maxDay = Math.max(1, ...d.last7.map((x) => Math.max(x.sales, x.collected)));
  return (
    <>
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
              <table className="ws-table ws-cards">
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
                      <td className="c-main">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={x.name} size={28} />
                          <div>
                            <div className="font-medium">{x.name}</div>
                            <div className="text-[11.5px] ws-muted">{CATEGORY_LABEL[x.category || ''] || x.category}</div>
                          </div>
                        </div>
                      </td>
                      <td className="c-side">
                        {x.checkIn ? (
                          <span className="text-[12.5px]">
                            In {fmtTime(x.checkIn)}
                            {x.checkOut ? ` · out ${fmtTime(x.checkOut)}` : ''}
                          </span>
                        ) : (
                          <Badge tone="bad">Not in</Badge>
                        )}
                      </td>
                      <td data-l="Tasks done" className="c-bar min-w-[120px]">
                        <div className="text-[12px] ws-muted mb-1">
                          {x.tasksDone} of {x.tasksTotal}
                        </div>
                        <Bar value={x.tasksDone} max={Math.max(1, x.tasksTotal)} />
                      </td>
                      <td data-l="Cash in hand" className={`ws-num ${x.cashInHand ? 'text-[var(--amber)] font-medium' : 'ws-faint'}`}>{x.cashInHand ? rupees(x.cashInHand) : '—'}</td>
                      <td data-l="Day report">{x.reported ? <Badge tone="good">Sent</Badge> : <span className="text-[12px] ws-faint">Pending</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
    </>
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
