import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../components/LandingPage';
import { Key, Rise, riseAt, spring } from '../components/Rise';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document.documentElement, 'scrollHeight');
});

describe('how far something has risen', () => {
  const [screenHeight, lastScroll] = [800, 6000];
  it('is flat below the screen, stands before it reaches the middle, and goes back the same way', () => {
    const top = 3000;
    const whenTopIsAt = (share: number, order = 0) => riseAt(top - screenHeight * share, top, screenHeight, lastScroll, order);
    expect(whenTopIsAt(1)).toBe(0);
    expect(whenTopIsAt(0.55)).toBe(1);
    const down = [0.95, 0.9, 0.8, 0.7, 0.6].map((s) => whenTopIsAt(s));
    expect([...down].sort((a, b) => a - b)).toEqual(down);
    expect(whenTopIsAt(0.8, 1)).toBeLessThan(whenTopIsAt(0.8, 0)); // the next one in a row follows
    expect(whenTopIsAt(0.4, 9)).toBe(1); // but nobody waits for long
  });

  it('is never less than everything on the first screen before scrolling, and on the last screen at the end', () => {
    for (const order of [0, 1, 3, 7]) {
      for (let top = 0; top <= screenHeight * 0.97; top += 50) expect(riseAt(0, top, screenHeight, lastScroll, order)).toBe(1);
      for (let top = lastScroll; top <= lastScroll + screenHeight; top += 50) expect(riseAt(lastScroll, top, screenHeight, lastScroll, order)).toBe(1);
    }
  });
});

describe('the spring', () => {
  it('bounces a little and lands, at any frame rate', () => {
    for (const fps of [20, 30, 60, 144]) {
      let [r, speed, highest] = [0, 0, 0];
      for (let i = 0; i < fps * 2; i++) {
        [r, speed] = spring(r, speed, 1, 1 / fps);
        highest = Math.max(highest, r);
      }
      expect(r).toBeCloseTo(1, 3);
      expect(highest).toBeGreaterThan(1.02);
      expect(highest).toBeLessThan(1.15);
    }
  });
});

describe('on the page', () => {
  /** A browser with animations: things sit at `place`, and frames pass when asked. */
  const browser = (place: number) => {
    const frames: FrameRequestCallback[] = [];
    let time = performance.now();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.testid === 'thing' || this.querySelector('[data-testid]') ? place : 0; });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true });
    vi.stubGlobal('scrollY', 0);
    return (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        time += 1000 / 60;
        frames.splice(0).forEach((f) => f(time + 1000));
      }
    };
  };

  it('folds what is about to appear, and leaves no trace once it stands', async () => {
    const pass = browser(1000);
    render(<Rise className="stand"><span data-testid="inside">Card</span></Rise>);
    await act(async () => {}); // positions are read once, before the first paint
    const card = document.querySelector<HTMLElement>('.stand')!;
    expect(card.dataset.folded).toBeDefined();
    expect(card.style.getPropertyValue('--r')).toBe('0.0000');
    vi.stubGlobal('scrollY', 900);
    fireEvent.scroll(window);
    pass(2);
    expect(card.dataset.folded).toBeUndefined();
    expect(card.getAttribute('style') || '').not.toContain('--r');
    vi.stubGlobal('scrollY', 0);
    fireEvent.scroll(window);
    pass(2);
    expect(card.dataset.folded).toBeDefined(); // and back
  });

  it('never folds anything when animations are turned off', async () => {
    const pass = browser(1000);
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    render(<Rise className="stand"><Key data-testid="thing">Press</Key></Rise>);
    await act(async () => {});
    pass(1);
    expect(document.querySelector('[data-folded]')).toBeNull();
  });
});

describe('homepage', () => {
  it('opens one answer at a time, and every main button leads to its place', () => {
    render(<LandingPage />);
    const answer = (q: RegExp) => screen.getByRole('button', { name: q }).nextElementSibling!.classList.contains('is-open');
    expect(answer(/see my prices/)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /How do staff log in/ }));
    expect(answer(/How do staff log in/)).toBe(true);
    expect(answer(/see my prices/)).toBe(false);

    const to = (name: string | RegExp) => [...new Set(screen.getAllByRole('link', { name }).map((l) => l.getAttribute('href')))];
    expect(to(/free trial$|then talk to us/)).toEqual(['/free-trial', '/free-trial?plan=starter', '/free-trial?plan=growth', '/free-trial?plan=enterprise']);
    expect(to(/live demo/i)).toEqual(['/demo']); // there is only one demo, whichever button is pressed
    for (const [name, as] of [['Owner', ''], ['Delivery agent', '?as=delivery'], ['Shop', '?as=retailer'], ['Manufacturer', '?as=manufacturer']]) expect(to(name), name).toEqual([`/demo${as}`]);
    expect(to('Log in')).toEqual(['/login']);
  });
});
