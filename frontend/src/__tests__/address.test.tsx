import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let y = 0;
/** How tall the page is. Further down than that nobody can scroll. */
let tall = 5000;
/** Loads the site at the address it is at now. */
async function load() {
  cleanup();
  vi.resetModules();
  const { go, Link, useAddress } = await import('../lib/address');
  const Page = () => {
    const { path, query } = useAddress();
    return (<>
      <h1>{path.join(' ') || 'main'}</h1>
      <p>{query.toString()}</p>
      <Link href="/demo/orders?of=1">Orders</Link>
    </>);
  };
  render(<Page />);
  return (to: string, replace?: boolean) => act(async () => go(to, replace));
}
const page = () => screen.getByRole('heading').textContent;
const back = () => act(async () => {
  const done = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
  window.history.back();
  await done;
});

beforeEach(() => {
  [y, tall] = [0, 5000];
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('scrollTo', vi.fn((_: number, to: number) => (y = Math.min(to, tall))));
  Object.defineProperty(window, 'scrollY', { get: () => y, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (document as { startViewTransition?: unknown }).startViewTransition;
});

describe('Going from page to page', () => {
  it('starts a new page at the top, and goes back to the same line of the old one', async () => {
    const go = await load();
    y = 1800;
    await go('/login');
    expect([page(), y]).toEqual(['login', 0]);
    await go('/login/forgot');
    y = 90;
    await back();
    expect([page(), y]).toEqual(['login', 0]);
    await back();
    expect([page(), y]).toEqual(['main', 1800]);
    // A link does the same, but leaves a wish for a new tab to the browser
    fireEvent.click(screen.getByRole('link'), { ctrlKey: true });
    expect(page()).toBe('main');
    await act(async () => void fireEvent.click(screen.getByRole('link')));
    expect([page(), screen.getByText('of=1') !== null, y]).toEqual(['demo orders', true, 0]);
  });

  it('finds the line again after the page was loaded anew, as soon as it is long enough', async () => {
    await load();
    y = 2400;
    window.dispatchEvent(new Event('pagehide'));
    [y, tall] = [0, 300];
    await load();
    await vi.waitFor(() => expect(y).toBe(300));
    tall = 5000; // the rest has arrived
    await vi.waitFor(() => expect(y).toBe(2400));
  });

  it('lets one place melt into another, but changes a page inside a place at once', async () => {
    const melted: (() => void)[] = [];
    Object.assign(document, { startViewTransition: vi.fn((change: () => void) => (melted.push(change), { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition() {} })) });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const go = await load();
    y = 700;
    await go('/demo');
    expect([page(), y]).toEqual(['main', 700]); // the browser still takes its picture of the old page
    act(() => melted.pop()!());
    expect([page(), y]).toEqual(['demo', 0]);
    await go('/demo/orders');
    expect([page(), melted.length]).toEqual(['demo orders', 0]);
    // Nobody who asked for less movement gets it
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await go('/login');
    expect([page(), melted.length]).toEqual(['login', 0]);
  });
});
