import React, { useEffect, useId, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, Loader2 } from 'lucide-react';
import { wakeServer } from '../lib/wake';
import { ApiError, handover, session, type SignedIn } from '../workspace/api';
import { newRecoveryCode, PASSWORD_RULES } from '../workspace/logins';

/** What the login page and the free-trial page have in common. */

/** People can fill in the form while the server starts; this waits for it instead of failing. */
export async function whenReady<T>(ask: () => Promise<T>): Promise<T> {
  if (!(await wakeServer())) throw new ApiError(0, 'Cannot reach ChannelPro. Check your internet connection and try again.');
  return ask();
}
export const whyNot = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

/** From here on this person is logged in, and the workspace can open without asking the server again. */
export function keep({ token, view, tag }: SignedIn, remember = true): void {
  session.set(token, remember);
  handover.shown = { view, tag };
}

/** Made on this device, so that it is known here even if the answer of the server gets lost. */
export const makeRecoveryCode = () => newRecoveryCode((n) => crypto.getRandomValues(new Uint32Array(1))[0] % n);

type Input = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>;
export const TextField = React.forwardRef<HTMLInputElement, Input & { label: string; value: string; onChange: (value: string) => void; problem?: string | null; hint?: React.ReactNode; inside?: React.ReactNode }>(
  ({ label, value, onChange, problem, hint, inside, className = '', ...input }, ref) => {
    const id = useId();
    return (
      <div>
        <label htmlFor={id} className="enter-label">{label}</label>
        <div className="relative">
          <input ref={ref} id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`enter-input ${className}`} aria-invalid={Boolean(problem)} aria-describedby={problem || hint ? `${id}-note` : undefined} {...input} />
          {inside}
        </div>
        {(problem || hint) && (
          <div id={`${id}-note`} className={`enter-note ${problem ? 'is-problem' : ''}`}>
            {problem || hint}
          </div>
        )}
      </div>
    );
  }
);
TextField.displayName = 'TextField';

/** A password that can be looked at. `rules` ticks off what a new one needs. */
export const PasswordField = React.forwardRef<HTMLInputElement, { label: string; value: string; onChange: (value: string) => void; problem?: string | null; rules?: boolean } & Input>(
  ({ rules, problem, ...field }, ref) => {
    const [open, setOpen] = useState(false);
    const [caps, setCaps] = useState(false);
    const watch = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') ?? false);
    return (
      <TextField
        {...field}
        ref={ref}
        type={open ? 'text' : 'password'}
        autoCapitalize="none"
        spellCheck={false}
        className="pr-12"
        problem={problem}
        onKeyDown={watch}
        onKeyUp={watch}
        hint={
          caps ? 'Caps Lock is on' : rules ? (
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              {PASSWORD_RULES.map(({ says, ok }) => (
                <span key={says} className={`enter-rule ${ok(field.value) ? 'is-met' : ''}`}>
                  <Check size={13} strokeWidth={3} aria-hidden="true" /> {says}
                </span>
              ))}
            </span>
          ) : undefined
        }
        inside={
          <button type="button" className="enter-eye" onClick={() => setOpen(!open)} aria-label={open ? 'Hide password' : 'Show password'} aria-pressed={open}>
            {open ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        }
      />
    );
  }
);
PasswordField.displayName = 'PasswordField';

/** The one button that matters. */
export const Go: React.FC<{ busy?: boolean; disabled?: boolean; tone?: 'gold' | 'ink'; onClick?: () => void; children: React.ReactNode }> = ({ busy = false, disabled = false, tone = 'gold', onClick, children }) => (
  <button type={onClick ? 'button' : 'submit'} className={`key key-${tone} enter-go`} disabled={busy || disabled} onClick={onClick} aria-busy={busy}>
    {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
    {children}
  </button>
);

export const Problem: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <div role="alert" className={children ? 'enter-problem' : ''}>
    {children}
  </div>
);

/** Shows the recovery code, once. */
export const KeepCode: React.FC<{ code: string; email: string }> = ({ code, email }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* copying is blocked here: the code is on the screen, to be written down */
    }
  };
  const text = `ChannelPro recovery code\n\n${code}\n\nLogin: ${email}\nIf you forget your password: open ${window.location.origin}/login/forgot and enter this code.\nIt works once. Keep it where only you can see it.\n`;
  return (
    <div className="keep-code">
      <div className="keep-code-letters mono">{code}</div>
      <div className="flex gap-2">
        <button type="button" className="ws-btn flex-1" onClick={() => void copy()}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy'}
        </button>
        <a className="ws-btn flex-1" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download="ChannelPro recovery code.txt">
          <Download size={15} /> Save as a file
        </a>
      </div>
      <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
    </div>
  );
};

/** Only a test server on somebody's own computer keeps accounts there. People should know that before they make one. */
export function useLocalServer(ask: () => Promise<{ keptIn?: string }>): boolean {
  const [local, setLocal] = useState(false);
  useEffect(() => {
    if (window.location.protocol === 'https:') return;
    let here = true;
    ask().then((info) => here && setLocal(info.keptIn === 'this computer'), () => undefined);
    return () => {
      here = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return local;
}
