import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Badge, Card, CATEGORY_LABEL, Field, fmtDate, loginLink, PageHeader, PinReveal, rupees, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';
import { Integrations } from './Integrations';
import { MyLogin } from './MyLogin';

export const SettingsPage: React.FC = () => {
  const { view, run, toast } = useOwner();
  const t = view.tenant;
  const [f, setF] = useState({ companyName: t.companyName, ownerName: t.ownerName, phone: t.phone, city: t.city, state: t.state, gstin: t.gstin || '' });
  const [pin, setPin] = useState<{ name: string; phone: string | null; pin: string } | null>(null);
  const confirm = useConfirm();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const logins = view.accounts.filter((a) => a.role !== 'owner');

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast(text);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Settings & plan" subtitle="Your business details, how your people log in, and your ChannelPro plan." />
      <div className="grid lg:grid-cols-3 gap-5">
        <Card title="Business details" className="lg:col-span-2" pad>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Business name">
              <input className="ws-input" value={f.companyName} onChange={set('companyName')} />
            </Field>
            <Field label="Owner name">
              <input className="ws-input" value={f.ownerName} onChange={set('ownerName')} />
            </Field>
            <Field label="Mobile">
              <input className="ws-input" value={f.phone} onChange={set('phone')} inputMode="tel" />
            </Field>
            <Field label="GSTIN">
              <input className="ws-input mono uppercase" value={f.gstin} onChange={set('gstin')} maxLength={15} />
            </Field>
            <Field label="City">
              <input className="ws-input" value={f.city} onChange={set('city')} />
            </Field>
            <Field label="State">
              <input className="ws-input" value={f.state} onChange={set('state')} />
            </Field>
          </div>
          <div className="mt-4 flex justify-end">
            <button className="ws-btn ws-btn-primary" onClick={() => void run('updateCompany', f, 'Business details saved')}>Save</button>
          </div>
        </Card>
        <Card title="How your people log in" pad>
          <div className="text-[12px] ws-muted">Workspace code</div>
          <div className="flex items-center gap-2 mt-1">
            <span className="mono text-[20px] font-semibold tracking-wide">{t.code}</span>
            <button className="ws-btn ws-btn-sm ws-btn-ghost" onClick={() => void copy(t.code, 'Workspace code')} aria-label="Copy code">
              <Copy size={14} />
            </button>
          </div>
          <ol className="mt-4 space-y-2 text-[13px] list-decimal pl-4 ws-muted">
            <li>They open your <b className="text-[var(--ink)]">login link</b>. The code is filled in.</li>
            <li>They enter their mobile number and the PIN you gave them.</li>
            <li>Next time their phone knows them, and only asks for the PIN.</li>
          </ol>
          <button className="ws-btn ws-btn-sm mt-4" onClick={() => void copy(loginLink(t.code), 'Login link')}>
            <Copy size={14} /> Copy login link
          </button>
        </Card>
      </div>

      <MyLogin />

      <Card
        title="Plan"
        action={
          t.status === 'trial' && !t.isDemo ? (
            <Badge tone={t.trialExpired ? 'bad' : 'warn'}>{t.trialExpired ? 'Trial ended' : `Trial · ${t.trialDaysLeft} days left (ends ${fmtDate(t.trialEndsAt)})`}</Badge>
          ) : (
            <Badge tone="good">{t.isDemo ? 'Demo workspace' : 'Active'}</Badge>
          )
        }
      >
        <div className="grid md:grid-cols-3 gap-4 p-4">
          {view.plans.map((p) => {
            const current = p.id === t.plan;
            return (
              <div key={p.id} className={`ws-card p-4 flex flex-col ${current ? 'border-[var(--ink)] ring-2 ring-[var(--accent)]/30' : ''}`}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{p.name}</span>
                  {current && <Badge tone="ink">Current</Badge>}
                </div>
                <div className="ws-kpi-value mt-2">{p.pricePerMonth ? rupees(p.pricePerMonth) : 'Custom'}<span className="text-[12px] ws-muted font-normal">{p.pricePerMonth ? ' /month' : ''}</span></div>
                <p className="text-[12px] ws-muted mt-1">{p.tagline}</p>
                <ul className="mt-3 space-y-1.5 text-[12.5px] flex-1">
                  {p.features.map((x) => (
                    <li key={x} className="flex gap-2"><Check size={14} className="text-[var(--green)] shrink-0 mt-0.5" /> {x}</li>
                  ))}
                </ul>
                {!current && (
                  <button
                    className="ws-btn ws-btn-sm mt-4"
                    onClick={async () => {
                      const r = await run<{ note: string }>('choosePlan', { plan: p.id });
                      if (r) toast(`Switched to ${p.name}. ${r.note}`);
                    }}
                  >
                    Switch to {p.name}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="px-5 pb-4 text-[12px] ws-muted">Online payment is not connected yet. When your trial ends, our team will contact you to start billing for the plan you choose.</p>
      </Card>

      <Integrations />

      <Card title={`All logins · ${logins.filter((l) => l.active).length} active`}>
        <div className="overflow-x-auto">
          <table className="ws-table ws-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Phone</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {logins.length === 0 && (
                <tr>
                  <td colSpan={5} className="ws-muted text-center py-6">No logins yet. Add staff from Team, or give a shop or manufacturer a login from their page.</td>
                </tr>
              )}
              {logins.map((a) => (
                <tr key={a.id} className={a.active ? '' : 'opacity-50'}>
                  <td className="c-main font-medium">{a.name}</td>
                  <td className="text-[12.5px]">{a.role === 'staff' ? CATEGORY_LABEL[a.staffCategory || ''] : a.role === 'retailer' ? 'Retail shop' : 'Manufacturer'}</td>
                  <td className="mono text-[12.5px]">{a.phone}</td>
                  <td className="c-side">{a.active ? <Badge tone="good">Active</Badge> : <Badge>Off</Badge>}</td>
                  <td className="c-acts text-right whitespace-nowrap space-x-1">
                    {a.active && (
                      <>
                        <button
                          className="ws-btn ws-btn-sm"
                          onClick={async () => {
                            const r = await run<{ pin: string }>('resetPin', { id: a.id });
                            if (r) setPin({ name: a.name, phone: a.phone, pin: r.pin });
                          }}
                        >
                          New PIN
                        </button>
                        <button
                          className="ws-btn ws-btn-sm ws-btn-danger"
                          onClick={async () => (await confirm.ask(`Turn off ${a.name}'s login?`)) && run('revokeLogin', { id: a.id }, 'Login turned off')}
                        >
                          Turn off
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {pin && <PinReveal name={pin.name} phone={pin.phone} pin={pin.pin} code={t.code} onClose={() => setPin(null)} />}
      {confirm.node}
    </div>
  );
};
