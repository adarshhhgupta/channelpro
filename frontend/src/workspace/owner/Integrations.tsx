import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { Integration, Provider, smartApi } from '../api';
import { Badge, Card, Field, Modal, useConfirm } from '../ui';
import { useOwner } from './OwnerConsole';
import { useReport } from './useReport';

const INFO: Record<Provider, { name: string; what: string; fields: { key: string; label: string; hint?: string; secret?: boolean }[]; steps: string }> = {
  razorpay: {
    name: 'Online payments (Razorpay)',
    what: 'Shops pay their bills by UPI or card. The money goes straight to your own Razorpay account and the bill is marked paid by itself.',
    fields: [
      { key: 'keyId', label: 'Key ID', hint: 'Razorpay dashboard → Account & Settings → API keys. Start with a test key (rzp_test_…).' },
      { key: 'keySecret', label: 'Key Secret', secret: true },
    ],
    steps: 'In Razorpay, open Account & Settings → Webhooks → Add webhook. Paste this address and secret, and tick payment_link.paid, payment_link.expired and payment_link.cancelled.',
  },
  whatsapp: {
    name: 'WhatsApp orders',
    what: 'Shops message your WhatsApp Business number and their orders appear here, with an automatic reply.',
    fields: [
      { key: 'phoneNumberId', label: 'Phone number ID', hint: 'Meta for Developers → your app → WhatsApp → API setup' },
      { key: 'accessToken', label: 'Permanent access token', secret: true, hint: 'Create it for a system user, or it will stop working after a day' },
      { key: 'appSecret', label: 'App secret', secret: true, hint: 'Your app → App settings → Basic' },
    ],
    steps: 'In your Meta app, open WhatsApp → Configuration → Webhook. Paste this address and verify token, then subscribe to "messages".',
  },
};

export const Integrations: React.FC = () => {
  const { view, toast, refresh } = useOwner();
  const { data, error, reload } = useReport(smartApi.integrations);
  const [form, setForm] = useState<Provider | null>(null);
  const [done, setDone] = useState<(Integration & { showOnce: Record<string, string> }) | null>(null);
  const confirm = useConfirm();
  const demo = view.tenant.isDemo;
  const off = async (p: Provider) => {
    if (!(await confirm.ask(`Disconnect ${INFO[p].name}? Your keys will be deleted.`))) return;
    try {
      await smartApi.disconnect(p);
      reload();
      void refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not disconnect', true);
    }
  };
  return (
    <Card title="Connected services">
      <div className="divide-y divide-[var(--line)]">
        {(['razorpay', 'whatsapp'] as Provider[]).map((p) => {
          const it = data?.find((x) => x.provider === p);
          return (
            <div key={p} className="p-4 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[240px]">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  {INFO[p].name}
                  {it?.connected && <Badge tone={it.info.mode === 'test' ? 'warn' : 'good'}>{it.info.mode === 'test' ? 'Test mode' : 'Connected'}</Badge>}
                </div>
                <p className="text-[12.5px] ws-muted mt-0.5">{it?.connected && it.info.phone ? `Connected to ${it.info.phone}. ` : ''}{INFO[p].what}</p>
              </div>
              {it?.connected ? <button className="ws-btn ws-btn-sm ws-btn-danger" onClick={() => void off(p)}>Disconnect</button> : <button className="ws-btn ws-btn-sm" disabled={demo || !data} title={demo ? 'Turned off in the shared demo' : undefined} onClick={() => setForm(p)}>Connect</button>}
            </div>
          );
        })}
      </div>
      {error && <p className="px-4 pb-3 text-[12.5px] text-[var(--red)]">{error}</p>}
      {demo && <p className="px-4 pb-3 text-[12px] ws-muted">Connecting accounts is turned off in the shared demo.</p>}
      {form && <ConnectForm provider={form} onClose={() => setForm(null)} onDone={(r) => { setForm(null); setDone(r); reload(); void refresh(); }} />}
      {done && <LastStep result={done} onClose={() => setDone(null)} />}
      {confirm.node}
    </Card>
  );
};

const ConnectForm: React.FC<{ provider: Provider; onClose: () => void; onDone: (r: Integration & { showOnce: Record<string, string> }) => void }> = ({ provider, onClose, onDone }) => {
  const info = INFO[provider];
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await smartApi.connect(provider, f));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect');
      setBusy(false);
    }
  };
  return (
    <Modal title={`Connect ${info.name}`} onClose={onClose} footer={<button className="ws-btn ws-btn-primary" disabled={busy || info.fields.some((x) => !f[x.key]?.trim())} onClick={() => void save()}>{busy ? 'Checking…' : 'Check and connect'}</button>}>
      {info.fields.map((x) => (
        <Field key={x.key} label={x.label} hint={x.hint}>
          <input className="ws-input mono" type={x.secret ? 'password' : 'text'} autoComplete="off" value={f[x.key] || ''} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} />
        </Field>
      ))}
      <p className="text-[12px] ws-muted">Keys are checked first, then stored encrypted. They are never shown again.</p>
      {error && <p className="text-[13px] text-[var(--red)]" role="alert">{error}</p>}
    </Modal>
  );
};

const LastStep: React.FC<{ result: Integration & { showOnce: Record<string, string> }; onClose: () => void }> = ({ result, onClose }) => {
  const { toast } = useOwner();
  const rows: [string, string][] = [['Webhook address', result.webhookUrl], ...Object.entries(result.showOnce).map(([k, v]): [string, string] => [k === 'webhookSecret' ? 'Webhook secret' : 'Verify token', v])];
  return (
    <Modal title="One last step" onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={onClose}>I have done this</button>}>
      <p className="text-[13px]">{INFO[result.provider].steps}</p>
      {rows.map(([k, v]) => (
        <div key={k}>
          <div className="ws-label">{k}</div>
          <div className="flex gap-2">
            <code className="ws-input flex items-center overflow-x-auto text-[12px] whitespace-nowrap">{v}</code>
            <button className="ws-btn" aria-label={`Copy ${k}`} onClick={() => navigator.clipboard.writeText(v).then(() => toast('Copied')).catch(() => toast('Copy is blocked; select the text instead', true))}><Copy size={14} /></button>
          </div>
        </div>
      ))}
      <p className="text-[12px] text-[var(--amber)]">Copy these now. The {result.provider === 'razorpay' ? 'secret' : 'token'} is not shown again.</p>
    </Modal>
  );
};
