import React, { useState } from 'react';
import { KeyRound, Phone, Plus, UserMinus, Users } from 'lucide-react';
import { addDays } from '../engine';
import { Avatar, Badge, Card, CATEGORY_LABEL, Empty, Field, fmtDate, fmtTime, Modal, PageHeader, PinReveal, rupees, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';

export const TeamPage: React.FC = () => {
  const { view, run } = useOwner();
  const [adding, setAdding] = useState(false);
  const [pin, setPin] = useState<{ name: string; phone: string | null; pin: string } | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const confirm = useConfirm();
  const staff = view.accounts.filter((a) => a.role === 'staff' && a.active);
  const today = view.dashboard.staffToday;
  const shown = staff.filter((s) => filter === 'all' || s.staffCategory === filter);
  const days = Array.from({ length: 7 }, (_, i) => addDays(view.today, i - 6));
  const limit = view.tenant.planInfo.limits.staff;

  const resetPin = async (id: string, name: string) => {
    const res = await run<{ pin: string; account: { phone: string | null } }>('resetPin', { id });
    if (res) setPin({ name, phone: res.account.phone, pin: res.pin });
  };
  const remove = async (id: string, name: string) => {
    if (await confirm.ask(`Turn off ${name}'s login? Their history stays; they can no longer log in.`)) await run('updateStaff', { id, active: false }, `${name} removed from the team`);
  };

  return (
    <div>
      <PageHeader
        title="Team & attendance"
        subtitle={`${staff.length} of ${limit} staff logins used on the ${view.tenant.planInfo.name} plan`}
        actions={
          <button className="ws-btn ws-btn-primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add staff
          </button>
        }
      />
      {staff.length === 0 ? (
        <Card>
          <Empty
            icon={<Users size={18} />}
            title="Add your first team member"
            body="Choose what they do: godown labour, delivery, sales, collection or banking. They log in on their phone with a PIN, mark attendance, see today's work and send a report at day end."
            action={<button className="ws-btn ws-btn-primary ws-btn-sm" onClick={() => setAdding(true)}>Add staff</button>}
          />
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {['all', ...view.staffCategories.map((c) => c.id)].map((c) => (
              <button key={c} onClick={() => setFilter(c)} className={`ws-btn ws-btn-sm ${filter === c ? 'ws-btn-primary' : ''}`}>
                {c === 'all' ? 'Everyone' : CATEGORY_LABEL[c]}
                <span className="opacity-60">{c === 'all' ? staff.length : staff.filter((s) => s.staffCategory === c).length}</span>
              </button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {shown.map((s) => {
              const t = today.find((x) => x.id === s.id);
              return (
                <div key={s.id} className="ws-card p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <Avatar name={s.name} size={40} />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{s.name}</div>
                      <div className="text-[12px] ws-muted">{CATEGORY_LABEL[s.staffCategory || '']}</div>
                      <a href={`tel:${s.phone}`} className="text-[12px] ws-muted inline-flex items-center gap-1 mt-0.5"><Phone size={11} /> {s.phone}</a>
                    </div>
                    {t?.checkIn ? <Badge tone="good">In {fmtTime(t.checkIn)}</Badge> : <Badge tone="bad">Not in</Badge>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-[var(--panel-2)] p-2">
                      <div className="text-[11px] ws-muted">Tasks</div>
                      <div className="font-semibold text-[14px]">{t ? `${t.tasksDone}/${t.tasksTotal}` : '—'}</div>
                    </div>
                    <div className="rounded-lg bg-[var(--panel-2)] p-2">
                      <div className="text-[11px] ws-muted">Cash held</div>
                      <div className={`font-semibold text-[14px] ${t?.cashInHand ? 'text-[var(--amber)]' : ''}`}>{t?.cashInHand ? rupees(t.cashInHand) : '—'}</div>
                    </div>
                    <div className="rounded-lg bg-[var(--panel-2)] p-2">
                      <div className="text-[11px] ws-muted">Report</div>
                      <div className="font-semibold text-[14px]">{t?.reported ? 'Sent' : '—'}</div>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button className="ws-btn ws-btn-sm flex-1" onClick={() => void resetPin(s.id, s.name)}>
                      <KeyRound size={13} /> New PIN
                    </button>
                    <button className="ws-btn ws-btn-sm ws-btn-danger" onClick={() => void remove(s.id, s.name)} aria-label={`Remove ${s.name}`}>
                      <UserMinus size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <Card title="Attendance · last 7 days">
            <div className="overflow-x-auto">
              <table className="ws-table ws-days">
                <thead>
                  <tr>
                    <th>Staff</th>
                    {days.map((d) => (
                      <th key={d} className="text-center">{fmtDate(d)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {staff.map((s) => (
                    <tr key={s.id}>
                      <td className="font-medium whitespace-nowrap">{s.name}</td>
                      {days.map((d) => {
                        const a = view.attendance.find((x) => x.staffId === s.id && x.date === d);
                        return (
                          <td key={d} className="text-center text-[11.5px]">
                            {a?.checkIn ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-[var(--green-soft)] text-[var(--green)]" title={`In ${fmtTime(a.checkIn)}${a.checkOut ? `, out ${fmtTime(a.checkOut)}` : ''}`}>
                                {fmtTime(a.checkIn)}
                              </span>
                            ) : (
                              <span className="ws-faint">·</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
      {adding && (
        <AddStaffModal
          onClose={() => setAdding(false)}
          onAdded={(name, phone, p) => {
            setAdding(false);
            setPin({ name, phone, pin: p });
          }}
        />
      )}
      {pin && <PinReveal name={pin.name} phone={pin.phone} pin={pin.pin} code={view.tenant.code} onClose={() => setPin(null)} />}
      {confirm.node}
    </div>
  );
};

export const AddStaffModal: React.FC<{ onClose: () => void; onAdded: (name: string, phone: string | null, pin: string) => void }> = ({ onClose, onAdded }) => {
  const { view, run } = useOwner();
  const [f, setF] = useState({ name: '', phone: '', category: 'delivery' });
  const save = async () => {
    const res = await run<{ pin: string; account: { name: string; phone: string | null } }>('addStaff', f);
    if (res) onAdded(res.account.name, res.account.phone, res.pin);
  };
  return (
    <Modal title="Add a team member" onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={() => void save()}>Add and create login</button>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <input className="ws-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label="Mobile (used to log in)">
          <input className="ws-input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
      </div>
      <div>
        <span className="ws-label">What do they do?</span>
        <div className="grid sm:grid-cols-2 gap-2">
          {view.staffCategories.map((c) => (
            <button key={c.id} type="button" onClick={() => setF({ ...f, category: c.id })} className={`ws-card p-3 text-left ${f.category === c.id ? 'border-[var(--ink)] ring-2 ring-[var(--accent)]/30' : ''}`}>
              <div className="text-[13px] font-medium">{c.label}</div>
              <div className="text-[11.5px] ws-muted">{c.does}</div>
            </button>
          ))}
        </div>
      </div>
      <p className="text-[12px] ws-muted">Staff never see selling prices, costs or profit. Delivery and collection staff see only the amount a shop has to pay.</p>
    </Modal>
  );
};
