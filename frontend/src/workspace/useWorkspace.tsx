import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { WsCommand, WsView } from './engine';
import { ManufacturerApp } from './ManufacturerApp';
import { OwnerConsole } from './owner/OwnerConsole';
import { RetailerApp } from './RetailerApp';
import { type Slip, slipFor, StampedSlip } from './stamps';
import { StaffApp } from './StaffApp';
import { type WorkspaceCtx, WsContext } from './ui';

/** Carries out what somebody pressed, and gives what they see afterwards. Throws what stands against it. */
export type Act = (name: WsCommand, body: unknown) => Promise<{ result: unknown; view: WsView }>;

const why = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');

/** What every screen of a workspace needs: the view, a way to act, and the messages that follow. */
export function useWorkspace(view: WsView | null, act: Act, refresh: () => Promise<void>, logout: () => void) {
  const [message, setMessage] = useState<{ id: number; text: string; error: boolean; slip?: Slip } | null>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef(view);
  latest.current = view;

  const say = useCallback((text: string, error = false, slip?: Slip) => {
    setMessage((was) => ({ id: (was?.id ?? 0) + 1, text, error, slip }));
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), error ? 6000 : slip ? 2800 : 3500);
  }, []);
  const toast = useCallback((text: string, error = false) => say(text, error), [say]);

  const attempt = useCallback<WorkspaceCtx['attempt']>(
    async <T,>(name: WsCommand, body: unknown, quiet = false) => {
      const before = latest.current;
      try {
        const { result, view: after } = await act(name, body);
        const slip = !quiet && before && slipFor(name, body, before, after);
        if (slip) say(`${slip.title} ${slip.stamp}`, false, slip);
        return { ok: true as const, result: result as T };
      } catch (err) {
        return { ok: false as const, error: why(err) };
      }
    },
    [act, say]
  );
  const run = useCallback<WorkspaceCtx['run']>(
    async <T,>(name: WsCommand, body: unknown, success?: string | ((r: T) => string)) => {
      const before = latest.current;
      try {
        const { result, view: after } = await act(name, body);
        const slip = before && slipFor(name, body, before, after);
        if (success || slip) say((typeof success === 'function' ? success(result as T) : success) || slip!.stamp, false, slip || undefined);
        return result as T;
      } catch (err) {
        toast(why(err), true);
        return null;
      }
    },
    [act, say, toast]
  );

  const ctx = useMemo<WorkspaceCtx | null>(() => (view ? { view, run, attempt, toast, refresh, logout } : null), [view, run, attempt, toast, refresh, logout]);
  const note = message?.slip ? (
    <StampedSlip key={message.id} slip={message.slip} message={message.text} />
  ) : message ? (
    <div className={`ws-toast ${message.error ? 'is-error' : ''}`} role="status" aria-live="polite">
      {message.text}
    </div>
  ) : null;
  return { ctx, note, toast };
}

/** The app of whoever is logged in. */
export const Workspace: React.FC<{ ctx: WorkspaceCtx; className?: string }> = ({ ctx, className = '' }) => (
  <WsContext.Provider value={ctx}>
    <div className={`ws-app ${className}`}>
      {ctx.view.role === 'owner' && <OwnerConsole />}
      {ctx.view.role === 'staff' && <StaffApp />}
      {ctx.view.role === 'retailer' && <RetailerApp />}
      {ctx.view.role === 'manufacturer' && <ManufacturerApp />}
    </div>
  </WsContext.Provider>
);
