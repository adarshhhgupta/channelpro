import React, { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { melt } from './melt';

/**
 * Every place on the site has its own address: the main page `/`, the login, the free trial, the live demo `/demo`,
 * and a distributor's own account `/app`. So every place can be shared, opened again and left with the Back button.
 */

const watchers = new Set<() => void>();
const here = () => window.location.pathname + window.location.search;
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

/* ---------- Where every visited page was scrolled to, so that Back finds the same line ---------- */

const SPOTS = 'channelpro-spots';
const spots = new Map<string, number>(remembered());
function remembered(): [string, number][] {
  try {
    return JSON.parse(window.sessionStorage.getItem(SPOTS) || '[]');
  } catch {
    return [];
  }
}
/** The name of this entry in the browser's history. */
function entry(): string {
  const { id } = (window.history.state ?? {}) as { id?: string };
  if (id) return id;
  const fresh = Math.random().toString(36).slice(2);
  window.history.replaceState({ ...window.history.state, id: fresh }, '');
  return fresh;
}
let at = entry();
/** Goes back to a line. While the page is still being fetched it is not long enough for that, so it goes on trying until the person does something. */
let searching = 0;
function find(y: number, tries = 240) {
  window.scrollTo(0, y);
  if (y - window.scrollY > 2 && tries) searching = window.requestAnimationFrame(() => find(y, tries - 1));
}
const stop = () => window.cancelAnimationFrame(searching);
const leave = () => {
  stop();
  spots.set(at, window.scrollY);
};

/* ---------- Going there ---------- */

const placeOf = () => window.location.pathname.split('/')[1];
let place = placeOf();
/** Shows what belongs to the address. From one place to another, the old picture melts into the new one. */
function show(change: () => void) {
  const was = place;
  place = placeOf();
  if (was === place) change();
  else melt(change);
}

/** Opens an address of this site without loading the page again. `replace` leaves no way back to the old one. */
export function go(to: string, replace = false): void {
  if (to === here()) {
    if (!replace) window.scrollTo(0, 0);
    return;
  }
  leave();
  window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
  at = entry();
  show(() => {
    watchers.forEach((w) => w());
    if (!replace) window.scrollTo(0, 0);
  });
}

// The browser would move the old page before the new one is there.
window.history.scrollRestoration = 'manual';
if (spots.get(at)) searching = window.requestAnimationFrame(() => find(spots.get(at)!)); // the page was loaded again
['wheel', 'touchstart', 'mousedown', 'keydown'].forEach((e) => window.addEventListener(e, stop, { passive: true }));
window.addEventListener('pagehide', () => {
  leave();
  try {
    window.sessionStorage.setItem(SPOTS, JSON.stringify([...spots].slice(-60)));
  } catch {
    /* Back starts at the top then */
  }
});
/** Back and Forward */
window.addEventListener('popstate', () => {
  leave();
  at = entry();
  const line = spots.get(at) ?? 0;
  show(() => {
    flushSync(() => watchers.forEach((w) => w()));
    find(line);
  });
});

export interface Address {
  /** The parts of the path: `/app/orders` is `['app', 'orders']`. */
  path: string[];
  query: URLSearchParams;
}
export function useAddress(): Address {
  const url = useSyncExternalStore(watch, here);
  const [path, query] = url.split('?');
  return { path: path.split('/').filter(Boolean), query: new URLSearchParams(query) };
}

/** What a click on a link does: opens it here, unless the person asked for a new tab. */
export const follow = (e: React.MouseEvent<HTMLAnchorElement>): void => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(e.currentTarget.getAttribute('href') || '/');
};
export const Link: React.FC<React.AnchorHTMLAttributes<HTMLAnchorElement>> = (props) => (
  <a
    {...props}
    onClick={(e) => {
      props.onClick?.(e);
      follow(e);
    }}
  />
);
