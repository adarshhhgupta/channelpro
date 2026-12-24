import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { go } from '../lib/address';
import { wakeServer } from '../lib/wake';
import { isForeseen, type Sent, withSent } from './ahead';
import { ApiError, handover, session, type Shown, wsApi } from './api';
import { type Act, useWorkspace, Workspace } from './useWorkspace';
import { WakingNote } from './WakingNote';

/** Whoever is not logged in goes to the login page, and from there back to where they wanted to go. */
const toLogin = (ended = false) => {
  const here = window.location.pathname + window.location.search;
  const query = String(new URLSearchParams({ ...(here !== '/app' && here.startsWith('/app') && { next: here }), ...(ended && { ended: '1' }) }));
  go(`/login${query && `?${query}`}`, true);
};

/** A distributor's own account at `/app`: the app for whoever is logged in. */
export const WorkspaceApp: React.FC = () => {
  // The login page has just been given what we show first
  const [shown, setShown] = useState<Shown | null>(handover.shown);
  /** Changes that are on the screen already, but not answered by the server yet. */
  const [sent, setSent] = useState<Sent[]>([]);
  const view = useMemo(() => (shown?.view.role === 'owner' ? withSent(shown.view, sent) : shown?.view ?? null), [shown, sent]);
  const latest = useRef<Shown | null>(null);
  latest.current = shown;
  const seen = useRef(view);
  seen.current = view;
  const [resume, setResume] = useState<'opening' | 'failed'>('opening');

  const logout = useCallback(() => {
    session.clear();
    go('/login', true);
  }, []);
  /** The server does not know this login any more. */
  const ended = useCallback(() => {
    session.clear();
    toLogin(true);
  }, []);

  const count = useRef(0);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const foreseen = useCallback((name: Sent['name'], body: unknown) => seen.current?.role === 'owner' && isForeseen(seen.current, { n: 0, at: new Date().toISOString(), name, body }), []);
  const act = useCallback<Act>(
    async (name, body) => {
      const mine: Sent = { n: ++count.current, at: new Date().toISOString(), name, body };
      if (foreseen(name, body)) setSent((list) => [...list, mine]);
      const answered = () => setSent((list) => (list.some((s) => s.n === mine.n) ? list.filter((s) => s.n !== mine.n) : list));
      // One after the other, because a later change may need an earlier one: approve first, then load the van.
      const answer = line.current.then(() => wsApi.action(name, body));
      line.current = answer.catch(() => undefined);
      try {
        const done = await answer;
        setShown({ view: done.view, tag: done.tag });
        answered();
        return done;
      } catch (err) {
        answered();
        if (err instanceof ApiError && err.status === 401) ended();
        throw err;
      }
    },
    [ended, foreseen]
  );

  const refresh = useCallback(async () => {
    if (!session.get()) return toLogin(); // logged out in another tab
    const before = latest.current;
    try {
      const news = await wsApi.state(before?.tag);
      // If something was saved while we were asking, that answer is the newer one.
      if (news && latest.current === before) setShown(news);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) ended();
    }
  }, [ended]);

  const { ctx, note } = useWorkspace(view, act, refresh, logout, foreseen);

  // Resume a saved session. A sleeping server or a bad connection is no reason to ask for a login again.
  const open = useCallback(async () => {
    setResume('opening');
    try {
      await wakeServer();
      setShown(await wsApi.state());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) ended();
      else setResume('failed');
    }
  }, [ended]);
  useEffect(() => {
    if (!session.get()) toLogin();
    else if (handover.shown) void refresh();
    else void open();
    handover.shown = null;
  }, [open, refresh]);

  // Keep notifications and other people's updates fresh while the tab is open.
  useEffect(() => {
    if (!view) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 25000);
    const onFocus = () => void refresh();
    // Somebody logged in or out in another tab
    const onStorage = (e: StorageEvent) => e.key === session.key && void refresh();
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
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
};
