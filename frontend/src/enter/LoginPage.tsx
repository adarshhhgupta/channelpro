import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, X } from 'lucide-react';
import { Logo } from '../components/Logo';
import { go, Link, useAddress } from '../lib/address';
import { LIVE_FROM_HERE } from '../lib/config';
import { ApiError, session, type SignedIn, wsApi } from '../workspace/api';
import { emailOf, goodPassword, isEmail, likelyEmail, phoneOf, recoveryOf } from '../workspace/logins';
import { WakingNote } from '../workspace/WakingNote';
import { Go, keep, KeepCode, makeRecoveryCode, PasswordField, Problem, TextField, useLocalServer, whenReady, whyNot } from './parts';
import { type Remembered, remembered, whoIs } from './remembered';
import { gateScene } from './scenes';
import { Stage } from './Stage';
import './enter.css';

/** Longer than the truck needs to drive in. If the picture cannot be painted, nobody waits for it. */
const AT_MOST = 1300;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
/** Only pages of a person's own workspace: a link must not lead anywhere else. */
const inside = (to: string | null) => (to && /^\/app(\/|\?|$)/.test(to) ? to : '/app');

/** What the owner is asked for, or a person whom the owner gave a PIN. */
type Kind = 'owner' | 'pin';
type Keys = { email: string; password: string; code: string; phone: string; pin: string };

/**
 * Logging in: a truck at the closed gate of your godown at night, and your pass to it. Whoever logged in on
 * this device before is greeted by name, and only needs the password or PIN. When it is right, the gate opens.
 */
export const LoginPage: React.FC = () => {
  const { path, query } = useAddress();
  const forgot = path[1] === 'forgot';
  /** The link the owner sends to staff and shops says which workspace, and who. */
  const link = { code: query.get('code')?.trim().toUpperCase() ?? '', phone: phoneOf(query.get('phone')) ?? '', email: emailOf(query.get('email')) };
  const already = useState(() => Boolean(session.get()) && !link.code)[0];
  const [gate] = useState(gateScene);
  const [list, setList] = useState(remembered.list);
  const [who, setWho] = useState<Remembered | null>(() => {
    const meant = (r: Remembered) => (r.kind === 'owner' ? !link.code && (!link.email || r.email === link.email) : !link.email && (!link.code || r.code === link.code) && (!link.phone || r.phone === link.phone));
    return list.find(meant) ?? null;
  });
  const [kind, setKind] = useState<Kind>(link.code ? 'pin' : 'owner');
  const [welcome, setWelcome] = useState<string | null>(null);
  const local = useLocalServer(wsApi.info);

  useEffect(() => {
    if (already) go('/app', true);
    document.body.classList.add('is-night');
    return () => document.body.classList.remove('is-night');
  }, [already]);
  useEffect(() => {
    gate.name = who?.company ?? '';
    gate.wake();
  }, [gate, who]);

  const enter = useCallback(
    async (signedIn: SignedIn, remember: boolean) => {
      const { view } = signedIn;
      const person = whoIs(view);
      if (remember) {
        if (view.role === 'owner') remembered.add({ ...person, kind: 'owner', email: view.me.email ?? '' });
        else remembered.add({ ...person, kind: 'pin', code: view.tenant.code, phone: view.me.phone ?? '' });
      }
      keep(signedIn, remember);
      setWelcome(person.name.split(' ')[0]);
      gate.name = person.company;
      await Promise.race([gate.open(), new Promise((r) => setTimeout(r, AT_MOST))]);
      go(inside(query.get('next')), true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gate]
  );
  if (already) return null;

  return (
    <div
      className="night gate"
      onPointerMove={(e) => e.pointerType === 'mouse' && gate.lean(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5)}
    >
      <Stage scene={gate} className="gate-scene" />
      <header className="enter-top">
        <Link href="/" aria-label="ChannelPro, main page"><Logo /></Link>
      </header>
      <main className="gate-main">
        <div className={`pass ${welcome ? 'is-leaving' : ''}`} {...(welcome && { inert: '' })}>
          <span className="pass-slot" aria-hidden="true" />
          <div className="pass-body">
            <WakingNote meanwhile="You can already fill this in." />
            {forgot ? (
              <Forgot email={link.email || (who?.kind === 'owner' ? who.email : '')} onDone={enter} />
            ) : who ? (
              <KnownPerson
                key={who.kind === 'owner' ? who.email : who.code + who.phone}
                who={who}
                others={list.filter((r) => r !== who)}
                ended={query.has('ended')}
                onPick={setWho}
                onOther={() => {
                  setWho(null);
                  setKind('owner');
                }}
                onForget={() => {
                  const rest = remembered.forget(who);
                  setList(rest);
                  setWho(rest[0] ?? null);
                }}
                onEnter={enter}
                onRefused={() => gate.refuse()}
              />
            ) : (
              <NewPerson kind={kind} setKind={setKind} link={link} back={list.length ? () => setWho(list[0]) : undefined} ended={query.has('ended')} onEnter={enter} onRefused={() => gate.refuse()} />
            )}
          </div>
          <div className="pass-stub">
            <span>New to ChannelPro?</span>
            <Link href="/free-trial">Start a free trial <ChevronRight size={15} aria-hidden="true" /></Link>
          </div>
        </div>
        <p role="status" className={welcome ? 'gate-welcome' : 'sr-only'}>{welcome ? `Come in, ${welcome}` : ''}</p>
        {LIVE_FROM_HERE && <p className={`gate-local ${welcome ? 'is-gone' : ''}`}>Connected to the live website. Accounts work here and there, and everything you do is real.</p>}
        {local && (
          <p className={`gate-local ${welcome ? 'is-gone' : ''}`}>This is a test copy on your own computer. Accounts made here are kept on this computer, and accounts of the live website do not work here. For those, start the site with <code>npm run live</code>.</p>
        )}
      </main>
    </div>
  );
};

interface Entering {
  onEnter: (s: SignedIn, remember: boolean) => Promise<void>;
  onRefused: () => void;
}

/** Sends a login, shows what stands against it, and shakes the gate when it was wrong. */
function useLogin({ onEnter, onRefused }: Entering) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const send = async (ask: (remember: boolean) => Promise<SignedIn>, wrong: () => void) => {
    setBusy(true);
    setProblem(null);
    try {
      const signedIn = await whenReady(() => ask(remember));
      await onEnter(signedIn, remember);
    } catch (err) {
      setProblem(whyNot(err));
      setBusy(false);
      if (err instanceof ApiError && err.status === 401) {
        onRefused();
        wrong();
      }
    }
  };
  return { busy, problem, setProblem, remember, setRemember, send };
}

const RememberMe: React.FC<{ on: boolean; set: (on: boolean) => void; children?: React.ReactNode }> = ({ on, set, children }) => (
  <div className="flex items-center justify-between gap-3">
    <label className="enter-check">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> Keep me logged in
    </label>
    {children}
  </div>
);
const ForgotLink: React.FC<{ email?: string }> = ({ email }) => (
  <Link href={`/login/forgot${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="enter-link">
    Forgot password?
  </Link>
);

/** Six places for a PIN. There is one real field underneath, so pasting and autofill work. */
const PinField = React.forwardRef<HTMLInputElement, { value: string; onChange: (pin: string) => void; onFull?: (pin: string) => void; autoFocus?: boolean; problem?: boolean }>(({ value, onChange, onFull, autoFocus, problem }, ref) => (
  <label className="block">
    <span className="enter-label">6-digit PIN</span>
    <span className={`pin ${problem ? 'is-problem' : ''}`}>
      <input
        ref={ref}
        value={value}
        onChange={(e) => {
          const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
          onChange(pin);
          if (pin.length === 6 && value.length < 6) onFull?.(pin);
        }}
        inputMode="numeric"
        autoComplete="current-password"
        name="pin"
        autoFocus={autoFocus}
        required
        aria-invalid={problem}
      />
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} aria-hidden="true" className={i === Math.min(value.length, 5) ? 'is-next' : ''}>{value[i] ?? ''}</span>
      ))}
    </span>
  </label>
));
PinField.displayName = 'PinField';

/* ---------- Somebody this device knows ---------- */

const Face: React.FC<{ of: Remembered; small?: boolean }> = ({ of, small }) => <span className={`face ${small ? 'is-small' : ''}`} aria-hidden="true">{initials(of.name)}</span>;

const KnownPerson: React.FC<Entering & { who: Remembered; others: Remembered[]; ended: boolean; onPick: (r: Remembered) => void; onOther: () => void; onForget: () => void }> = ({ who, others, ended, onPick, onOther, onForget, ...way }) => {
  const [secret, setSecret] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const { busy, problem, setProblem, remember, setRemember, send } = useLogin(way);
  const again = () => {
    if (who.kind === 'pin') setSecret('');
    field.current?.focus();
    field.current?.select();
  };
  const submit = (pin = secret) => {
    if (busy || !pin) return;
    void send((stay) => (who.kind === 'owner' ? wsApi.login(who.email, pin, stay) : wsApi.pinLogin(who.code, who.phone, pin, stay)), again);
  };
  const type = (value: string) => {
    setSecret(value);
    if (problem) setProblem(null);
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h1 className="enter-title">Welcome back</h1>
      <div className="flex items-center gap-3">
        <Face of={who} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-[15px] truncate">{who.name}</div>
          <div className="text-[13px] ws-muted truncate">{who.does}, {who.company}</div>
        </div>
        <button type="button" className="enter-eye is-static" onClick={onForget} aria-label={`Forget ${who.name} on this device`} title="Forget this login on this device">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <Problem>{problem ?? (ended ? 'Your last login has ended. Please log in again.' : null)}</Problem>
      {who.kind === 'owner' ? (
        <>
          {/* So that a password manager knows whose password this is */}
          <input type="email" name="email" autoComplete="username" value={who.email} readOnly hidden />
          <PasswordField ref={field} label="Password" name="password" value={secret} onChange={type} autoComplete="current-password" autoFocus required />
        </>
      ) : (
        <PinField ref={field} value={secret} onChange={type} onFull={submit} autoFocus problem={Boolean(problem)} />
      )}
      <RememberMe on={remember} set={setRemember}>{who.kind === 'owner' && <ForgotLink email={who.email} />}</RememberMe>
      <Go busy={busy}>Log in</Go>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {others.map((r) => (
          <button type="button" key={r.kind === 'owner' ? r.email : r.code + r.phone} className="chip" onClick={() => onPick(r)}>
            <Face of={r} small /> {r.name.split(' ')[0]}
          </button>
        ))}
        <button type="button" className="enter-link" onClick={onOther}>Somebody else</button>
      </div>
    </form>
  );
};

/* ---------- Somebody new to this device ---------- */

const NewPerson: React.FC<Entering & { kind: Kind; setKind: (k: Kind) => void; link: { code: string; phone: string; email: string }; back?: () => void; ended: boolean }> = ({ kind, setKind, link, back, ended, ...way }) => {
  const [f, setF] = useState<Keys>({ email: link.email, password: '', code: link.code, phone: link.phone, pin: '' });
  const [wrong, setWrong] = useState<Partial<Record<keyof Keys, string>>>({});
  const { busy, problem, setProblem, remember, setRemember, send } = useLogin(way);
  const secret = useRef<HTMLInputElement>(null);
  const set = (key: keyof Keys) => (value: string) => {
    setF((was) => ({ ...was, [key]: value }));
    setWrong((was) => ({ ...was, [key]: undefined }));
    if (problem) setProblem(null);
  };
  const again = () => {
    if (kind === 'pin') setF((was) => ({ ...was, pin: '' }));
    secret.current?.focus();
    secret.current?.select();
  };
  const submit = (pin = f.pin) => {
    if (busy) return;
    const bad: typeof wrong =
      kind === 'owner'
        ? { ...(!isEmail(emailOf(f.email)) && { email: 'Enter the email you signed up with' }), ...(!f.password && { password: 'Enter your password' }) }
        : { ...(!f.code.trim() && { code: 'Enter the code of your workspace' }), ...(!phoneOf(f.phone) && { phone: 'Enter your 10-digit mobile number' }), ...(pin.length !== 6 && { pin: 'Enter the 6 digits of your PIN' }) };
    setWrong(bad);
    if (Object.keys(bad).length) return;
    void send((stay) => (kind === 'owner' ? wsApi.login(emailOf(f.email), f.password, stay) : wsApi.pinLogin(f.code.trim(), f.phone, pin, stay)), again);
  };
  const guess = likelyEmail(f.email);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex items-center gap-2">
        {back && (
          <button type="button" className="enter-eye is-static -ml-2" onClick={back} aria-label="Back">
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        )}
        <h1 className="enter-title">Log in</h1>
      </div>
      <div className="switch" role="group" aria-label="Who are you?">
        {([['owner', 'Owner'], ['pin', 'Staff, shop or supplier']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={kind === id}
            onClick={() => {
              setKind(id);
              setProblem(null);
              setWrong({});
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Problem>{problem ?? (ended ? 'Your last login has ended. Please log in again.' : null)}</Problem>
      {kind === 'owner' ? (
        <>
          <TextField
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={f.email}
            onChange={set('email')}
            problem={wrong.email}
            hint={guess && <button type="button" className="enter-link" onClick={() => set('email')(guess)}>Did you mean {guess}?</button>}
            autoFocus
          />
          <PasswordField ref={secret} label="Password" name="password" autoComplete="current-password" value={f.password} onChange={set('password')} problem={wrong.password} />
        </>
      ) : (
        <>
          <TextField label="Workspace code" value={f.code} onChange={(v) => set('code')(v.toUpperCase())} problem={wrong.code} hint="Your distributor gives you this code and the PIN." placeholder="SHREE-4821" className="mono" autoComplete="organization" autoCapitalize="characters" spellCheck={false} autoFocus={!link.code} />
          <TextField label="Your mobile number" value={f.phone} onChange={set('phone')} problem={wrong.phone} type="tel" inputMode="tel" autoComplete="username" placeholder="98450 12345" autoFocus={Boolean(link.code) && !link.phone} />
          <PinField ref={secret} value={f.pin} onChange={set('pin')} onFull={(pin) => f.code.trim() && phoneOf(f.phone) && submit(pin)} autoFocus={Boolean(link.code && link.phone)} problem={Boolean(wrong.pin || problem)} />
          {wrong.pin && <div className="enter-note is-problem">{wrong.pin}</div>}
        </>
      )}
      <RememberMe on={remember} set={setRemember}>{kind === 'owner' && <ForgotLink email={isEmail(emailOf(f.email)) ? emailOf(f.email) : undefined} />}</RememberMe>
      <Go busy={busy}>Log in</Go>
    </form>
  );
};

/* ---------- Somebody who forgot the password ---------- */

const Forgot: React.FC<{ email: string; onDone: Entering['onEnter'] }> = ({ email: known, onDone }) => {
  const [f, setF] = useState({ email: known, code: '', password: '' });
  const [wrong, setWrong] = useState<Partial<typeof f>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ signedIn: SignedIn; code: string } | null>(null);
  const set = (key: keyof typeof f) => (value: string) => {
    setF({ ...f, [key]: value });
    setWrong({ ...wrong, [key]: undefined });
    setProblem(null);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad: Partial<typeof f> = {
      ...(!isEmail(emailOf(f.email)) && { email: 'Enter the email you log in with' }),
      ...(!recoveryOf(f.code) && { code: 'The code has 12 letters and numbers' }),
      ...(!goodPassword(f.password) && { password: 'Use 8 characters or more, with a letter and a number' }),
    };
    setWrong(bad);
    if (Object.keys(bad).length) return;
    setBusy(true);
    setProblem(null);
    const next = makeRecoveryCode();
    try {
      setDone({ signedIn: await whenReady(() => wsApi.reset({ email: emailOf(f.email), recoveryCode: f.code, password: f.password, newRecoveryCode: next })), code: next });
    } catch (err) {
      setProblem(whyNot(err));
      setBusy(false);
    }
  };
  if (done) {
    return (
      <div className="space-y-4">
        <h1 className="enter-title">Your new password works</h1>
        <p className="text-[14px] ws-muted">The old recovery code is used up. This is your new one. Keep it where only you can see it.</p>
        <KeepCode code={done.code} email={emailOf(f.email)} />
        <Go onClick={() => void onDone(done.signedIn, true)}>I have saved it. Open my workspace</Go>
      </div>
    );
  }
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void submit(e)}>
      <div className="flex items-center gap-2">
        <Link href="/login" className="enter-eye is-static -ml-2" aria-label="Back to log in"><ArrowLeft size={18} aria-hidden="true" /></Link>
        <h1 className="enter-title">Choose a new password</h1>
      </div>
      <p className="text-[13.5px] ws-muted">Use the recovery code you got when you signed up. Staff, shops and suppliers: ask your distributor for a new PIN.</p>
      <Problem>{problem}</Problem>
      <TextField label="Email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={f.email} onChange={set('email')} problem={wrong.email} autoFocus={!known} />
      <TextField label="Recovery code" className="mono uppercase" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="KX7M-2QHP-9TRD" value={f.code} onChange={(v) => set('code')(v.toUpperCase())} problem={wrong.code} autoFocus={Boolean(known)} />
      <PasswordField label="New password" autoComplete="new-password" rules value={f.password} onChange={set('password')} problem={wrong.password} />
      <Go busy={busy}>Save the new password</Go>
      <p className="text-[12.5px] ws-muted">No code? If you are still logged in on another device, open Settings there and change the password.</p>
    </form>
  );
};
