import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Journey } from '../components/Journey';
import { drawRoad, type Palette } from '../components/road/draw';
import { cameraAt, frameAt, isTall, PLACES, sceneAt } from '../components/road/story';
import { effort } from '../components/road/effort';
import { SiteHeader } from '../components/SiteHeader';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const moments = Array.from({ length: 501 }, (_, i) => i / 100);

describe('the 3D road', () => {
  it('starts as a flat page and ends with all four places standing', () => {
    expect(PLACES.map((p) => p.name)).toEqual(['Manufacturer', 'Your godown', 'Retail shop', 'Bank']);
    expect(sceneAt(0).built).toEqual([0, 0, 0, 0]);
    expect(sceneAt(5).built).toEqual([1, 1, 1, 1]);
    // Each place stands before the story gets there, and its stamp lands while the camera rests on it.
    PLACES.forEach((p, i) => {
      expect(sceneAt(i + 0.9).built[i]).toBe(1);
      expect(Math.abs(p.at - (i + 1))).toBeLessThan(0.05);
    });
  });

  it('moves goods and money only forward, in small steps, and never the money before the delivery', () => {
    for (let i = 1; i < moments.length; i++) {
      const [was, now] = [sceneAt(moments[i - 1]), sceneAt(moments[i])];
      expect(now.truck).toBeGreaterThanOrEqual(was.truck);
      expect(now.van).toBeGreaterThanOrEqual(was.van);
      now.goods.forEach((g, k) => expect(Math.hypot(...g.map((v, a) => v - was.goods[k][a]))).toBeLessThan(1.6));
    }
    const first = moments.find((t) => sceneAt(t).coin)!;
    expect(first).toBeGreaterThan(PLACES[2].at);
    expect(sceneAt(5).coin).toBeNull(); // it ends in the bank
  });

  it('flies without jumps, on wide and on tall screens', () => {
    for (const tall of [false, true]) {
      for (let i = 1; i < moments.length; i++) {
        const [a, b] = [cameraAt(moments[i - 1], tall), cameraAt(moments[i], tall)];
        expect(Math.abs(a.x - b.x)).toBeLessThan(0.7);
        expect(Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch)).toBeLessThan(0.08);
        expect(Math.abs(a.dist - b.dist)).toBeLessThan(1.6);
      }
    }
  });

  it('stands above the words on upright phones and tablets, and beside them on everything held sideways', () => {
    for (const [w, h] of [[320, 640], [390, 844], [820, 1180]]) expect(isTall(w, h), `${w}x${h}`).toBe(true);
    for (const [w, h] of [[568, 320], [667, 375], [740, 360], [1024, 768], [1366, 768]]) expect(isTall(w, h), `${w}x${h}`).toBe(false);
  });

  it('draws every moment on any screen without a broken number', () => {
    let calls = 0;
    const record = (...args: unknown[]) => {
      calls++;
      for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error('not a number');
    };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (kept, name: string) =>
        name in kept ? kept[name] : name === 'measureText' ? (s: string) => ({ width: s.length * 55 }) : name === 'createLinearGradient' ? (...a: number[]) => (record(...a), { addColorStop: () => {} }) : record,
      set: (kept, name: string, value) => {
        record(value);
        if (typeof value === 'string' && /NaN|undefined/.test(value)) throw new Error(`${name}: ${value}`);
        kept[name] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    const grey: [number, number, number] = [120, 120, 120];
    const palette = Object.fromEntries(['wall', 'roof', 'ink', 'gold', 'green', 'slate', 'glass', 'paper', 'air', 'red', 'shade'].map((k) => [k, grey])) as Palette;
    for (const [width, height] of [[1366, 768], [390, 844], [844, 390]]) {
      for (let t = 0; t <= 5; t += 0.05) drawRoad(ctx, { width, height, ratio: 2, ...frameAt(t, width, height) }, cameraAt(t, width < height), t, palette);
    }
    expect(calls).toBeGreaterThan(100_000);
  });
});

describe('the words beside it', () => {
  it('tell the whole story without the picture, and open the demo', () => {
    render(<Journey />); // this test browser has no canvas and no animations
    const words = document.body.textContent!;
    const order = ['purchase order', 'Your godown counts it in', 'credit limit', 'reaches your bank', 'One road, one record'].map((s) => words.indexOf(s));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(document.querySelector('.journey')!.classList.contains('is-still')).toBe(true);
    expect(screen.getByRole('link', { name: /live demo/i }).getAttribute('href')).toBe('/demo');
  });
});

describe('drawing on a slow device', () => {
  it('saves only as much as it has to, and only while something moves', () => {
    const frames = (device: ReturnType<typeof effort>, ms: number, ratio = 2) => Array.from({ length: 60 }, () => device.took(ms / 1000, ratio)).some(Boolean);
    const quick = effort(2);
    expect([frames(quick, 17), quick.thickest(2, true), quick.sharpness()]).toEqual([false, undefined, 2]);
    const slow = effort(2);
    expect([frames(slow, 27), slow.thickest(2, true), slow.sharpness()]).toEqual([false, 0.5, 2]); // thin lines are enough
    expect(slow.thickest(2, false)).toBeUndefined();
    const slower = effort(2);
    expect([frames(slower, 45), slower.sharpness()]).toEqual([true, 1.5]);
  });
});

describe('the header of the main page', () => {
  it('shows how far one has read, and has a way to everything on a phone', () => {
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => (f(), 0));
    vi.stubGlobal('scrollTo', vi.fn());
    render(<SiteHeader />);
    const before = document.body.innerHTML;
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: window.innerHeight + 1000, configurable: true });
    vi.stubGlobal('scrollY', 250);
    fireEvent.scroll(window);
    expect((document.querySelector('.site-road') as HTMLElement).style.getPropertyValue('--gone')).toBe('0.25');
    expect(document.querySelector('.site-head')!.className).toContain('is-floating');
    expect(document.body.innerHTML.length - before.length).toBeLessThan(60); // that, and nothing else

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const sheet = document.querySelector('.site-sheet') as HTMLElement;
    expect([...sheet.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/demo', '/login', '/free-trial']));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('.site-sheet')).toBeNull();
  });
});
