import { useEffect, useSyncExternalStore } from 'react';
import { API_BASE } from './config';

/**
 * The free server sleeps after 15 quiet minutes and needs up to a minute to start again. The homepage
 * wakes it the moment it opens, so most of that passes while people read. Everything that needs the
 * server shares this one wait instead of failing or asking separately.
 */
export type ServerState = 'waking' | 'awake' | 'down';

const ASLEEP_AFTER = 14 * 60_000;
const ONE_TRY = 75_000;
const GIVE_UP_AFTER = 150_000;

let state: ServerState = 'waking';
let lastAnswer = 0;
let waiting: Promise<boolean> | null = null;
const watchers = new Set<() => void>();

function set(next: ServerState) {
  if (next === state) return;
  state = next;
  watchers.forEach((w) => w());
}

/** Any answer from the server shows that it is up. */
export function serverAnswered(): void {
  lastAnswer = Date.now();
  set('awake');
}

/** Resolves once the server is ready: at once if it answered lately, false if it cannot be reached. */
export function wakeServer(): Promise<boolean> {
  if (state === 'awake' && Date.now() - lastAnswer < ASLEEP_AFTER) return Promise.resolve(true);
  waiting ??= knock().finally(() => {
    waiting = null;
  });
  return waiting;
}

async function knock(): Promise<boolean> {
  set('waking');
  const until = Date.now() + GIVE_UP_AFTER;
  while (Date.now() < until) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ONE_TRY);
    try {
      // A sleeping server holds this request until it is up. 503 means it has started but is not ready yet.
      const res = await fetch(`${API_BASE}/api/health`, { cache: 'no-store', signal: ctrl.signal });
      if (res.ok) {
        serverAnswered();
        return true;
      }
    } catch {
      /* no connection, or still starting */
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  set('down');
  return false;
}

/** Wakes the server and follows how that is going. */
export function useServer(): ServerState {
  useEffect(() => void wakeServer(), []);
  return useSyncExternalStore((w) => {
    watchers.add(w);
    return () => watchers.delete(w);
  }, () => state);
}
