import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Building2, Check, KeyRound, Loader2, ShieldCheck, User } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { wakeServer } from '../lib/wake';
import { ApiError, PublicInfo, SignedIn, wsApi } from './api';
import { DEMO, PLANS, type PlanId } from './engine';
import { rupees } from './ui';
import { WakingNote } from './WakingNote';

interface Props {
  mode: 'signup' | 'login';
  /** For people who came to look, not to log in: the demo is on top. */
  demoFirst?: boolean;
  /** Chosen on the homepage: log in as this person without another tap. */
  demoAs?: string;
  plan?: PlanId;
  onSignedIn: (s: SignedIn) => void;
  onBack: () => void;
  onSwitch: (mode: 'signup' | 'login') => void;
}

export const AuthScreens: React.FC<Props> = ({ mode, demoFirst = false, demoAs, plan, onSignedIn, onBack, onSwitch }) => {
  // Offered at once, not when the server has woken up. The server can still withdraw it (WS_DEMO=false).
  const [demo, setDemo] = useState<PublicInfo['demo']>(DEMO);
  useEffect(() => {
    wakeServer()
      .then(async (up) => {
        if (up) setDemo((await wsApi.info()).demo);
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="ws-app grid lg:grid-cols-[1fr_1.1fr]">
      <aside className="hidden lg:flex flex-col justify-between p-10 bg-[#1C2624] text-[#E3EAE6]">
        <button onClick={onBack} className="flex items-center gap-2 text-sm opacity-80 hover:opacity-100 w-fit">
          <ArrowLeft size={15} /> Back to ChannelPro
        </button>
        <div className="max-w-md">
          <div className="w-9 h-9 border-2 border-[#C9A15C] flex items-center justify-center mono font-bold text-[#C9A15C] mb-6">C</div>
          <h2 className="display text-3xl font-semibold leading-tight">Run your distribution business from one screen.</h2>
          <ul className="mt-6 space-y-3 text-[14px] opacity-90">
            {[
              'Your shops, products, godowns and suppliers in one place',
              'Every staff member gets their own login and daily task list',
              'Attendance, deliveries and collections recorded as they happen',
              'Profit, prices and cash stay visible only to you',
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <Check size={16} className="text-[#C9A15C] shrink-0 mt-0.5" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="text-[12px] opacity-60">14-day free trial · no card needed · your data stays yours</div>
      </aside>

      <main className="flex flex-col min-h-screen">
        <div className="flex items-center justify-between p-4 sm:p-6">
          <button onClick={onBack} className="lg:hidden flex items-center gap-1.5 text-sm ws-muted">
            <ArrowLeft size={15} /> Back
          </button>
          <span className="hidden lg:block" />
          <ThemeToggle compact />
        </div>
        <div className="flex-1 flex items-start sm:items-center justify-center px-4 pb-10">
          <div className="w-full max-w-[440px] ws-fade-in">
            {mode === 'signup' ? (
              <SignupForm plan={plan} onSignedIn={onSignedIn} onLogin={() => onSwitch('login')} />
            ) : (
              <LoginForms demo={demo} demoFirst={demoFirst} demoAs={demoAs} onSignedIn={onSignedIn} onSignup={() => onSwitch('signup')} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

const ErrorLine: React.FC<{ error: string | null }> = ({ error }) =>
  error ? <div className="rounded-lg border border-[var(--red)] bg-[var(--red-soft)] text-[var(--red)] text-[13px] px-3 py-2">{error}</div> : null;

/** People can fill in the form while the server starts; this waits for it instead of failing. */
async function whenReady<T>(ask: () => Promise<T>): Promise<T> {
  if (!(await wakeServer())) throw new ApiError(0, 'Cannot reach ChannelPro. Check your internet connection and try again.');
  return ask();
}

const SignupForm: React.FC<{ plan?: PlanId; onSignedIn: Props['onSignedIn']; onLogin: () => void }> = ({ plan, onSignedIn, onLogin }) => {
  const [f, setF] = useState({ companyName: '', ownerName: '', phone: '', city: '', state: 'Karnataka', email: '', password: '', plan: plan || 'growth' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await whenReady(() => wsApi.signup(f)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-up failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="ws-h1">Start your free trial</h1>
        <p className="text-[13.5px] ws-muted mt-1">14 days, full access, no card. Takes a minute.</p>
      </div>
      <WakingNote meanwhile="You can already fill in the form." />
      <ErrorLine error={error} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="sm:col-span-2 block">
          <span className="ws-label">Business name</span>
          <input className="ws-input" value={f.companyName} onChange={set('companyName')} placeholder="e.g. Shree Ganesh Distributors" required autoFocus />
        </label>
        <label className="block">
          <span className="ws-label">Your name</span>
          <input className="ws-input" value={f.ownerName} onChange={set('ownerName')} required autoComplete="name" />
        </label>
        <label className="block">
          <span className="ws-label">Mobile number</span>
          <input className="ws-input" value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="98450 12345" required autoComplete="tel" />
        </label>
        <label className="block">
          <span className="ws-label">City</span>
          <input className="ws-input" value={f.city} onChange={set('city')} required autoComplete="address-level2" />
        </label>
        <label className="block">
          <span className="ws-label">State</span>
          <input className="ws-input" value={f.state} onChange={set('state')} autoComplete="address-level1" />
        </label>
        <label className="sm:col-span-2 block">
          <span className="ws-label">Email (you log in with this)</span>
          <input className="ws-input" type="email" value={f.email} onChange={set('email')} required autoComplete="email" />
        </label>
        <label className="sm:col-span-2 block">
          <span className="ws-label">Password</span>
          <input className="ws-input" type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />
          <span className="block text-[11px] ws-faint mt-1">At least 8 characters, with letters and numbers.</span>
        </label>
      </div>
      <div>
        <span className="ws-label">Plan after the trial</span>
        <div className="grid grid-cols-3 gap-2">
          {PLANS.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => setF({ ...f, plan: p.id })}
              className={`ws-card p-2.5 text-left transition-colors ${f.plan === p.id ? 'border-[var(--ink)] ring-2 ring-[var(--accent)]/30' : ''}`}
            >
              <div className="text-[13px] font-semibold">{p.name}</div>
              <div className="text-[11.5px] ws-muted">{p.pricePerMonth ? `${rupees(p.pricePerMonth)}/mo` : 'Custom'}</div>
            </button>
          ))}
        </div>
      </div>
      <button className="ws-btn ws-btn-primary ws-btn-lg w-full" disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : null} Create my workspace
      </button>
      <p className="text-[13px] ws-muted text-center">
        Already on ChannelPro?{' '}
        <button type="button" onClick={onLogin} className="text-[var(--ink)] font-medium underline underline-offset-2">
          Log in
        </button>
      </p>
    </form>
  );
};

const LoginForms: React.FC<{ demo: PublicInfo['demo']; demoFirst: boolean; demoAs?: string; onSignedIn: Props['onSignedIn']; onSignup: () => void }> = ({ demo, demoFirst, demoAs, onSignedIn, onSignup }) => {
  const [tab, setTab] = useState<'owner' | 'pin'>('owner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (key: string, fn: () => Promise<SignedIn>) => {
    setBusy(key);
    setError(null);
    try {
      onSignedIn(await whenReady(fn));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(null);
    }
  };

  type Demo = NonNullable<PublicInfo['demo']>;
  const enter = (d: Demo, l: Demo['logins'][number]) =>
    void go(l.label, () => (l.role === 'owner' ? wsApi.login(d.ownerEmail, d.ownerPassword) : wsApi.pinLogin(d.code, l.phone, d.pin)));
  const asked = useRef(false);
  useEffect(() => {
    const chosen = demo?.logins.find((l) => l.role === demoAs);
    if (!demo || !chosen || asked.current) return;
    asked.current = true;
    enter(demo, chosen);
  });

  const demoCard = demo && (
    <div className="ws-card p-4 space-y-3">
      <div className="flex items-center gap-2 text-[13px] font-medium">
        <ShieldCheck size={15} className="text-[var(--green)]" /> Try the demo workspace as anyone
      </div>
      <p className="text-[12px] ws-muted">Sample data for a Bengaluru distributor. Shared with other visitors, so things may change.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {demo.logins.map((l) => (
          <button
            key={l.label}
            disabled={Boolean(busy)}
            onClick={() => enter(demo, l)}
            className="ws-btn ws-btn-sm justify-start"
          >
            {busy === l.label && <Loader2 size={13} className="animate-spin" />}
            <span className="truncate">{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
  const waking = <WakingNote meanwhile={busy ? 'You will be logged in as soon as it is up.' : 'You can already choose a login; it opens by itself.'} />;

  return (
    <div className="space-y-5">
      {demoFirst && demoCard && (
        <>
          <div>
            <h1 className="ws-h1">Look around ChannelPro</h1>
            <p className="text-[13.5px] ws-muted mt-1">Pick a person to see the app as they do. Nothing to fill in.</p>
          </div>
          {waking}
          <ErrorLine error={error} />
          {demoCard}
        </>
      )}
      <div>
        <h1 className="ws-h1">{demoFirst ? 'Or log in to your own' : 'Log in to ChannelPro'}</h1>
        <p className="text-[13.5px] ws-muted mt-1">Owners use email. Staff, shops and suppliers use the workspace code, phone and PIN.</p>
      </div>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--panel-2)] border border-[var(--line)]">
        {(
          [
            ['owner', 'Business owner', <Building2 key="o" size={14} />],
            ['pin', 'Staff, shop or supplier', <User key="p" size={14} />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 h-9 rounded-md text-[13px] ${tab === id ? 'bg-[var(--panel)] shadow-sm font-medium' : 'ws-muted'}`}
          >
            {icon} {label}
          </button>
        ))}
      </div>
      {!(demoFirst && demoCard) && (
        <>
          {waking}
          <ErrorLine error={error} />
        </>
      )}
      {tab === 'owner' ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void go('owner', () => wsApi.login(email, password));
          }}
        >
          <label className="block">
            <span className="ws-label">Email</span>
            <input className="ws-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus={!demoFirst} />
          </label>
          <label className="block">
            <span className="ws-label">Password</span>
            <input className="ws-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </label>
          <button className="ws-btn ws-btn-primary ws-btn-lg w-full" disabled={Boolean(busy)}>
            {busy === 'owner' && <Loader2 size={16} className="animate-spin" />} Log in
          </button>
        </form>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void go('pin', () => wsApi.pinLogin(code, phone, pin));
          }}
        >
          <label className="block">
            <span className="ws-label">Workspace code</span>
            <input className="ws-input mono uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. SHREE-4821" required autoFocus />
            <span className="block text-[11px] ws-faint mt-1">Your distributor shares this along with your PIN.</span>
          </label>
          <label className="block">
            <span className="ws-label">Mobile number</span>
            <input className="ws-input" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" required autoComplete="tel" />
          </label>
          <label className="block">
            <span className="ws-label">6-digit PIN</span>
            <input className="ws-input mono tracking-[0.4em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" required autoComplete="one-time-code" />
          </label>
          <button className="ws-btn ws-btn-primary ws-btn-lg w-full" disabled={Boolean(busy)}>
            {busy === 'pin' ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={15} />} Log in
          </button>
        </form>
      )}

      {!demoFirst && demoCard}

      <p className="text-[13px] ws-muted text-center">
        New distributor?{' '}
        <button type="button" onClick={onSignup} className="text-[var(--ink)] font-medium underline underline-offset-2">
          Start a free trial
        </button>
      </p>
    </div>
  );
};
