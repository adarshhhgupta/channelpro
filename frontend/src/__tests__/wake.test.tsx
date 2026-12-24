import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCompany } from './company';

/** A free server that is asleep: it holds every request until it has started. */
function sleepingServer() {
  let up: () => void = () => {};
  const started = new Promise<void>((r) => (up = r));
  const seen: { path: string; init: RequestInit }[] = [];
  const answers: Record<string, () => Response> = {};
  const reply = (status: number, body: unknown, etag?: string) => new Response(body === null ? null : JSON.stringify(body), { status, headers: etag ? { ETag: etag } : {} });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url, 'http://x').pathname;
    seen.push({ path, init });
    await started;
    return answers[path]?.() ?? reply(200, {});
  }));
  return { seen, answers, reply, wake: () => act(async () => up()), asked: (path: string) => seen.filter((s) => s.path === path) };
}

const ownerView = (companyName = 'Test Traders') => openCompany(undefined, { companyName }).see();

beforeEach(() => {
  vi.resetModules(); // each test starts with a server nobody has heard from
  localStorage.clear();
  window.history.replaceState(null, '', '/app');
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('waking the server', () => {
  it('asks once for everybody who is waiting, and not again while it is awake', async () => {
    const s = sleepingServer();
    const { wakeServer } = await import('../lib/wake');
    const all = Promise.all([wakeServer(), wakeServer(), wakeServer()]);
    await s.wake();
    expect(await all).toEqual([true, true, true]);
    await wakeServer();
    expect(s.seen).toHaveLength(1);
  });

  it('keeps trying through failures and "not ready yet", asks again after a long quiet time, and finally says so', async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(new Response('{}', { status: 503 })).mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', f);
    const { wakeServer } = await import('../lib/wake');
    const first = wakeServer();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await first).toBe(true);
    expect(f).toHaveBeenCalledTimes(3);
    vi.setSystemTime(Date.now() + 15 * 60_000);
    expect(await wakeServer()).toBe(true);
    expect(f).toHaveBeenCalledTimes(4);

    vi.setSystemTime(Date.now() + 15 * 60_000);
    f.mockImplementation(async () => { throw new TypeError('offline'); });
    const last = wakeServer();
    await vi.advanceTimersByTimeAsync(160_000);
    expect(await last).toBe(false);
  });
});

describe('first visit while the server sleeps', () => {
  it('the homepage wakes it, before anybody clicks', async () => {
    const s = sleepingServer();
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    window.history.replaceState(null, '', '/');
    const { App } = await import('../App');
    render(<App />);
    expect(s.asked('/api/health')).toHaveLength(1);
  });

  it('lets people type at once, explains the wait, and logs in by itself when the server is up', async () => {
    const s = sleepingServer();
    const view = ownerView();
    s.answers['/api/ws/login'] = () => s.reply(200, { token: 'tok', view }, 'W/"5-o"');
    const { AuthScreens } = await import('../workspace/AuthScreens');
    const signedIn = vi.fn();
    render(<AuthScreens mode="login" onSignedIn={signedIn} />);

    expect(screen.queryByText('Starting the server…')).toBeNull(); // no flash of it when the server is quick
    await userEvent.type(screen.getByLabelText('Email'), 'o@x.in');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-1');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Starting the server…', {}, { timeout: 3000 })).toBeTruthy();
    expect(s.asked('/api/ws/login')).toHaveLength(0);

    await s.wake();
    await waitFor(() => expect(signedIn).toHaveBeenCalledWith({ token: 'tok', view: JSON.parse(JSON.stringify(view)), tag: 'W/"5-o"' }));
    expect(screen.queryByText('Starting the server…')).toBeNull();
    expect(JSON.parse(String(s.asked('/api/ws/login')[0].init.body))).toEqual({ email: 'o@x.in', password: 'secret-1' });
  });

  it('has the form for a new business at its own address, with the plan that was chosen', async () => {
    const s = sleepingServer();
    s.answers['/api/ws/signup'] = () => s.reply(200, { token: 'new', view: ownerView('Krishna Distributors') }, 'W/"1"');
    window.history.replaceState(null, '', '/app/signup?plan=starter');
    const { WorkspaceApp } = await import('../workspace/WorkspaceApp');
    render(<WorkspaceApp />);
    expect(screen.getByRole('button', { name: /^Starter/ }).className).toContain('border-[var(--ink)]');
    for (const [label, text] of [['Business name', 'Krishna Distributors'], ['Your name', 'Krishna'], ['Mobile number', '9876500000'], ['City', 'Mysuru'], [/^Email/, 'k@x.in'], [/^Password/, 'secret-12']] as const) {
      await userEvent.type(screen.getByLabelText(label), text);
    }
    await userEvent.click(screen.getByRole('button', { name: 'Create my workspace' }));
    await s.wake();
    expect((await screen.findAllByText('Krishna Distributors')).length).toBeGreaterThan(0);
    expect(JSON.parse(String(s.asked('/api/ws/signup')[0].init.body))).toMatchObject({ companyName: 'Krishna Distributors', plan: 'starter' });
    expect([window.location.pathname, localStorage.getItem('channelpro-ws-token')]).toEqual(['/app', 'new']);
    expect(screen.getByRole('region', { name: 'Build your yard' })).toBeTruthy(); // an empty yard, not somebody else's sample
  });
});

describe('coming back with a saved login', () => {
  it('waits for the server instead of asking to log in again', async () => {
    const s = sleepingServer();
    s.answers['/api/ws/state'] = () => s.reply(200, ownerView('Krishna Distributors'), 'W/"1"');
    localStorage.setItem('channelpro-ws-token', 'saved');
    const { WorkspaceApp } = await import('../workspace/WorkspaceApp');
    render(<WorkspaceApp />);
    expect(screen.getByText('Opening your workspace…')).toBeTruthy();
    expect(screen.queryByText('Log in to ChannelPro')).toBeNull();
    await s.wake();
    expect((await screen.findAllByText('Krishna Distributors')).length).toBeGreaterThan(0);
  });

  it('keeps the login when the workspace cannot be opened, and offers to try again', async () => {
    const s = sleepingServer();
    s.answers['/api/ws/state'] = () => s.reply(503, { error: 'busy' });
    localStorage.setItem('channelpro-ws-token', 'saved');
    const { WorkspaceApp } = await import('../workspace/WorkspaceApp');
    render(<WorkspaceApp />);
    await s.wake();
    await screen.findByText('Could not open your workspace');
    expect(localStorage.getItem('channelpro-ws-token')).toBe('saved');
    s.answers['/api/ws/state'] = () => s.reply(200, ownerView('Krishna Distributors'), 'W/"1"');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await screen.findAllByText('Krishna Distributors')).length).toBeGreaterThan(0);
  });
});

describe('checking for news', () => {
  it('says which version is on screen, and keeps it when nothing changed', async () => {
    const s = sleepingServer();
    s.answers['/api/ws/state'] = () => s.reply(200, ownerView('First'), 'W/"1"');
    localStorage.setItem('channelpro-ws-token', 'saved');
    const { WorkspaceApp } = await import('../workspace/WorkspaceApp');
    render(<WorkspaceApp />);
    await s.wake();
    await screen.findAllByText('First');

    s.answers['/api/ws/state'] = () => s.reply(304, null);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect((s.asked('/api/ws/state')[1].init.headers as Record<string, string>)['If-None-Match']).toBe('W/"1"');
    expect(screen.getAllByText('First').length).toBeGreaterThan(0);

    s.answers['/api/ws/state'] = () => s.reply(200, ownerView('Second'), 'W/"2"');
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect((await screen.findAllByText('Second')).length).toBeGreaterThan(0);
  });
});
