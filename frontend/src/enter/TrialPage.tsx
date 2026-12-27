import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { go, Link, useAddress } from '../lib/address';
import { LIVE_FROM_HERE } from '../lib/config';
import { ApiError, session, wsApi } from '../workspace/api';
import { emailOf, goodPassword, isEmail, likelyEmail, phoneOf } from '../workspace/logins';
import { PLANS, type PlanId, TRIAL_DAYS } from '../workspace/plans';
import { WakingNote } from '../workspace/WakingNote';
import { Go, keep, KeepCode, makeRecoveryCode, PasswordField, Problem, TextField, useLocalServer, whenReady, whyNot } from './parts';
import { remembered, whoIs } from './remembered';
import { plotScene } from './scenes';
import { Stage } from './Stage';
import './enter.css';

const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];
const STEPS = ['Your business', 'You', 'Your login'];

const EMPTY = { companyName: '', city: '', state: '', ownerName: '', phone: '', email: '', password: '' };
type Form = typeof EMPTY;
/** What is still wrong or missing, in simple words. */
const CHECKS: { [K in keyof Form]?: (f: Form) => string | false } = {
  companyName: (f) => f.companyName.trim().length < 2 && 'Enter the name of your business',
  city: (f) => !f.city.trim() && 'Enter your city',
  ownerName: (f) => f.ownerName.trim().length < 2 && 'Enter your name',
  phone: (f) => !phoneOf(f.phone) && 'Enter a 10-digit Indian mobile number',
  email: (f) => !isEmail(emailOf(f.email)) && 'Enter your email',
  password: (f) => !goodPassword(f.password) && 'Use 8 characters or more, with a letter and a number',
};
const FIELDS: (keyof Form)[][] = [['companyName', 'city'], ['ownerName', 'phone'], ['email', 'password']];
const wrongIn = (step: number, f: Form) => Object.fromEntries(FIELDS[step].flatMap((k) => { const says = CHECKS[k]?.(f); return says ? [[k, says]] : []; })) as Partial<Form>;
const isDone = (step: number, f: Form) => !Object.keys(wrongIn(step, f)).length;

/** What was typed survives a reload and the Back button. The password does not: it is never written down. */
const DRAFT = 'channelpro-trial';
const readDraft = (): Form => {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(DRAFT) || '{}'), password: '' };
  } catch {
    return EMPTY;
  }
};
const writeDraft = (f: Form | null) => {
  try {
    if (f) sessionStorage.setItem(DRAFT, JSON.stringify({ ...f, password: '' }));
    else sessionStorage.removeItem(DRAFT);
  } catch {
    /* then it is typed again */
  }
};
const price = (id: PlanId) => {
  const p = PLANS.find((x) => x.id === id)!;
  return p.pricePerMonth ? `₹${(p.pricePerMonth / 100).toLocaleString('en-IN')} a month` : 'price on request';
};

/** Starting a free trial: an empty page in the morning, on which your own yard goes up while you fill in the form. */
export const TrialPage: React.FC = () => {
  const { query } = useAddress();
  const already = useState(() => Boolean(session.get()))[0];
  const [plot] = useState(plotScene);
  const [f, setF] = useState<Form>(readDraft);
  const [plan, setPlan] = useState<PlanId>(PLANS.find((p) => p.id === query.get('plan'))?.id ?? 'growth');
  const [wrong, setWrong] = useState<Partial<Form>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; taken?: boolean } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const local = useLocalServer(wsApi.info);
  const form = useRef<HTMLFormElement>(null);

  // Every step has its own address, so the Back button of the browser goes one step back. Nobody can skip one.
  const wanted = Math.min(2, Math.max(0, Number(query.get('step') || 1) - 1));
  const first = [0, 1].find((s) => !isDone(s, f)) ?? 2;
  const step = Math.min(wanted, first);
  const to = (s: number) => go(`/free-trial?${new URLSearchParams({ ...(query.get('plan') && { plan }), ...(s && { step: String(s + 1) }) })}`.replace(/\?$/, ''));

  useEffect(() => {
    if (already) go('/app', true);
  }, [already]);
  useEffect(() => {
    if (!code) writeDraft(f);
    plot.show({ name: f.companyName, city: f.city.trim(), business: isDone(0, f), person: isDone(1, f), login: isDone(2, f) || code !== null, open: code !== null });
  }, [plot, f, code]);
  // The keyboard goes along to the next step, but the page does not jump when it opens
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current !== step) form.current?.querySelector('input')?.focus();
    shown.current = step;
  }, [step]);
  if (already) return null;

  const set = (key: keyof Form) => (value: string) => {
    setF((was) => ({ ...was, [key]: value }));
    setWrong((was) => ({ ...was, [key]: undefined }));
    setProblem(null);
  };
  const field = (key: keyof Form) => ({ value: f[key], onChange: set(key), problem: wrong[key] });
  const guess = likelyEmail(f.email);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const bad = wrongIn(step, f);
    setWrong(bad);
    const [worst] = Object.keys(bad);
    if (worst) return form.current?.querySelector<HTMLInputElement>(`[name=${worst}]`)?.focus();
    if (step < 2) return to(step + 1);
    setBusy(true);
    setProblem(null);
    const recoveryCode = makeRecoveryCode();
    try {
      const signedIn = await whenReady(() => wsApi.signup({ ...f, email: emailOf(f.email), plan, recoveryCode }));
      const { view } = signedIn;
      keep(signedIn);
      remembered.add({ ...whoIs(view), kind: 'owner', email: view.me.email ?? emailOf(f.email) });
      writeDraft(null);
      // An account that was there already, with this password, has its own code. This one would not work.
      const mine = view.role === 'owner' && Date.now() - Date.parse(view.tenant.createdAt) < 10 * 60_000;
      if (!mine) return go('/app', true);
      setCode(recoveryCode);
      window.scrollTo(0, 0);
    } catch (err) {
      setProblem({ text: whyNot(err), taken: err instanceof ApiError && err.status === 409 });
      setBusy(false);
    }
  };

  return (
    <div className="trial">
      <header className="enter-top">
        <Link href="/" aria-label="ChannelPro, main page"><Logo /></Link>
        <div className="flex items-center gap-3">
          <ThemeToggle compact />
          {!code && <span className="text-[13.5px] ws-muted"><span className="hidden sm:inline">Already have an account? </span><Link href="/login" className="enter-link">Log in</Link></span>}
        </div>
      </header>
      <div className="trial-grid">
        <main className="trial-form">
          {code ? (
            <div className="space-y-5">
              <h1 className="trial-title">{f.companyName.trim()} is open</h1>
              <div>
                <h2 className="font-semibold text-[15.5px]">Keep this recovery code</h2>
                <p className="text-[14px] ws-muted mt-1">If you ever forget your password, only this code lets you choose a new one. Write it down or save it where only you can see it.</p>
              </div>
              <KeepCode code={code} email={emailOf(f.email)} />
              <Go tone="ink" onClick={() => go('/app', true)}>I have saved it. Open my workspace</Go>
            </div>
          ) : (
            <form ref={form} noValidate onSubmit={(e) => void submit(e)}>
              <h1 className="trial-title">Start your free trial</h1>
              <p className="text-[15px] ws-muted mt-2">{TRIAL_DAYS} days with everything in it. No card needed. Your own yard goes up while you fill this in.</p>
              <ol className="trial-steps" aria-label="Steps">
                {STEPS.map((name, s) => {
                  const done = s < step || (s < first && s !== step);
                  return (
                    <li key={name} className={s === step ? 'is-now' : done ? 'is-done' : ''} aria-current={s === step ? 'step' : undefined}>
                      <button type="button" disabled={s > first || s === step} onClick={() => to(s)}>
                        <span className="trial-dot">{done ? <Check size={13} strokeWidth={3} aria-label="Done" /> : s + 1}</span>
                        {name}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="space-y-4" key={step}>
                <WakingNote meanwhile="You can already fill in the form." />
                <Problem>
                  {problem && (
                    <>
                      {problem.text} {problem.taken && <Link href={`/login?email=${encodeURIComponent(emailOf(f.email))}`} className="underline font-medium">Log in</Link>}
                    </>
                  )}
                </Problem>
                {step === 0 && (
                  <>
                    <TextField label="Name of your business" name="companyName" autoComplete="organization" placeholder="Shree Ganesh Distributors" maxLength={120} {...field('companyName')} />
                    <div className="grid sm:grid-cols-2 gap-4">
                      <TextField label="City" name="city" autoComplete="address-level2" maxLength={80} {...field('city')} />
                      <div>
                        <label htmlFor="trial-state" className="enter-label">State</label>
                        <select id="trial-state" name="state" autoComplete="address-level1" className="enter-input" value={f.state} onChange={(e) => set('state')(e.target.value)}>
                          <option value="">Choose</option>
                          {STATES.map((s) => <option key={s}>{s}</option>)}
                        </select>
                      </div>
                    </div>
                  </>
                )}
                {step === 1 && (
                  <>
                    <TextField label="Your name" name="ownerName" autoComplete="name" maxLength={80} {...field('ownerName')} />
                    <TextField label="Your mobile number" name="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98450 12345" {...field('phone')} />
                  </>
                )}
                {step === 2 && (
                  <>
                    <TextField
                      label="Email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={120}
                      hint={guess ? <button type="button" className="enter-link" onClick={() => set('email')(guess)}>Did you mean {guess}?</button> : 'You log in with this.'}
                      {...field('email')}
                    />
                    <PasswordField label="Choose a password" name="password" autoComplete="new-password" rules {...field('password')} />
                    <PlanChoice plan={plan} set={setPlan} />
                  </>
                )}
                <div className="flex items-center gap-3 pt-2">
                  {step > 0 && (
                    <button type="button" className="ws-btn trial-back" onClick={() => to(step - 1)}>
                      <ArrowLeft size={16} aria-hidden="true" /> Back
                    </button>
                  )}
                  <Go tone="ink" busy={busy}>{step === 2 ? 'Create my account' : 'Next'}</Go>
                </div>
              </div>
              {LIVE_FROM_HERE && <p className="trial-local">Connected to the live website. The account you make here works there too.</p>}
              {local && <p className="trial-local">This is a test copy on your own computer. The account you make here is kept on this computer and is not on the live website. For one that works in both, start the site with <code>npm run live</code>.</p>}
            </form>
          )}
        </main>
        <aside className="trial-side">
          <Stage scene={plot} className="trial-scene" />
          <ul className="trial-facts">
            <li><b>{TRIAL_DAYS} days free</b> with every feature</li>
            <li><b>No card</b> and nothing to cancel</li>
            <li><b>Your data stays</b> yours, also after the trial</li>
          </ul>
        </aside>
      </div>
    </div>
  );
};

/** Nobody has to decide this now, so it is one line until somebody wants to. */
const PlanChoice: React.FC<{ plan: PlanId; set: (p: PlanId) => void }> = ({ plan, set }) => {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <p className="text-[13px] ws-muted">
        After the trial: {PLANS.find((p) => p.id === plan)!.name}, {price(plan)}.{' '}
        <button type="button" className="enter-link" onClick={() => setOpen(true)}>Change</button>
      </p>
    );
  }
  return (
    <fieldset>
      <legend className="enter-label">Plan after the trial</legend>
      <div className="grid grid-cols-3 gap-2">
        {PLANS.map((p) => (
          <label key={p.id} className={`trial-plan ${plan === p.id ? 'is-on' : ''}`}>
            <input type="radio" name="plan" className="sr-only" checked={plan === p.id} onChange={() => set(p.id)} />
            <b>{p.name}</b>
            <span>{price(p.id)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
