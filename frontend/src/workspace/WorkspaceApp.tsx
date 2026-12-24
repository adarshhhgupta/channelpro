import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { go, useAddress } from '../lib/address';
import { wakeServer } from '../lib/wake';
import { ApiError, session, type Shown, wsApi } from './api';
import { AuthScreens } from './AuthScreens';
import { PLANS } from './engine';
import { type Act, useWorkspace, Workspace } from './useWorkspace';
import { WakingNote } from './WakingNote';

/** A distributor's own account at `/app`: sign up or log in, then the app for that login. */
export const WorkspaceApp: React.FC = () => {
  const { path, query } = useAddress();
  const [shown, setShown] = useState<Shown | null>(null);
  const view = shown?.view ?? null;
  const latest = useRef<Shown | null>(null);
  latest.current = shown;
  const [resume, setResume] = useState<'no' | 'opening' | 'failed'>(session.get() ? 'opening' : 'no');

  const logout = useCallback(() => {
    session.clear();
    setShown(null);
    setResume('no');
    go('/app', true);
  }, []);

  const act = useCallback<Act>(
    async (name, body) => {
      try {
        const done = await wsApi.action(name, body);
        setShown({ view: done.view, tag: done.tag });
        return done;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) logout();
        throw err;
      }
    },
    [logout]
  );

  const says = useRef<(text: string, error?: boolean) => void>(() => undefined);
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
        says.current(err.message, true);
      }
    }
  }, [logout]);

  const { ctx, note, toast } = useWorkspace(view, act, refresh, logout);
  says.current = toast;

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
    if (session.get()) void open();
  }, [open]);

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

  if (ctx) {
    return (
      <>
        <Workspace ctx={ctx} />
        {note}
      </>
    );
  }
  if (resume !== 'no') {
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
        {note}
      </div>
    );
  }
  return (
    <>
      <AuthScreens
        mode={path[1] === 'signup' ? 'signup' : 'login'}
        plan={PLANS.find((p) => p.id === query.get('plan'))?.id}
        onSignedIn={({ token, view: v, tag }) => {
          session.set(token);
          setShown({ view: v, tag });
          if (path[1] === 'signup') go('/app', true);
        }}
      />
      {note}
    </>
  );
};
