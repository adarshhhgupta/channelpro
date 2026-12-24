import React, { useLayoutEffect, useRef } from 'react';
import { follow } from '../lib/address';
import { reducedMotion } from './ScrollEffects';

/**
 * Things stand up from the page while they scroll into view, and lie down again on the way back.
 *
 * One loop serves them all. It gives each element a number, `--r`, from 0 (flat) to 1 (standing), and
 * marks it with `data-folded` until it stands. index.css turns that number into a fold, a flap or a
 * button. Without JavaScript, or with animations turned off, nothing is marked and everything stands.
 */

interface Riser {
  el: HTMLElement;
  /** Later ones in a row start a little later. */
  order: number;
  top: number;
  r: number;
  speed: number;
  /** Seconds left before it starts, for what is on the screen when the page opens. */
  wait: number;
  /** Still more than a screen away: not folded yet, because every folded thing costs the browser a layer. */
  far: boolean;
}

/** How far something has risen: it starts at the bottom edge of the screen and stands a little above the middle. */
export function riseAt(scroll: number, top: number, screen: number, lastScroll: number, order = 0): number {
  if (top <= screen * 0.97) return 1; // on the first screen: it does not have to wait for a scroll
  let start = top - screen * (0.97 - Math.min(order, 2) * 0.07);
  let end = start + screen * 0.4;
  if (end > lastScroll) {
    // Near the end of the page there is less left to scroll, but it still has to get there.
    end = lastScroll;
    start = Math.min(start, end - screen * 0.2);
  }
  return Math.min(1, Math.max(0, (scroll - start) / (end - start)));
}

/** A spring with a little bounce, moved on by `dt` seconds. */
export function spring(r: number, speed: number, goal: number, dt: number): [r: number, speed: number] {
  for (let left = Math.min(dt, 0.05); left > 0; left -= 0.008) {
    const step = Math.min(left, 0.008);
    speed += ((goal - r) * 200 - speed * 17) * step;
    r += speed * step;
  }
  return [r, speed];
}

const all = new Set<Riser>();
const fresh = new Set<Riser>();
let [frame, before, screen, lastScroll] = [0, 0, 0, 0];
let sizes: ResizeObserver | null = null;

/** The place in the page without any fold: transforms do not change offsetTop. */
const topOf = (el: HTMLElement) => {
  let y = 0;
  for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) y += e.offsetTop;
  return y;
};
const measure = () => {
  screen = window.innerHeight;
  lastScroll = document.documentElement.scrollHeight - screen;
  for (const one of all) one.top = topOf(one.el);
};
const show = ({ el, r, far }: Riser, done: boolean) => {
  if (far || (done && r === 1)) {
    el.style.removeProperty('--r');
    delete el.dataset.folded;
  } else {
    el.style.setProperty('--r', r.toFixed(4));
    el.dataset.folded = done ? '' : 'moving';
  }
};

const tick = (time: number) => {
  const dt = Math.max(0, time - before) / 1000;
  before = time;
  let busy = false;
  const scroll = window.scrollY; // once: asking again after a change makes the browser lay out the page again
  for (const one of all) {
    const goal = riseAt(scroll, one.top, screen, lastScroll, one.order);
    const far = one.top > scroll + screen * 2;
    if (one.r === goal && !one.speed) {
      if (far !== one.far) {
        one.far = far;
        show(one, true);
      }
      continue;
    }
    one.far = far;
    if (one.wait > 0) one.wait -= dt;
    else [one.r, one.speed] = spring(one.r, one.speed, goal, dt);
    const done = one.wait <= 0 && Math.abs(goal - one.r) < 0.002 && Math.abs(one.speed) < 0.02;
    if (done) [one.r, one.speed] = [goal, 0];
    else busy = true;
    show(one, done);
  }
  frame = busy ? requestAnimationFrame(tick) : 0;
};
const wake = () => {
  if (frame) return;
  before = performance.now();
  frame = requestAnimationFrame(tick);
};
const resized = () => {
  measure();
  wake();
};

/** Reads all positions once, then folds what is still to come. Runs before the page is painted. */
const begin = () => {
  measure();
  const here = window.scrollY;
  for (const one of fresh) {
    const visible = one.top < here + screen && one.top + one.el.offsetHeight > here;
    one.r = visible ? 0 : riseAt(here, one.top, screen, lastScroll, one.order);
    one.wait = visible ? one.order * 0.07 : 0;
    one.far = one.top > here + screen * 2;
  }
  for (const one of fresh) show(one, !one.wait && one.r === 1);
  fresh.clear();
  wake();
};

function watch(el: HTMLElement, order: number): (() => void) | undefined {
  if (reducedMotion() || typeof ResizeObserver === 'undefined') return undefined;
  if (!all.size) {
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('resize', resized);
    sizes = new ResizeObserver(resized);
    sizes.observe(document.body);
  }
  const one: Riser = { el, order, top: 0, r: 1, speed: 0, wait: 0, far: false };
  all.add(one);
  if (!fresh.size) queueMicrotask(begin);
  fresh.add(one);
  return () => {
    all.delete(one);
    fresh.delete(one);
    if (all.size) return;
    window.removeEventListener('scroll', wake);
    window.removeEventListener('resize', resized);
    sizes?.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
  };
}

function useRise<T extends HTMLElement>(order: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => (ref.current ? watch(ref.current, order) : undefined), [order]);
  return ref;
}

/** `className` says how it rises: `tip`, `stand`, `flap`, `lay`, `door-left`, `door-right`, `forward`, `slab`, or a group such as `leaflet` and `book`. */
export const Rise: React.FC<{ className?: string; order?: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ className = '', order = 0, style, children }) => (
  <div ref={useRise<HTMLDivElement>(order)} className={`rise ${className}`} style={style}>
    {children}
  </div>
);

/**
 * A button with height: it pops up from the page, and goes down when pressed. With `aria-pressed` it stays down,
 * like a key on an old cash register. With `href` it is a link to another place of this site.
 */
export const Key: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'ink' | 'gold' | 'paper' | 'slab'; small?: boolean; order?: number; href?: string }> = ({
  tone = 'paper',
  small = false,
  order = 0,
  className = '',
  href,
  ...button
}) => {
  const ref = useRise<HTMLButtonElement & HTMLAnchorElement>(order);
  const look = `key key-${tone} ${small ? 'is-small' : ''} ${className}`;
  return href ? (
    <a ref={ref} href={href} onClick={follow} className={look}>
      {button.children}
    </a>
  ) : (
    <button ref={ref} type="button" className={look} {...button} />
  );
};
