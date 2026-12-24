import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { forgetLettering } from '../road/draw';
import { readPalette } from '../road/palette';
import { reducedMotion } from '../ScrollEffects';
import { byStatus, drivers, pieces, racks, type Station, type Step, type YardData } from './board';
import { cameraFor, fly, focalOf, pointAt } from './camera';
import { drawYard, type Look, type Place } from './draw';
import { openYard } from './motion';

/** What is written beside something in the picture. `always` shows it without the pointer on it. */
export interface Tag {
  name: string;
  text?: string;
  /** What follows the text, where there is room. */
  more?: string;
  tone?: 'bad';
  always?: boolean;
  /** The picture already shows the name. */
  short?: boolean;
}
interface Props {
  data: YardData;
  /** Whose yard it is. */
  owner: string;
  station: Station;
  /** `rack:ID`, `order:ID`, `truck:ID`, `van:ID`, `desk`, `stamp`, `shop`, or `plot:` and a step. */
  chosen: string | null;
  picked: string[];
  ghost: Look['ghost'];
  /** What is not built yet, the next step first. */
  missing: Step[];
  tagOf: (key: string) => Tag | null;
  onPick: (key: string) => void;
  /** A crate was dropped on a van. */
  onLoad: (orderId: string, staffId: string) => void;
  children?: React.ReactNode;
}

const ZERO = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, dist: 0 };
/** What was shown last. Coming back to the yard, everything that happened meanwhile happens before your eyes. */
let seen: { owner: string; data: YardData } | null = null;

/**
 * The godown yard in 3D. The canvas only draws; everything in it that can be pressed or dragged is a real
 * button lying over the picture, so the keyboard and screen readers reach it too.
 */
export const YardView: React.FC<Props> = (props) => {
  const { data, station, missing, tagOf, onPick, children } = props;
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const latest = useRef(props);
  const changed = useRef<(() => void) | null>(null);
  const over = useRef<(key: string | null) => void>(() => undefined);
  const [dragging, setDragging] = useState(false);

  const keys = useMemo(() => {
    const list = pieces(data);
    const of = (kind: string) => list.filter((p) => p.kind === kind && !p.rides).map((p) => p.key);
    return [...missing.map((step) => `plot:${step}`), ...racks(data).map((r) => `rack:${r.product.id}`), 'desk', 'stamp', 'shop', ...of('truck'), ...of('van'), ...of('crate')];
  }, [data, missing]);

  useLayoutEffect(() => {
    latest.current = props;
    changed.current?.();
  });

  useEffect(() => {
    const el = stage.current;
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!el || !surface || !ctx) return;
    const still = reducedMotion();
    const before = seen?.owner === latest.current.owner ? seen.data : null;
    let known = latest.current.data;
    const yard = openYard(before ?? known, still, Boolean(before));
    if (before && before !== known) yard.update(known);
    seen = { owner: latest.current.owner, data: known };
    let shelves = racks(known);
    let palette = readPalette();
    let [width, height, ratio] = [0, 0, 1];
    let [frame, last] = [0, 0];
    /** Sharpness on dense screens, lowered if this device cannot keep up. `pace` is the average time per frame. */
    let [sharpness, pace] = [2, 0.016];
    let [view, camera, goal, speed] = ['', { ...ZERO, dist: 60 }, { ...ZERO, dist: 60 }, { ...ZERO }];
    /** How far the picture was pulled along the road. */
    let pan = 0;
    const lean = { x: 0, y: 0, toX: 0, toY: 0 };
    let hot: string | null = null;
    let places = new Map<string, Place>();
    let grab: { key: string | null; id: number; x: number; y: number; pan: number; moved: boolean } | null = null;
    let onScreen = true;
    let frames = 0;

    const aim = () => {
      const { station: s, chosen } = latest.current;
      const next = `${s} ${chosen} ${width} ${height} ${shelves.length}`;
      if (next === view) return;
      const first = !view;
      if (view.split(' ')[0] !== s || view.split(' ')[1] !== String(chosen)) pan = 0;
      view = next;
      goal = cameraFor(s, chosen, shelves, width, height);
      if (first || still) camera = { ...goal };
    };
    /** `spots` moves the buttons too. During a flight that is not worth a layout on every frame. */
    const paint = (spots = true) => {
      const { chosen, picked, ghost, missing: plots, data: now } = latest.current;
      const open = grab?.moved && grab.key ? drivers(now).map((p) => `van:${p.id}`) : [];
      const c = { ...camera, yaw: camera.yaw + lean.x * 0.07, pitch: camera.pitch + lean.y * 0.035 };
      places = drawYard(ctx, { width, height, ratio, cx: width / 2, cy: height / 2, focal: focalOf(width, height) }, c, palette, yard, { racks: shelves, hot, chosen, picked, ghost, open, missing: plots });
      if (!spots) return;
      for (const [key, button] of buttons.current) {
        const p = places.get(key);
        button.style.display = p ? '' : 'none';
        if (!p) continue;
        // Never smaller than a fingertip
        const [w, h] = [Math.max(p.width, 36), Math.max(p.height, 36)];
        button.style.transform = `translate(${(p.x - (w - p.width) / 2).toFixed(1)}px, ${(p.y - (h - p.height) / 2).toFixed(1)}px)`;
        [button.style.width, button.style.height] = [`${w.toFixed(1)}px`, `${h.toFixed(1)}px`];
      }
    };
    const tick = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, time - last) / 1000);
      last = time;
      const moving = yard.step(dt);
      const target = { ...goal, x: goal.x + pan };
      const flying = fly(camera, speed, target, dt);
      const far = flying && Math.hypot(target.x - camera.x, target.y - camera.y, target.z - camera.z, (target.dist - camera.dist) / 2, (target.yaw - camera.yaw) * 15) > 0.45;
      const k = 1 - Math.exp(-dt * 6);
      lean.x += (lean.toX - lean.x) * k;
      lean.y += (lean.toY - lean.y) * k;
      const leaning = Math.abs(lean.toX - lean.x) + Math.abs(lean.toY - lean.y) > 0.004;
      if (far !== el.hasAttribute('data-flying')) el.toggleAttribute('data-flying', far);
      paint(!far || ++frames % 8 === 0);
      pace += (dt - pace) * 0.1;
      if (pace > 0.03 && ratio > 1) {
        [sharpness, pace] = [Math.max(1, ratio - 0.5), 0.016];
        resize();
      }
      frame = onScreen && (moving || flying || leaning || grab?.moved) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (frame || !onScreen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, sharpness);
      [width, height] = [surface.clientWidth, surface.clientHeight];
      if (!width || !height) return;
      [surface.width, surface.height] = [Math.round(width * ratio), Math.round(height * ratio)];
      aim();
      paint();
      wake();
    };
    changed.current = () => {
      const { data: now } = latest.current;
      if (now !== known) {
        known = now;
        seen = { owner: latest.current.owner, data: now };
        shelves = racks(now);
        yard.update(now);
        // Out of sight nothing is drawn, so nothing has to be watched later either.
        if (!onScreen) for (let i = 0; i < 200 && yard.step(0.05); i++);
      }
      if (width) aim();
      wake();
    };
    over.current = (key) => {
      if (grab?.moved || hot === key) return;
      hot = key;
      wake();
    };

    /* Dragging: a crate onto a van, or the picture along the road */
    const at = (e: PointerEvent): [number, number] => {
      const r = surface.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const down = (e: PointerEvent) => {
      if (e.button || grab) return;
      const key = (e.target as HTMLElement).closest('button')?.dataset.key;
      if (key && !(key.startsWith('order:') && latest.current.station === 'bay' && byStatus(known.orders, 'approved').some((o) => `order:${o.id}` === key))) return;
      const [x, y] = at(e);
      grab = { key: key ?? null, id: e.pointerId, x, y, pan, moved: false };
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && !grab && !still) {
        const [x, y] = at(e);
        [lean.toX, lean.toY] = [x / width - 0.5, y / height - 0.5];
        wake();
      }
      if (!grab || e.pointerId !== grab.id) return;
      const [x, y] = at(e);
      if (!grab.moved) {
        if (Math.hypot(x - grab.x, y - grab.y) < 6) return;
        grab.moved = true;
        el.setPointerCapture(grab.id);
        setDragging(true);
        [lean.toX, lean.toY] = [0, 0];
      }
      if (grab.key) {
        const [px, py, pz] = pointAt(x, y, 1.5, camera, width, height);
        yard.hold(grab.key, [px - 0.5, py - 0.4, pz - 0.5]);
        const van = [...places].find(([key, p]) => key.startsWith('van:') && x > p.x - 16 && x < p.x + p.width + 16 && y > p.y - 16 && y < p.y + p.height + 16);
        hot = van ? van[0] : grab.key;
      } else {
        const pulled = ((grab.x - x) * camera.dist) / focalOf(width, height) / Math.cos(camera.yaw);
        pan = Math.min(26 - goal.x, Math.max(-14 - goal.x, grab.pan + pulled));
        if (still) camera.x = goal.x + pan;
      }
      wake();
    };
    const up = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const { key, moved } = grab;
      grab = null;
      if (!moved) return;
      setDragging(false);
      if (key) {
        const van = hot?.startsWith('van:') ? hot.slice(4) : null;
        hot = null;
        if (van && e.type === 'pointerup') {
          latest.current.onLoad(key.slice(6), van);
          // It waits over the van. If it may not go after all, it returns.
          window.setTimeout(() => yard.hold(key, null), 700);
        } else yard.hold(key, null);
      }
      // The press that ends a drag is not a click.
      const swallow = (c: MouseEvent) => {
        c.stopPropagation();
        c.preventDefault();
      };
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0);
      wake();
    };
    const leave = () => {
      [lean.toX, lean.toY] = [0, 0];
      wake();
    };
    const theme = () => {
      palette = readPalette();
      paint();
    };

    resize();
    void document.fonts?.ready.then(() => {
      forgetLettering();
      paint();
    });
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    sizes?.observe(surface);
    const sight = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    });
    sight?.observe(surface);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    window.addEventListener('channelpro-theme', theme);
    return () => {
      cancelAnimationFrame(frame);
      changed.current = null;
      sizes?.disconnect();
      sight?.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      window.removeEventListener('channelpro-theme', theme);
    };
  }, []);

  return (
    <div ref={stage} className={`yard ${dragging ? 'is-dragging' : ''}`} data-station={station} role="group" aria-label="Your yard: gate, godown, desk, loading bay and shop" onScroll={(e) => e.currentTarget.scrollTo(0, 0)}>
      <canvas ref={canvas} aria-hidden="true" />
      {keys.map((key) => {
        const tag = tagOf(key);
        if (!tag) return null;
        return (
          <button
            key={key}
            ref={(el) => void (el ? buttons.current.set(key, el) : buttons.current.delete(key))}
            type="button"
            data-key={key}
            className="yard-spot"
            aria-label={tag.text ? `${tag.name}, ${tag.text}${tag.more ?? ''}` : tag.name}
            onClick={() => onPick(key)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && over.current(key)}
            onPointerLeave={() => over.current(null)}
            onFocus={() => over.current(key)}
            onBlur={() => over.current(null)}
          >
            <span className={`yard-tag ${tag.always ? 'is-always' : ''} ${tag.tone ? `is-${tag.tone}` : ''}`}>
              {!(tag.short && tag.always) && <b>{tag.name}</b>}
              {tag.text && <span>{tag.text}</span>}
              {tag.more && <span className="yard-tag-more">{tag.more}</span>}
            </span>
          </button>
        );
      })}
      {children}
    </div>
  );
};
