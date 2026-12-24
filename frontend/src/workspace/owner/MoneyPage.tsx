import React, { useMemo, useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import { Badge, Card, Empty, Field, fmtDate, Kpi, Modal, PageHeader, rupees, StatusBadge, Tabs, toPaise } from '../ui';
import { useOwner } from './OwnerConsole';

export const MoneyPage: React.FC = () => {
  const { view } = useOwner();
  const [tab, setTab] = useState<'pnl' | 'collections' | 'receivables' | 'expenses'>('pnl');
  const withStaff = view.payments.filter((p) => p.status === 'with_staff');
  return (
    <div>
      <PageHeader title="Money & profit" subtitle="Only you can see this page. Staff never see prices, costs or profit." />
      <Card>
        <div className="px-3 pt-1">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'pnl', label: 'Profit & loss' },
              { id: 'collections', label: 'Collections & bank', count: withStaff.length },
              { id: 'receivables', label: 'Who owes what' },
              { id: 'expenses', label: 'Expenses' },
            ]}
          />
        </div>
        <div className="p-4 sm:p-5">
          {tab === 'pnl' && <ProfitLoss />}
          {tab === 'collections' && <Collections />}
          {tab === 'receivables' && <Receivables />}
          {tab === 'expenses' && <Expenses />}
        </div>
      </Card>
    </div>
  );
};

const ProfitLoss: React.FC = () => {
  const { view } = useOwner();
  const months = useMemo(() => {
    const set = new Set([view.today.slice(0, 7), ...view.invoices.map((i) => i.date.slice(0, 7)), ...view.expenses.map((e) => e.date.slice(0, 7))]);
    return [...set].sort().reverse();
  }, [view]);
  const [month, setMonth] = useState(months[0]);
  const p = useMemo(() => {
    const inv = view.invoices.filter((i) => i.date.startsWith(month));
    const byProduct = new Map<string, { name: string; qty: number; sales: number; cost: number }>();
    for (const i of inv) {
      for (const it of view.orders.find((o) => o.id === i.orderId)?.items || []) {
        const cur = byProduct.get(it.productId) || { name: view.products.find((x) => x.id === it.productId)?.name || '', qty: 0, sales: 0, cost: 0 };
        cur.qty += it.qty;
        cur.sales += it.qty * it.price;
        cur.cost += it.qty * it.cost;
        byProduct.set(it.productId, cur);
      }
    }
    const sales = inv.reduce((t, i) => t + i.amount, 0);
    const cogs = [...byProduct.values()].reduce((t, x) => t + x.cost, 0);
    const exp = view.expenses.filter((e) => e.date.startsWith(month));
    const expenses = exp.reduce((t, e) => t + e.amount, 0);
    const cats = new Map<string, number>();
    for (const e of exp) cats.set(e.category, (cats.get(e.category) || 0) + e.amount);
    return { sales, cogs, gross: sales - cogs, expenses, net: sales - cogs - expenses, rows: [...byProduct.values()].sort((a, b) => b.sales - b.cost - (a.sales - a.cost)), cats: [...cats] };
  }, [view, month]);
  const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="space-y-5">
      <select className="ws-input" style={{ width: 200 }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
        {months.map((m) => (
          <option key={m} value={m}>{label(m)}</option>
        ))}
      </select>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Sales (billed)" value={rupees(p.sales)} />
        <Kpi label="Cost of goods sold" value={rupees(p.cogs)} />
        <Kpi label="Gross profit" value={rupees(p.gross)} hint={p.sales ? `${Math.round((p.gross / p.sales) * 1000) / 10}% margin` : undefined} tone="good" />
        <Kpi label="Net profit" value={rupees(p.net)} hint={`after ${rupees(p.expenses)} expenses`} tone={p.net >= 0 ? 'good' : 'bad'} />
      </div>
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 ws-card overflow-x-auto">
          <table className="ws-table ws-cards">
            <thead>
              <tr>
                <th>Product</th>
                <th className="ws-num">Qty sold</th>
                <th className="ws-num">Sales</th>
                <th className="ws-num">Cost</th>
                <th className="ws-num">Profit</th>
              </tr>
            </thead>
            <tbody>
              {p.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="ws-muted text-center py-8">No sales this month.</td>
                </tr>
              )}
              {p.rows.map((r) => (
                <tr key={r.name}>
                  <td className="c-main">{r.name}</td>
                  <td data-l="Sold" className="ws-num">{r.qty}</td>
                  <td data-l="Sales" className="ws-num">{rupees(r.sales)}</td>
                  <td data-l="Cost" className="ws-num ws-muted">{rupees(r.cost)}</td>
                  <td data-l="Profit" className="c-side ws-num font-medium">{rupees(r.sales - r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ws-card p-4 space-y-2.5">
          <div className="ws-card-title">Expenses</div>
          {p.cats.length === 0 && <div className="text-[13px] ws-muted">None recorded.</div>}
          {p.cats.map(([c, a]) => (
            <div key={c} className="flex justify-between text-[13px]">
              <span>{c}</span>
              <span className="tabular-nums">{rupees(a)}</span>
            </div>
          ))}
          <p className="text-[11.5px] ws-faint pt-2 border-t border-[var(--line)]">Profit here is billed sales minus the cost of those goods and the expenses you record. GST is included in sales.</p>
        </div>
      </div>
    </div>
  );
};

const Collections: React.FC = () => {
  const { view, run } = useOwner();
  const [sel, setSel] = useState<string[]>([]);
  const [ref, setRef] = useState('');
  const withStaff = view.payments.filter((p) => p.status === 'with_staff');
  const shop = (id: string) => view.retailers.find((r) => r.id === id)?.shopName;
  const total = withStaff.filter((p) => sel.includes(p.id)).reduce((t, p) => t + p.amount, 0);

  return (
    <div className="space-y-5">
      <div className="ws-card">
        <div className="ws-card-header">
          <span className="ws-card-title">Cash and cheques still with staff</span>
          <span className="text-[13px] font-semibold">{rupees(withStaff.reduce((t, p) => t + p.amount, 0))}</span>
        </div>
        {withStaff.length === 0 ? (
          <Empty icon={<Landmark size={18} />} title="Everything is in the bank" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="ws-table ws-cards">
                <thead>
                  <tr>
                    <th />
                    <th>Receipt</th>
                    <th>Shop</th>
                    <th>Collected by</th>
                    <th>Mode</th>
                    <th className="ws-num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {withStaff.map((p) => (
                    <tr key={p.id}>
                      <td className="c-pick">
                        <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} aria-label={`Select ${p.number}`} />
                      </td>
                      <td className="c-sub mono text-[12.5px]">{p.number}<div className="ws-muted text-[11px]">{fmtDate(p.date)}</div></td>
                      <td className="c-main">{shop(p.retailerId)}</td>
                      <td data-l="Collected by">{p.collectedByName}</td>
                      <td className="c-state"><Badge>{p.mode}</Badge></td>
                      <td className="c-side ws-num font-medium">{rupees(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-3 border-t border-[var(--line)] flex flex-wrap gap-2 items-center justify-end">
              <input className="ws-input" style={{ width: 220 }} placeholder="Bank slip / reference" value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Bank reference" />
              <button
                className="ws-btn ws-btn-primary"
                disabled={!sel.length || !ref.trim()}
                onClick={async () => {
                  if (await run('depositPayments', { paymentIds: sel, reference: ref }, `${rupees(total)} marked as deposited`)) {
                    setSel([]);
                    setRef('');
                  }
                }}
              >
                Mark {sel.length ? rupees(total) : ''} deposited
              </button>
            </div>
          </>
        )}
      </div>
      <div className="ws-card overflow-x-auto">
        <div className="ws-card-header"><span className="ws-card-title">All collections</span></div>
        <table className="ws-table ws-cards">
          <thead>
            <tr>
              <th>Receipt</th>
              <th>Shop</th>
              <th>Collected by</th>
              <th>Mode</th>
              <th>Status</th>
              <th className="ws-num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {view.payments.slice(0, 60).map((p) => (
              <tr key={p.id}>
                <td className="c-sub mono text-[12.5px]">{p.number}<div className="ws-muted text-[11px]">{fmtDate(p.date)}</div></td>
                <td className="c-main">{shop(p.retailerId)}</td>
                <td data-l="Collected by">{p.collectedByName}</td>
                <td><Badge>{p.mode}</Badge></td>
                <td className="c-state">
                  <StatusBadge status={p.status} />
                  {p.depositRef && <div className="text-[11px] ws-muted mt-0.5">{p.depositRef}</div>}
                </td>
                <td className="c-side ws-num font-medium">{rupees(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const Receivables: React.FC = () => {
  const { view } = useOwner();
  const open = view.invoices.filter((i) => i.outstanding > 0).sort((a, b) => b.daysOverdue - a.daysOverdue);
  const shop = (id: string) => view.retailers.find((r) => r.id === id);
  const buckets = [
    { label: 'Not due', test: (d: number) => d === 0 },
    { label: '1–15 days late', test: (d: number) => d > 0 && d <= 15 },
    { label: '16–30 days late', test: (d: number) => d > 15 && d <= 30 },
    { label: 'Over 30 days late', test: (d: number) => d > 30 },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {buckets.map((b, i) => (
          <Kpi key={b.label} label={b.label} value={rupees(open.filter((x) => b.test(x.daysOverdue)).reduce((t, x) => t + x.outstanding, 0))} tone={i === 0 ? undefined : i === 3 ? 'bad' : 'warn'} />
        ))}
      </div>
      {open.length === 0 ? (
        <Empty title="Nobody owes you anything" />
      ) : (
        <div className="ws-card overflow-x-auto">
          <table className="ws-table ws-cards">
            <thead>
              <tr>
                <th>Bill</th>
                <th>Shop</th>
                <th>Due</th>
                <th className="ws-num">Balance</th>
                <th>Collector</th>
              </tr>
            </thead>
            <tbody>
              {open.map((i) => {
                const r = shop(i.retailerId);
                return (
                  <tr key={i.id}>
                    <td className="c-sub mono text-[12.5px]">{i.number}</td>
                    <td className="c-main">
                      {r?.shopName}
                      <div className="text-[11.5px] ws-muted">{r?.phone}</div>
                    </td>
                    <td className={`c-state ${i.daysOverdue ? 'text-[var(--red)]' : ''}`}>
                      {fmtDate(i.dueDate)}
                      {i.daysOverdue ? <div className="text-[11.5px]">{i.daysOverdue} days late</div> : null}
                    </td>
                    <td className="c-side ws-num font-medium">{rupees(i.outstanding)}</td>
                    <td data-l="Collector" className="text-[12.5px]">{view.accounts.find((a) => a.id === r?.collectorId)?.name || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const Expenses: React.FC = () => {
  const { view, run } = useOwner();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ category: 'Fuel', amount: '', date: view.today, note: '' });
  const CATS = ['Fuel', 'Salaries', 'Godown rent', 'Electricity', 'Vehicle repair', 'Loading charges', 'Office', 'Other'];
  return (
    <div className="space-y-4">
      <button className="ws-btn ws-btn-primary" onClick={() => setAdding(true)}>
        <Plus size={15} /> Add expense
      </button>
      {view.expenses.length === 0 ? (
        <Empty title="No expenses recorded" body="Record rent, salaries, fuel and other costs to see your real profit." />
      ) : (
        <div className="ws-card overflow-x-auto">
          <table className="ws-table ws-cards">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Note</th>
                <th className="ws-num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {view.expenses.map((e) => (
                <tr key={e.id}>
                  <td>{fmtDate(e.date)}</td>
                  <td className="c-main">{e.category}</td>
                  <td className="ws-muted">{e.note}</td>
                  <td className="c-side ws-num font-medium">{rupees(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && (
        <Modal
          title="Add expense"
          onClose={() => setAdding(false)}
          footer={
            <button
              className="ws-btn ws-btn-primary"
              onClick={async () => {
                if (await run('addExpense', { ...f, amount: toPaise(f.amount || '0') }, 'Expense saved')) {
                  setAdding(false);
                  setF({ ...f, amount: '', note: '' });
                }
              }}
            >
              Save expense
            </button>
          }
        >
          <div className="flex flex-wrap gap-1.5">
            {CATS.map((c) => (
              <button key={c} type="button" className={`ws-btn ws-btn-sm ${f.category === c ? 'ws-btn-primary' : ''}`} onClick={() => setF({ ...f, category: c })}>{c}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)">
              <input className="ws-input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} autoFocus />
            </Field>
            <Field label="Date">
              <input className="ws-input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
            </Field>
          </div>
          <Field label="Note">
            <input className="ws-input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
        </Modal>
      )}
    </div>
  );
};
