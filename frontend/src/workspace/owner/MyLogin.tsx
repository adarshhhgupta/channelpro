import React, { useEffect, useState } from 'react';
import { Database, KeyRound, LifeBuoy, Mail, MonitorSmartphone } from 'lucide-react';
import { KeepCode, makeRecoveryCode, PasswordField, Problem, TextField, whyNot } from '../../enter/parts';
import { remembered, whoIs } from '../../enter/remembered';
import { session, wsApi } from '../api';
import { emailOf, goodPassword, isEmail } from '../logins';
import { Badge, Card, Modal } from '../ui';
import { useOwner } from './OwnerConsole';
import '../../enter/enter.css';

type Change = 'password' | 'email' | 'code' | 'others';
const TITLE: Record<Change, string> = { password: 'Change your password', email: 'Change your login email', code: 'Make a new recovery code', others: 'Log out all other devices' };
const DOES: Record<Change, string> = {
  password: 'You stay logged in here. All your other devices are logged out.',
  email: 'You use the new email the next time you log in.',
  code: 'If you ever forget your password, this code lets you choose a new one. An older code stops working.',
  others: 'Only this device stays logged in. Use it when a phone was lost or you logged in on somebody else’s computer.',
};

/** How the owner logs in, and where the data of this workspace is kept. */
export const MyLogin: React.FC = () => {
  const { view, toast } = useOwner();
  const [open, setOpen] = useState<Change | null>(null);
  const [keptIn, setKeptIn] = useState<string>();
  const demo = view.tenant.isDemo;
  useEffect(() => {
    if (!demo) wsApi.info().then((i) => setKeptIn(i.keptIn), () => undefined);
  }, [demo]);

  const change = (what: Change) => (demo ? toast('The sample company has no password. In your own account this works.', true) : setOpen(what));
  const row = (icon: React.ReactNode, title: string, text: React.ReactNode, what?: Change, button?: string) => (
    <li className="flex items-center gap-3 py-3">
      <span className="ws-muted shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium">{title}</div>
        <div className="text-[12.5px] ws-muted break-words">{text}</div>
      </div>
      {what && <button className="ws-btn ws-btn-sm shrink-0" onClick={() => change(what)}>{button}</button>}
    </li>
  );
  return (
    <Card title="Your own login" pad>
      <ul className="-my-3 divide-y divide-[var(--line)]">
        {row(<Mail size={17} />, 'Email', view.me.email, 'email', 'Change')}
        {row(<KeyRound size={17} />, 'Password', 'At least 8 characters', 'password', 'Change')}
        {row(<LifeBuoy size={17} />, 'Recovery code', view.hasRecoveryCode || demo ? 'You have one. It lets you choose a new password if you forget yours.' : <><Badge tone="warn">Missing</Badge> Without it nobody can let you in again if you forget your password.</>, 'code', view.hasRecoveryCode || demo ? 'New code' : 'Make one')}
        {row(<MonitorSmartphone size={17} />, 'Other devices', 'You stay logged in on every device you use at least every 90 days.', 'others', 'Log them out')}
        {row(
          <Database size={17} />,
          'Where your data is kept',
          demo ? 'The sample company lives only in this browser.' : keptIn === 'this computer' ? 'On this computer, in the folder backend/.data. This is a test copy: nothing of it is on the live website.' : 'In the online database of ChannelPro in Mumbai, apart from every other distributor, with a backup every night. Not on your phone or computer.'
        )}
      </ul>
      {open && <ChangeLogin what={open} onClose={() => setOpen(null)} />}
    </Card>
  );
};

const LATER = 'channelpro-code-later';
const askedLately = () => {
  try {
    return Number(localStorage.getItem(LATER)) > Date.now() - 7 * 86_400_000;
  } catch {
    return false;
  }
};
/** One line above the page for an owner who would lose the account with the password. "Later" keeps it away for a week. */
export const CodeReminder: React.FC = () => {
  const { view } = useOwner();
  const [later, setLater] = useState(askedLately);
  const [open, setOpen] = useState(false);
  // While the new code is being shown, the server knows it already
  if (!open && (later || view.hasRecoveryCode || view.tenant.isDemo)) return null;
  const wait = () => {
    setLater(true);
    try {
      localStorage.setItem(LATER, String(Date.now()));
    } catch {
      /* it asks again next time */
    }
  };
  return (
    <div className="px-4 sm:px-6 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] border-b bg-[var(--amber-soft)] text-[var(--ink)] border-[var(--line)]">
      <span className="min-w-0">
        <b className="font-semibold">You have no recovery code yet.</b> With it you get in again if you ever forget your password.
      </span>
      <span className="flex gap-4">
        <button className="underline font-medium py-1" onClick={() => setOpen(true)}>Make one now</button>
        <button className="ws-muted py-1" onClick={wait}>Later</button>
      </span>
      {open && <ChangeLogin what="code" onClose={() => setOpen(false)} />}
    </div>
  );
};

const ChangeLogin: React.FC<{ what: Change; onClose: () => void }> = ({ what, onClose }) => {
  const { view, refresh, toast } = useOwner();
  const [f, setF] = useState({ password: '', next: '', email: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const set = (key: keyof typeof f) => (value: string) => {
    setF({ ...f, [key]: value });
    setProblem(null);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (what === 'password' && !goodPassword(f.next)) return setProblem('Use 8 characters or more for the new password, with a letter and a number');
    if (what === 'email' && !isEmail(emailOf(f.email))) return setProblem('Enter the new email');
    if (!f.password) return setProblem('Enter your password');
    setBusy(true);
    const fresh = makeRecoveryCode();
    try {
      const signedIn = await wsApi.myLogin({ password: f.password, ...(what === 'password' ? { newPassword: f.next } : what === 'email' ? { email: emailOf(f.email) } : what === 'code' ? { recoveryCode: fresh } : { logOutOthers: true }) });
      session.renew(session.get() ?? '', signedIn.token);
      if (what === 'email') {
        const old = remembered.list().find((r) => r.kind === 'owner' && r.email === view.me.email);
        if (old) remembered.forget(old);
        remembered.add({ ...whoIs(signedIn.view), kind: 'owner', email: emailOf(f.email) });
      }
      await refresh();
      if (what === 'code') return setCode(fresh);
      toast({ password: 'Password changed', email: 'Login email changed', others: 'All other devices are logged out' }[what]);
      onClose();
    } catch (err) {
      setProblem(whyNot(err));
      setBusy(false);
    }
  };
  if (code) {
    return (
      <Modal title="Your new recovery code" onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={onClose}>I have saved it</button>}>
        <p className="text-[13px] ws-muted">Write it down or save it where only you can see it. It is shown only now.</p>
        <KeepCode code={code} email={view.me.email ?? ''} />
      </Modal>
    );
  }
  return (
    <Modal
      title={TITLE[what]}
      onClose={onClose}
      footer={
        <>
          <button className="ws-btn" onClick={onClose}>Cancel</button>
          <button className="ws-btn ws-btn-primary" form="my-login" disabled={busy}>{what === 'code' ? 'Make the code' : what === 'others' ? 'Log them out' : 'Save'}</button>
        </>
      }
    >
      <form id="my-login" noValidate className="space-y-4" onSubmit={(e) => void save(e)}>
        <p className="text-[13px] ws-muted">{DOES[what]}</p>
        <Problem>{problem}</Problem>
        <input type="email" name="email" autoComplete="username" value={view.me.email ?? ''} readOnly hidden />
        {what === 'email' && <TextField label="New email" type="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={set('email')} autoFocus />}
        <PasswordField label={what === 'password' ? 'Your password now' : 'Your password'} autoComplete="current-password" value={f.password} onChange={set('password')} autoFocus={what !== 'email'} />
        {what === 'password' && <PasswordField label="New password" autoComplete="new-password" rules value={f.next} onChange={set('next')} />}
      </form>
    </Modal>
  );
};
