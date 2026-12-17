import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ApiError, session, wsApi } from './api';
import { AuthScreens } from './AuthScreens';
import type { PlanId, WsCommand, WsView } from './engine';
import { WorkspaceCtx, WsContext } from './ui';
import { OwnerConsole } from './owner/OwnerConsole';
import { StaffApp } from './StaffApp';
import { RetailerApp } from './RetailerApp';
import { ManufacturerApp } from './ManufacturerApp';

interface Props {
  start: 'signup' | 'login';
  plan?: PlanId;
  onExit: () => void;
  /** Opens the full ChannelPro app (forecast, auto-reorder, WhatsApp orders, Tally-style books…). */
  onOpenFullApp?: () => void;
}

/** Entry to a subscriber's workspace: sign-up or log-in, then the app for that login's role. */
export const WorkspaceApp: React.FC<Props> = ({ start, plan, onExit, onOpenFullApp }) => {
  const [mode, setMode] = useState<'signup' | 'login'>(start);
  const [view, setView] = useState<WsView | null>(null);
  const [booting, setBooting] = useState(Boolean(session.get()));
  const [toastMsg, setToastMsg] = useState<{ text: string; error: boolean } | null>(null);
  const timer = useRef<number | null>(null);

  const toast = useCallback((text: string, error = false) => {
    setToastMsg({ text, error });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(null), error ? 6000 : 3500);
  }, []);

  const logout = useCallback(() => {
    session.set(null);
    setView(null);
    setMode('login');
  }, []);

  const refresh = useCallback(async () => {
    if (!session.get()) return;
    try {
      setView(await wsApi.state());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        toast(err.message, true);
      }
    }
  }, [logout, toast]);

  // Resume a saved session.
  useEffect(() => {
    if (!session.get()) return;
    wsApi
      .state()
      .then(setView)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) session.set(null);
        else toast(err instanceof Error ? err.message : 'Could not load your workspace', true);
      })
      .finally(() => setBooting(false));
  }, [toast]);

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
        const res = await wsApi.action<T>(name, body);
        setView(res.view);
        if (success) toast(typeof success === 'function' ? success(res.result) : success);
        return res.result;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) logout();
        toast(err instanceof Error ? err.message : 'Something went wrong', true);
        return null;
      }
    },
    [logout, toast]
  );

  const attempt = useCallback(async <T,>(name: WsCommand, body: unknown) => {
    try {
      const res = await wsApi.action<T>(name, body);
      setView(res.view);
      return { ok: true as const, result: res.result };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) logout();
      return { ok: false as const, error: err instanceof Error ? err.message : 'Something went wrong' };
    }
  }, [logout]);

  const ctx = useMemo<WorkspaceCtx | null>(() => (view ? { view, run, attempt, toast, refresh, logout } : null), [view, run, attempt, toast, refresh, logout]);

  const toastNode = toastMsg ? (
    <div className={`ws-toast ${toastMsg.error ? 'is-error' : ''}`} role="status" aria-live="polite">
      {toastMsg.text}
    </div>
  ) : null;

  if (booting && !view) {
    return (
      <div className="ws-app flex items-center justify-center">
        <div className="flex items-center gap-2 ws-muted text-sm">
          <Loader2 size={16} className="animate-spin" /> Opening your workspace…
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
          plan={plan}
          onBack={onExit}
          onSwitch={setMode}
          onSignedIn={(token, v) => {
            session.set(token);
            setView(v);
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
