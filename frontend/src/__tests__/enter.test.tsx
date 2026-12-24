import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCompany } from './company';

type Asked = { path: string; body: any; login?: string };
let asked: Asked[] = [];
let answers: Record<string, (body: any) => Response> = {};
let up: () => void = () => {};
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
const view = (companyName = 'Test Traders') => openCompany(new Date().toISOString(), { companyName }).see();
const signedIn = (companyName?: string) => () => reply(200, { token: 'tok', view: view(companyName) }, { ETag: 'W/"1"' });
const last = (path: string) => asked.filter((a) => a.path === path).pop();
const here = () => window.location.pathname + window.location.search;
const token = () => localStorage.getItem('channelpro-ws-token');

/** Opens an address the way a browser does. With `asleep`, the server answers nothing before `up()`. */
async function open(address: string, asleep = false) {
  cleanup();
  vi.resetModules();
  window.history.replaceState(null, '', address);
  const started = asleep ? new Promise<void>((r) => (up = r)) : Promise.resolve();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url, 'http://x').pathname;
    const body = init.body ? JSON.parse(String(init.body)) : null;
    asked.push({ path, body, login: (init.headers as Record<string, string>)?.Authorization });
    await started;
    return answers[path]?.(body) ?? reply(200, {});
  }));
  await Promise.all([import('../enter/LoginPage'), import('../enter/TrialPage'), import('../workspace/WorkspaceApp')]);
  const { App } = await import('../App');
  render(<App />);
}
const type = async (label: string | RegExp, text: string) => userEvent.type(await screen.findByLabelText(label), text);
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
const inTheApp = async (company: string) => {
  expect((await screen.findAllByText(company, {}, { timeout: 3000 })).length).toBeGreaterThan(0);
  await waitFor(() => expect(window.location.pathname.startsWith('/app')).toBe(true));
};

beforeEach(() => {
  asked = [];
  answers = { '/api/ws/state': () => reply(304, null) }; // no news
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Logging in', () => {
  it('lets people type at once, explains the wait, and logs in by itself when the server is up', async () => {
    answers['/api/ws/login'] = signedIn();
    await open('/login', true);
    expect(screen.queryByText('Starting the server…')).toBeNull(); // no flash of it when the server is quick
    await type('Email', ' O@x.in ');
    await type('Password', 'secret-1');
    await press('Log in');
    expect(await screen.findByText('Starting the server…', {}, { timeout: 3000 })).toBeTruthy();
    expect(last('/api/ws/login')).toBeUndefined();
    await act(async () => up());
    await inTheApp('Test Traders');
    expect(last('/api/ws/login')!.body).toEqual({ email: 'o@x.in', password: 'secret-1', remember: true });
    expect([here(), token()]).toEqual(['/app', 'tok']);
    expect(asked.filter((a) => a.path === '/api/ws/state')).toHaveLength(1); // only for news: the page opened with what the login brought
  });

  it('knows people again: the next time only the password is asked, and it is never kept', async () => {
    answers['/api/ws/login'] = signedIn('Krishna Distributors');
    await open('/login');
    await type('Email', 'o@x.in');
    await type('Password', 'secret-1');
    await press('Log in');
    await inTheApp('Krishna Distributors');
    expect(JSON.stringify({ ...localStorage })).not.toContain('secret-1');

    localStorage.removeItem('channelpro-ws-token');
    answers['/api/ws/login'] = (body) => (body.password === 'secret-1' ? signedIn('Krishna Distributors')() : reply(401, { error: 'Wrong email or password' }));
    await open('/login');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy();
    expect(screen.getByText('Owner, Krishna Distributors')).toBeTruthy();
    expect(screen.queryByLabelText('Email')).toBeNull();
    await type('Password', 'wrong-1');
    await press('Log in');
    expect(await screen.findByText('Wrong email or password')).toBeTruthy();
    expect([here(), token()]).toEqual(['/login', null]);
    await userEvent.clear(screen.getByLabelText('Password'));
    await type('Password', 'secret-1');
    await press('Log in');
    await inTheApp('Krishna Distributors');
    expect(last('/api/ws/login')!.body.email).toBe('o@x.in');
  });

  it('forgets somebody on this device when asked, and ends with the tab when nobody wants to stay logged in', async () => {
    localStorage.setItem('channelpro-logins', JSON.stringify([{ kind: 'owner', email: 'o@x.in', name: 'Owner', company: 'Test Traders', does: 'Owner' }]));
    answers['/api/ws/login'] = signedIn();
    await open('/login');
    await press('Forget Owner on this device');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy();
    expect(localStorage.getItem('channelpro-logins')).toBe('[]');
    await type('Email', 'o@x.in');
    await type('Password', 'secret-1');
    await userEvent.click(screen.getByLabelText('Keep me logged in'));
    await press('Log in');
    await inTheApp('Test Traders');
    expect(last('/api/ws/login')!.body.remember).toBe(false);
    expect([token(), sessionStorage.getItem('channelpro-ws-token'), localStorage.getItem('channelpro-logins')]).toEqual([null, 'tok', '[]']);
  });

  it('asks staff only for the PIN when they open the link of their distributor, and tries it with the sixth digit', async () => {
    answers['/api/ws/pin-login'] = signedIn();
    await open('/login?code=test-1&phone=%2B91%2098765%2000001');
    expect((await screen.findByLabelText('Workspace code') as HTMLInputElement).value).toBe('TEST-1');
    expect((screen.getByLabelText('Your mobile number') as HTMLInputElement).value).toBe('9876500001');
    await type('6-digit PIN', '123456');
    await inTheApp('Test Traders');
    expect(last('/api/ws/pin-login')!.body).toEqual({ code: 'TEST-1', phone: '9876500001', pin: '123456', remember: true });
  });

  it('goes on to the page somebody wanted, but never to another site', async () => {
    answers['/api/ws/login'] = signedIn();
    for (const [next, to] of [['/app/orders', '/app/orders'], ['https://evil.example', '/app'], ['//evil.example/app', '/app'], ['/application', '/app']]) {
      localStorage.clear();
      await open(`/login?next=${encodeURIComponent(next)}`);
      await type('Email', 'o@x.in');
      await type('Password', 'secret-1');
      await press('Log in');
      await waitFor(() => expect(here()).toBe(to), { timeout: 3000 });
    }
  }, 20_000);

  it('sends whoever is not logged in to the login, says so when a login has ended, and remembers where they wanted to go', async () => {
    await open('/app/money');
    await waitFor(() => expect(here()).toBe('/login?next=%2Fapp%2Fmoney'));
    localStorage.setItem('channelpro-ws-token', 'old');
    answers['/api/ws/state'] = () => reply(401, { error: 'Please log in again' });
    await open('/app/orders');
    expect(await screen.findByText('Your last login has ended. Please log in again.')).toBeTruthy();
    expect([here(), token()]).toEqual(['/login?next=%2Fapp%2Forders&ended=1', null]);
  });

  it('gives a new password for the recovery code, and a new code with it', async () => {
    answers['/api/ws/reset'] = signedIn();
    await open('/login/forgot?email=o%40x.in');
    await type('Recovery code', 'kx7m2qhp9trd');
    await type('New password', 'short');
    await press('Save the new password');
    expect(await screen.findByText('Use 8 characters or more, with a letter and a number')).toBeTruthy();
    expect(last('/api/ws/reset')).toBeUndefined();
    await type('New password', '-but-longer-1');
    await press('Save the new password');
    expect(await screen.findByRole('heading', { name: 'Your new password works' })).toBeTruthy();
    const sent = last('/api/ws/reset')!.body;
    expect(sent).toMatchObject({ email: 'o@x.in', recoveryCode: 'KX7M2QHP9TRD', password: 'short-but-longer-1' });
    expect(document.body.textContent).toContain(sent.newRecoveryCode);
    await press('I have saved it. Open my workspace');
    await inTheApp('Test Traders');
  });

  it('keeps a newer login that the server sends along with an answer', async () => {
    localStorage.setItem('channelpro-ws-token', 'old');
    answers['/api/ws/state'] = () => reply(200, view(), { ETag: 'W/"1"', 'X-Session': 'newer' });
    await open('/app');
    await inTheApp('Test Traders');
    expect(token()).toBe('newer');
  });
});

describe('Starting a free trial', () => {
  it('takes three short steps, keeps what was typed, makes the account and shows its recovery code', async () => {
    answers['/api/ws/signup'] = signedIn('Krishna Distributors');
    await open('/app/signup?plan=starter'); // the address it had before
    await waitFor(() => expect(here()).toBe('/free-trial?plan=starter'));
    await press('Next');
    expect(await screen.findByText('Enter the name of your business')).toBeTruthy();
    await type('Name of your business', 'Krishna Distributors');
    await type('City', 'Mysuru');
    await press('Next');
    expect(here()).toBe('/free-trial?plan=starter&step=2');
    await type('Your name', 'Krishna');
    await type('Your mobile number', '+91 98765 00000');
    await press('Next');
    await type('Email', 'K@x.in');
    await type('Choose a password', 'secret-12');
    expect(screen.getByText(/After the trial: Starter/)).toBeTruthy();

    // Loaded again: everything is there but the password, which was never written down
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('secret-12');
    await open(here());
    expect((await screen.findByLabelText('Email') as HTMLInputElement).value).toBe('K@x.in');
    await type('Choose a password', 'secret-12');
    await press('Create my account');

    expect(await screen.findByRole('heading', { name: 'Krishna Distributors is open' })).toBeTruthy();
    const sent = last('/api/ws/signup')!.body;
    expect(sent).toMatchObject({ companyName: 'Krishna Distributors', ownerName: 'Krishna', email: 'k@x.in', plan: 'starter' });
    expect(document.body.textContent).toContain(sent.recoveryCode);
    await press('I have saved it. Open my workspace');
    await inTheApp('Krishna Distributors');
    expect([here(), token(), sessionStorage.getItem('channelpro-trial')]).toEqual(['/app', 'tok', null]);
    expect(await screen.findByRole('region', { name: 'Build your yard' })).toBeTruthy(); // an empty yard, not somebody else's sample
  });

  it('does not let anybody skip a step, and leads to the login when the email has an account already', async () => {
    await open('/free-trial?step=3');
    expect(await screen.findByLabelText('Name of your business')).toBeTruthy();
    sessionStorage.setItem('channelpro-trial', JSON.stringify({ companyName: 'Krishna', city: 'Mysuru', ownerName: 'Krishna', phone: '9876500000', email: 'k@gmial.com' }));
    answers['/api/ws/signup'] = () => reply(409, { error: 'This email already has a workspace.' });
    await open('/free-trial?step=3');
    await press('Did you mean k@gmail.com?');
    await type('Choose a password', 'secret-12');
    await press('Create my account');
    expect(await screen.findByText(/This email already has a workspace/)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Log in' }).map((a) => a.getAttribute('href'))).toContain('/login?email=k%40gmail.com');
    expect(token()).toBeNull();
  });
});
