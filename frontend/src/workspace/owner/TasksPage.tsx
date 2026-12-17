import React, { useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { Avatar, Card, CATEGORY_LABEL, Empty, Field, fmtDate, Modal, PageHeader } from '../ui';
import { useOwner } from './OwnerConsole';

const COLUMNS = [
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
] as const;

/** Ready-made task titles for each kind of staff, so assigning takes one tap. */
const TEMPLATES: Record<string, string[]> = {
  labour: ['Unload the incoming truck', 'Count stock in the godown', 'Load the delivery van', 'Clean and arrange the racks'],
  delivery: ['Deliver orders on the route', 'Bring back empty crates'],
  sales: ['Visit shops on the route and book orders', 'Introduce the new product to shops'],
  collection: ['Collect overdue payments on the route', 'Get cheques from shops'],
  banking: ["Deposit yesterday's cash", 'Collect the bank statement'],
  supervisor: ['Check the godown stock count', 'Check delivery vans before they leave'],
};

export const TasksPage: React.FC = () => {
  const { view, run } = useOwner();
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState('all');
  const [scope, setScope] = useState<'today' | 'all'>('today');
  const staff = view.accounts.filter((a) => a.role === 'staff' && a.active);
  const name = (id: string) => view.accounts.find((a) => a.id === id)?.name || '';
  const tasks = view.tasks.filter(
    (t) =>
      (who === 'all' || t.staffId === who) &&
      (scope === 'all' || t.dueDate === view.today || (t.status !== 'done' && t.dueDate < view.today) || (t.completedAt && t.completedAt.slice(0, 10) === view.today))
  );

  return (
    <div>
      <PageHeader
        title="Tasks"
        subtitle="Give work to your team. They get a notification and see it on their phone; you see progress live."
        actions={
          <button className="ws-btn ws-btn-primary" onClick={() => setAdding(true)} disabled={!staff.length}>
            <Plus size={15} /> Assign task
          </button>
        }
      />
      <div className="flex flex-wrap gap-2 mb-4">
        <select className="ws-input" style={{ width: 200, height: 34 }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by staff">
          <option value="all">Everyone</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <div className="flex rounded-lg border border-[var(--line)] p-0.5 bg-[var(--panel)]">
          {(['today', 'all'] as const).map((s) => (
            <button key={s} onClick={() => setScope(s)} className={`px-3 h-8 rounded-md text-[12.5px] ${scope === s ? 'bg-[var(--ink)] text-[var(--paper)]' : 'ws-muted'}`}>
              {s === 'today' ? 'Today & pending' : 'All'}
            </button>
          ))}
        </div>
      </div>
      {staff.length === 0 ? (
        <Card>
          <Empty icon={<ClipboardList size={18} />} title="Add staff first" body="Tasks are given to team members, so add your team in Team & attendance." />
        </Card>
      ) : (
        <div className="grid md:grid-cols-3 gap-4">
          {COLUMNS.map((c) => {
            const items = tasks.filter((t) => t.status === c.id);
            return (
              <div key={c.id} className="rounded-xl bg-[var(--panel-2)] border border-[var(--line)] p-2.5 min-h-[160px]">
                <div className="flex items-center justify-between px-1.5 pb-2 text-[12.5px] font-medium">
                  {c.label} <span className="ws-muted">{items.length}</span>
                </div>
                <div className="space-y-2">
                  {items.length === 0 && <div className="text-[12px] ws-faint px-1.5 py-3">Nothing here</div>}
                  {items.map((t) => {
                    const late = t.status !== 'done' && t.dueDate < view.today;
                    return (
                      <div key={t.id} className="ws-card p-3 space-y-2">
                        <div className="text-[13px] font-medium leading-snug">{t.title}</div>
                        {t.details && <div className="text-[12px] ws-muted leading-snug">{t.details}</div>}
                        {t.note && <div className="text-[12px] rounded bg-[var(--panel-2)] px-2 py-1.5">“{t.note}”</div>}
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[12px] min-w-0">
                            <Avatar name={name(t.staffId)} size={20} />
                            <span className="truncate">{name(t.staffId)}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className={`text-[11.5px] ${late ? 'text-[var(--red)] font-medium' : 'ws-muted'}`}>{late ? `Late · ${fmtDate(t.dueDate)}` : fmtDate(t.dueDate)}</span>
                            {!t.orderId && (
                              <button className="ws-faint hover:text-[var(--red)]" onClick={() => void run('updateTask', { id: t.id, delete: true }, 'Task removed')} aria-label={`Delete task ${t.title}`}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adding && <AssignModal onClose={() => setAdding(false)} />}
    </div>
  );
};

const AssignModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { view, run } = useOwner();
  const staff = view.accounts.filter((a) => a.role === 'staff' && a.active);
  const [f, setF] = useState({ staffId: staff[0]?.id || '', title: '', details: '', retailerId: '', dueDate: view.today });
  const cat = staff.find((s) => s.id === f.staffId)?.staffCategory || '';
  return (
    <Modal
      title="Assign a task"
      onClose={onClose}
      footer={<button className="ws-btn ws-btn-primary" onClick={async () => (await run('assignTask', f, 'Task assigned; they have been notified')) && onClose()}>Assign</button>}
    >
      <Field label="To">
        <select className="ws-input" value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })}>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {CATEGORY_LABEL[s.staffCategory || '']}
            </option>
          ))}
        </select>
      </Field>
      {TEMPLATES[cat] && (
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATES[cat].map((t) => (
            <button key={t} type="button" className="ws-btn ws-btn-sm" onClick={() => setF({ ...f, title: t })}>{t}</button>
          ))}
        </div>
      )}
      <Field label="Task">
        <input className="ws-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="What needs to be done" />
      </Field>
      <Field label="Details (optional)">
        <textarea className="ws-input" rows={3} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shop (optional)">
          <select className="ws-input" value={f.retailerId} onChange={(e) => setF({ ...f, retailerId: e.target.value })}>
            <option value="">None</option>
            {view.retailers.map((r) => (
              <option key={r.id} value={r.id}>{r.shopName}</option>
            ))}
          </select>
        </Field>
        <Field label="Due">
          <input className="ws-input" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
};
