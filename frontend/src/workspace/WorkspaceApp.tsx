import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { wakeServer } from '../lib/wake';
import { ApiError, session, wsApi, type Shown } from './api';
import { AuthScreens } from './AuthScreens';
import type { PlanId, WsCommand, WsView } from './engine';
import { WorkspaceCtx, WsContext } from './ui';
import { OwnerConsole } from './owner/OwnerConsole';
import { StaffApp } from './StaffApp';
import { RetailerApp } from './RetailerApp';
import { ManufacturerApp } from './ManufacturerApp';
import { WakingNote } from './WakingNote';
import { type Slip, slipFor, StampedSlip } from './stamps';
import type { DemoRole } from '../components/WhoSeesWhat';

interface Props {
  start: 'signup' | 'login' | 'demo';
  plan?: PlanId;
  /** Log straight in to the demo as this person. */
  demoAs?: DemoRole;
  onExit: () => void;
  /** Opens the full ChannelPro app (forecast, auto-reorder, WhatsApp orders, Tally-style books…). */
  onOpenFullApp?: () => void;
}

/** Entry to a subscriber's workspace: sign-up or log-in, then the app for that login's role. */
export const WorkspaceApp: React.FC<Props> = ({ start, plan, demoAs, onExit, onOpenFullApp }) => {
  const [mode, setMode] = useState<'signup' | 'login'>(start === 'signup' ? 'signup' : 'login');
  const [shown, setShown] = useState<Shown | null>(null);
  const view: WsView | null = shown?.view ?? null;
  const latest = useRef<Shown | null>(null);
  latest.current = shown;
  const [resume, setResume] = useState<'no' | 'opening' | 'failed'>(start !== 'demo' && session.get() ? 'opening' : 'no');
  const [toastMsg, setToastMsg] = useState<{ id: number; text: string; error: boolean; slip?: Slip } | null>(null);
  const timer = useRef<number | null>(null);
  /** Only the first time: logging out must not log the same person straight back in. */
  const [enterAs, setEnterAs] = useState(demoAs);

  const say = useCallback((text: string, error = false, slip?: Slip) => {
    setToastMsg((was) => ({ id: (was?.id ?? 0) + 1, text, error, slip }));
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(null), error ? 6000 : slip ? 2800 : 3500);
  }, []);
  const toast = useCallback((text: string, error = false) => say(text, error), [say]);

  const logout = useCallback(() => {
    session.clear();
    setShown(null);
    setResume('no');
    setMode('login');
  }, []);

  const refresh = useCallback(async () => {
    if (!session.get()) return;
    const before = latest.current;
    try {
      const news = await wsApi.state(before?.tag);
      // If something was saved while we were asking, that answer is the newer one.
      if (news && latest.current === before) setShown(news);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        toast(err.message, true);
      }
    }
  }, [logout, toast]);

  // Resume a saved session. A sleeping server or a bad connection is no reason to ask for a login again.
  const open = useCallback(async () => {
    setResume('opening');
    try {
      await wakeServer();
      setShown(await wsApi.state());
      setResume('no');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) logout();
      else setResume('failed');
    }
  }, [logout]);
  useEffect(() => {
    if (start !== 'demo' && session.get()) void open();
  }, [open, start]);

  // Keep notifications and other people's updates fresh while the tab is open.
  useEffect(() => {
    if (!view) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 25000);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [view, refresh]);

  const run = useCallback(
    async <T,>(name: WsCommand, body: unknown, success?: string | ((r: T) => string)): Promise<T | null> => {
      try {
        const before = latest.current?.view;
        const res = await wsApi.action<T>(name, body);
        setShown({ view: res.view, tag: res.tag });
        const slip = before && slipFor(name, body, before, res.view);
        if (success || slip) say((typeof success === 'function' ? success(res.result) : success) || slip!.stamp, false, slip || undefined);
        return res.result;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) logout();
        toast(err instanceof Error ? err.message : 'Something went wrong', true);
        return null;
      }
    },
    [logout, toast, say]
  );

  const attempt = useCallback(async <T,>(name: WsCommand, body: unknown) => {
    try {
      const before = latest.current?.view;
      const res = await wsApi.action<T>(name, body);
      setShown({ view: res.view, tag: res.tag });
      const slip = before && slipFor(name, body, before, res.view);
      if (slip) say(`${slip.title} ${slip.stamp}`, false, slip);
      return { ok: true as const, result: res.result };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) logout();
      return { ok: false as const, error: err instanceof Error ? err.message : 'Something went wrong' };
    }
  }, [logout, say]);

  const ctx = useMemo<WorkspaceCtx | null>(() => (view ? { view, run, attempt, toast, refresh, logout } : null), [view, run, attempt, toast, refresh, logout]);

  const toastNode = toastMsg?.slip ? (
    <StampedSlip key={toastMsg.id} slip={toastMsg.slip} message={toastMsg.text} />
  ) : toastMsg ? (
    <div className={`ws-toast ${toastMsg.error ? 'is-error' : ''}`} role="status" aria-live="polite">
      {toastMsg.text}
    </div>
  ) : null;

  if (resume !== 'no' && !view) {
    return (
      <div className="ws-app flex items-center justify-center px-4">
        <div className="w-full max-w-[420px] flex flex-col items-center gap-4 text-center">
          {resume === 'opening' ? (
            <>
              <div className="flex items-center gap-2 ws-muted text-sm">
                <Loader2 size={16} className="animate-spin" /> Opening your workspace…
              </div>
              <WakingNote meanwhile="Your workspace opens by itself." />
            </>
          ) : (
            <>
              <div className="ws-h1">Could not open your workspace</div>
              <p className="text-[13.5px] ws-muted">You are still logged in. Check your internet connection and try again.</p>
              <div className="flex gap-2">
                <button className="ws-btn ws-btn-primary" onClick={() => void open()}>Try again</button>
                <button className="ws-btn" onClick={logout}>Use another login</button>
              </div>
            </>
          )}
        </div>
        {toastNode}
      </div>
    );
  }

  if (!ctx) {
    return (
      <>
        <AuthScreens
          mode={mode}
          demoFirst={start === 'demo'}
          demoAs={enterAs}
          plan={plan}
          onBack={onExit}
          onSwitch={setMode}
          onSignedIn={({ token, view: v, tag }) => {
            session.set(token, v.tenant.isDemo);
            setEnterAs(undefined);
            setShown({ view: v, tag });
          }}
        />
        {toastNode}
      </>
    );
  }

  return (
    <WsContext.Provider value={ctx}>
      <div className="ws-app">
        {ctx.view.role === 'owner' && <OwnerConsole onExit={onExit} onOpenFullApp={onOpenFullApp} />}
        {ctx.view.role === 'staff' && <StaffApp />}
        {ctx.view.role === 'retailer' && <RetailerApp />}
        {ctx.view.role === 'manufacturer' && <ManufacturerApp />}
      </div>
      {toastNode}
    </WsContext.Provider>
  );
};
