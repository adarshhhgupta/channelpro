import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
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
});

describe('coming back with a saved login', () => {
  it('waits for the server instead of asking to log in again', async () => {
    const s = sleepingServer();
    s.answers['/api/ws/state'] = () => s.reply(200, ownerView('Krishna Distributors'), 'W/"1"');
    localStorage.setItem('channelpro-ws-token', 'saved');
    const { WorkspaceApp } = await import('../workspace/WorkspaceApp');
    render(<WorkspaceApp />);
    expect(screen.getByText('Opening your workspace…')).toBeTruthy();
    expect(window.location.pathname).toBe('/app');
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
