import React, { useSyncExternalStore } from 'react';

/**
 * The site has three places, each with its own address: the main page `/`, the live demo `/demo`, and a
 * distributor's own account `/app`. So every place can be shared, opened again and left with the Back button.
 */

const watchers = new Set<() => void>();
const here = () => window.location.pathname + window.location.search;
const watch = (w: () => void) => {
  watchers.add(w);
  window.addEventListener('popstate', w);
  return () => {
    watchers.delete(w);
    window.removeEventListener('popstate', w);
  };
};

/** Opens an address of this site without loading the page again. `replace` leaves no way back to the old one. */
export function go(to: string, replace = false): void {
  if (to !== here()) {
    window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
    watchers.forEach((w) => w());
  }
  if (!replace) window.scrollTo(0, 0);
}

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
