import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, Minus, Plus } from 'lucide-react';
import { forgetLettering } from '../road/draw';
import { effort } from '../road/effort';
import type { V } from '../road/models';
import { readPalette } from '../road/palette';
import type { Camera } from '../road/story';
import { reducedMotion } from '../ScrollEffects';
import { atTheBay, drivers, PAGE, pieces, racks, type Station, type Step, type YardData, zoneAt } from './board';
import { cameraFor, fly, focalOf, pointAt } from './camera';
import { drawYard, type Look, type Place } from './draw';
import { openYard } from './motion';
import { FINGER, MOUSE, under } from './pick';

/** What is written beside something in the picture. `always` shows it without the pointer on it. */
export interface Tag {
  name: string;
  text?: string;
  /** What follows the text, where there is room. */
  more?: string;
  tone?: 'bad' | 'gold';
  always?: boolean;
  /** The picture already shows the name. */
  short?: boolean;
}
interface Props {
  data: YardData;
  /** Whose yard it is. */
  owner: string;
  station: Station;
  /** `rack:ID`, `order:ID`, `truck:ID`, `van:ID`, `cash:ID`, `desk`, `stamp`, `zone:` and a place, or `plot:` and a step. */
  chosen?: string | null;
  picked?: string[];
  ghost?: Look['ghost'];
  /** What is not built yet, the next step first. */
  missing: Step[];
  /** Something without a tag cannot be pressed. */
  tagOf: (key: string) => Tag | null;
  onPick: (key: string) => void;
  /** People can move and zoom the picture, and drag a crate onto a van. Without it, a press is all there is. */
  free?: boolean;
  /** A crate was dropped on a van. */
  onLoad?: (orderId: string, staffId: string) => void;
  /** Back to the whole yard. */
  onWhole?: () => void;
  /** Buttons in the corner of the picture. */
  children?: React.ReactNode;
}

const ZERO = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, dist: 0 };
const ZOOM = { least: 0.75, most: 4.5 };
/** More pixels than these would not look sharper, only slower. */
const SHARP = { perPoint: 2, all: 5_000_000 };
const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** What was shown last. Coming back to the yard, everything that happened meanwhile happens before your eyes. */
let seen: { owner: string; data: YardData } | null = null;

const HELP = 'channelpro-yard-help';
const needsHelp = () => {
  try {
    return localStorage.getItem(HELP) === null;
  } catch {
    return false;
  }
};

/**
 * The godown yard in 3D. The canvas only draws. Every press is matched with the thing that is really under it,
 * and for the keyboard and screen readers each of those things is also a button, lying invisibly over the picture.
 */
export const YardView: React.FC<Props> = (props) => {
  const { data, station, missing, tagOf, onPick, free = false, onWhole, children } = props;
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const latest = useRef(props);
  const changed = useRef<(() => void) | null>(null);
  /** What the buttons and keys around the picture can do with it. */
  const hand = useRef<{ zoom: (by: number) => void; slide: (x: number, z: number) => void; home: () => void; light: (key: string | null) => void } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [help, setHelp] = useState(() => free && needsHelp());

  const keys = useMemo(() => {
    const list = pieces(data);
    const of = (kind: string) => list.filter((p) => p.kind === kind && !p.rides).map((p) => p.key);
    return [...missing.map((step) => `plot:${step}`), 'zone:gate', ...of('truck'), 'zone:racks', ...racks(data).map((r) => `rack:${r.product.id}`), 'desk', 'stamp', 'zone:bay', ...of('crate'), ...of('van'), 'zone:shops', 'zone:bank', ...of('cash')];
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
    const device = effort(SHARP.perPoint);
    let [view, camera, goal, speed] = ['', { ...ZERO, dist: 60 }, { ...ZERO, dist: 60 }, { ...ZERO }];
    /** The camera is on its way to another place. Until it is near, labels would only flicker. */
    let flight = false;
    /** How far the picture was moved and zoomed by hand, away from the view of its place. */
    const own = { x: 0, z: 0, zoom: 1 };
    const aimed = (): Camera => ({ ...goal, x: goal.x + own.x, z: goal.z + own.z, dist: goal.dist / own.zoom });
    /** What the camera sees now, leaning a little with the mouse. */
    let shown: Camera = camera;
    const lean = { x: 0, y: 0, toX: 0, toY: 0 };
    let hot: string | null = null;
    let places = new Map<string, Place>();
    /** Fingers on the picture, or the mouse while it is pressed. */
    const down = new Map<number, [number, number]>();
    let grab: { crate: string | null; x: number; y: number; moved: boolean } | null = null;
    let onScreen = true;
    let frames = 0;

    /* ---------- The camera ---------- */

    const aim = () => {
      const { station: s, chosen = null } = latest.current;
      const next = `${s} ${chosen} ${width} ${height} ${shelves.length}`;
      if (next === view) return;
      const [was, on] = view.split(' ');
      if (was !== s || on !== String(chosen)) [own.x, own.z, own.zoom, flight] = [0, 0, 1, Boolean(view)];
      goal = cameraFor(s, chosen, shelves, width, height);
      if (!view && before && !still) {
        // Whoever comes from another page has just seen the whole yard: from there it goes on to the place.
        camera = cameraFor('all', null, shelves, width, height);
        flight = s !== 'all';
      } else if (!view || still) follow();
      view = next;
    };
    /** Without a flight: under the hand, and when animations are turned off. */
    const follow = () => {
      camera = aimed();
      speed = { ...ZERO };
    };
    const keepOnPage = () => {
      own.x = within(goal.x + own.x, PAGE.x0 + 5, PAGE.x1 - 5) - goal.x;
      own.z = within(goal.z + own.z, PAGE.z0, PAGE.z1) - goal.z;
    };
    const ground = (x: number, y: number, c = shown): V => pointAt(x, y, 0, c, width, height);
    /** Moves the picture so that the ground at `a` comes to `b`. */
    const pull = ([ax, , az]: V, [bx, , bz]: V) => {
      own.x += within(ax - bx, -5, 5);
      own.z += within(az - bz, -5, 5);
      keepOnPage();
    };
    /** The point under the pointer stays where it is. */
    const zoomAt = (x: number, y: number, by: number) => {
      const fixed = ground(x, y, aimed());
      own.zoom = within(own.zoom * by, ZOOM.least, ZOOM.most);
      pull(fixed, ground(x, y, aimed()));
      if (still) follow();
      wake();
    };
    /** Takes over from a flight: the hand moves on from what is on the screen now. */
    const takeOver = () => {
      [own.x, own.z, own.zoom] = [camera.x - goal.x, camera.z - goal.z, goal.dist / camera.dist];
      [lean.toX, lean.toY, lean.x, lean.y, flight] = [0, 0, 0, 0, false];
      shown = camera;
    };
    const held = () => {
      Object.assign(camera, { x: goal.x + own.x, z: goal.z + own.z, dist: goal.dist / own.zoom });
      Object.assign(speed, { x: 0, z: 0, dist: 0 });
      shown = camera;
      wake();
    };

    /* ---------- Painting ---------- */

    /** `spots` moves the buttons too. During a flight that is not worth a layout on every frame. */
    const paint = (spots = true) => {
      const { chosen = null, picked = [], ghost = null, missing: plots, data: now } = latest.current;
      const open = grab?.moved && grab.crate ? drivers(now).map((p) => `van:${p.id}`) : [];
      shown = { ...camera, yaw: camera.yaw + lean.x * 0.07, pitch: camera.pitch + lean.y * 0.035 };
      places = drawYard(ctx, { width, height, ratio, cx: width / 2, cy: height / 2, focal: focalOf(width, height), thickest: device.thickest(ratio, frame !== 0) }, shown, palette, yard, { racks: shelves, hot, chosen, picked, ghost, open, missing: plots });
      if (!spots) return;
      for (const [key, button] of buttons.current) {
        const p = places.get(key);
        const visible = p && p.x < width && p.y < height && p.x + p.width > 0 && p.y + p.height > 0;
        button.style.display = visible ? '' : 'none';
        if (!visible) continue;
        button.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        [button.style.width, button.style.height] = [`${p.width.toFixed(1)}px`, `${p.height.toFixed(1)}px`];
        // Its label stays inside the picture, even when the thing itself reaches out of it.
        const label = button.firstElementChild as HTMLElement;
        const [middle, half] = [p.x + p.width / 2, Number(label.dataset.half) + 6];
        label.style.setProperty('--right', `${(within(middle, Math.min(half, width / 2), Math.max(width - half, width / 2)) - middle).toFixed(1)}px`);
        label.style.setProperty('--down', `${Math.max(0, Number(label.dataset.tall) + 10 - p.y).toFixed(1)}px`);
      }
    };
    const tick = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, time - last) / 1000);
      last = time;
      const moving = yard.step(dt);
      const target = aimed();
      const flying = fly(camera, speed, target, dt);
      if (flight && !(flying && Math.hypot(target.x - camera.x, target.y - camera.y, target.z - camera.z, (target.dist - camera.dist) / 2, (target.yaw - camera.yaw) * 15) > 0.45)) flight = false;
      const k = 1 - Math.exp(-dt * 6);
      lean.x += (lean.toX - lean.x) * k;
      lean.y += (lean.toY - lean.y) * k;
      const leaning = Math.abs(lean.toX - lean.x) + Math.abs(lean.toY - lean.y) > 0.004;
      if (flight !== el.hasAttribute('data-flying')) el.toggleAttribute('data-flying', flight);
      paint(!flight || ++frames % 8 === 0);
      if (device.took(dt, ratio) && sharpen(device.sharpness())) paint();
      frame = onScreen && (moving || flying || leaning || down.size) ? requestAnimationFrame(tick) : 0;
      // Standing still, it can be as sharp as the screen, however slow the device is.
      if (!frame && (sharpen(SHARP.perPoint) || device.saves())) paint();
    };
    const wake = () => {
      if (frame || !onScreen) return;
      sharpen(device.sharpness());
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    /** Says whether that changed anything. If so, the picture is empty and has to be painted again. */
    const sharpen = (most: number): boolean => {
      ratio = Math.max(0.75, Math.min(window.devicePixelRatio || 1, most, Math.sqrt(SHARP.all / (width * height))));
      const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
      if (surface.width === w && surface.height === h) return false;
      [surface.width, surface.height] = [w, h];
      return true;
    };
    const resize = () => {
      const focal = width ? focalOf(width, height) : 0;
      [width, height] = [surface.clientWidth, surface.clientHeight];
      if (!width || !height) return;
      el.toggleAttribute('data-small', width < 480 || height < 380);
      sharpen(device.sharpness());
      if (focal) camera.dist *= focalOf(width, height) / focal; // things keep their size at first, then the camera comes closer
      aim();
      if (still) follow();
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

    /* ---------- Pressing and dragging ---------- */

    const light = (key: string | null) => {
      if (hot === key) return;
      buttons.current.get(hot ?? '')?.removeAttribute('data-hot');
      buttons.current.get(key ?? '')?.setAttribute('data-hot', '');
      hot = key;
      wake();
    };
    hand.current = {
      zoom: (by) => zoomAt(width / 2, height / 2, by),
      slide: (x, z) => {
        const step = goal.dist / own.zoom / 14;
        [own.x, own.z] = [own.x + x * step, own.z + z * step];
        keepOnPage();
        if (still) follow();
        wake();
      },
      home: () => {
        [own.x, own.z, own.zoom] = [0, 0, 1];
        if (still) follow();
        wake();
      },
      light,
    };
    const at = (e: MouseEvent): [number, number] => {
      const r = surface.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const kindOf = (e: Event) => ((e as PointerEvent).pointerType === 'mouse' ? MOUSE : FINGER);
    /** What a press at this point is about: a thing, or the place that the ground belongs to. */
    const what = (x: number, y: number, exact: typeof MOUSE): string | null => {
      const { tagOf: tag, station: s } = latest.current;
      const counts = (key: string) => key !== `zone:${s}` && tag(key) !== null;
      const thing = under(places, x, y, exact, counts);
      if (thing) return thing;
      const zone = zoneAt(ground(x, y));
      return zone && counts(`zone:${zone}`) ? `zone:${zone}` : null;
    };
    const isLoose = (key: string | null) => Boolean(key?.startsWith('order:')) && latest.current.station === 'bay' && atTheBay(known.orders).some((o) => `order:${o.id}` === key);
    /** A label or a button of the picture was pressed. It has its own handler. */
    const buttonAt = (e: Event) => (e.target as HTMLElement).closest('button');
    const moveOne = (x: number, y: number) => {
      if (grab?.crate) {
        const [px, py, pz] = pointAt(x, y, 1.5, shown, width, height);
        yard.hold(grab.crate, [px - 0.5, py - 0.4, pz - 0.5]);
        const van = under(places, x, y, { size: 60, reach: 24 }, (key) => key.startsWith('van:'));
        light(van ?? grab.crate);
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.button || !latest.current.free || (buttonAt(e) && !buttonAt(e)!.dataset.key)) return;
      const [x, y] = at(e);
      down.set(e.pointerId, [x, y]);
      if (down.size === 1) {
        const key = buttonAt(e)?.dataset.key ?? what(x, y, kindOf(e));
        grab = { crate: isLoose(key) ? key : null, x, y, moved: false };
      } else if (grab) {
        // A second finger: from now on the two of them zoom.
        if (grab.crate) yard.hold(grab.crate, null);
        grab = { crate: null, x, y, moved: true };
        takeOver();
      }
    };
    const onMove = (e: PointerEvent) => {
      const [x, y] = at(e);
      const from = down.get(e.pointerId);
      if (!from || !grab) {
        if (e.pointerType !== 'mouse') return;
        const key = buttonAt(e) ? buttonAt(e)!.dataset.key ?? null : what(x, y, MOUSE);
        light(key);
        el.style.cursor = key ? (isLoose(key) ? 'grab' : 'pointer') : '';
        if (!still) [lean.toX, lean.toY] = [x / width - 0.5, y / height - 0.5];
        wake();
        return;
      }
      if (!grab.moved) {
        if (Math.hypot(x - grab.x, y - grab.y) < (e.pointerType === 'mouse' ? 5 : 9)) return;
        grab.moved = true;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
        setHelp(false);
        light(null);
        el.style.cursor = '';
        takeOver();
      }
      if (down.size > 1) {
        const other = [...down].find(([id]) => id !== e.pointerId)![1];
        const [mx, my, nx, ny] = [(from[0] + other[0]) / 2, (from[1] + other[1]) / 2, (x + other[0]) / 2, (y + other[1]) / 2];
        pull(ground(mx, my), ground(nx, ny));
        held();
        const fixed = ground(nx, ny);
        own.zoom = within((own.zoom * Math.hypot(x - other[0], y - other[1])) / Math.max(20, Math.hypot(from[0] - other[0], from[1] - other[1])), ZOOM.least, ZOOM.most);
        held();
        pull(fixed, ground(nx, ny));
        held();
      } else if (grab.crate) moveOne(x, y);
      else {
        pull(ground(...from), ground(x, y));
        held();
      }
      down.set(e.pointerId, [x, y]);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!down.delete(e.pointerId) || !grab || down.size) return;
      const { crate, moved } = grab;
      grab = null;
      if (!moved) return;
      setDragging(false);
      if (crate) {
        const van = hot?.startsWith('van:') ? hot.slice(4) : null;
        light(null);
        if (van && e.type === 'pointerup') {
          latest.current.onLoad?.(crate.slice(6), van);
          // It waits over the van. If it may not go after all, it returns.
          window.setTimeout(() => yard.hold(crate, null), 700);
        } else yard.hold(crate, null);
      }
      // The press that ends a drag is not a click.
      const swallow = (c: MouseEvent) => {
        c.stopImmediatePropagation();
        c.preventDefault();
      };
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0);
      wake();
    };
    /** `detail` counts quick presses at one point: the second half of a double click is not a new wish. */
    const onClick = (e: MouseEvent) => {
      if (buttonAt(e) || e.detail > 1) return;
      const key = what(...at(e), kindOf(e));
      if (!key) return;
      setHelp(false);
      latest.current.onPick(key);
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || grab) return;
      light(null);
      [lean.toX, lean.toY] = [0, 0];
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      if (!latest.current.free) return;
      e.preventDefault();
      setHelp(false);
      zoomAt(...at(e), Math.exp(-within(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -160, 160) * (e.ctrlKey ? 0.011 : 0.0022)));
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
    const listeners: [string, (e: never) => void, AddEventListenerOptions?][] = [
      ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave], ['click', onClick], ['wheel', onWheel, { passive: false }],
    ];
    listeners.forEach(([name, f, how]) => el.addEventListener(name, f as EventListener, how));
    window.addEventListener('channelpro-theme', theme);
    return () => {
      cancelAnimationFrame(frame);
      changed.current = hand.current = null;
      sizes?.disconnect();
      sight?.disconnect();
      listeners.forEach(([name, f, how]) => el.removeEventListener(name, f as EventListener, how));
      window.removeEventListener('channelpro-theme', theme);
    };
  }, []);

  const helped = () => {
    setHelp(false);
    try {
      localStorage.setItem(HELP, 'seen');
    } catch {
      /* it is shown again next time */
    }
  };
  useEffect(() => {
    if (free && !help) helped();
  }, [free, help]);

  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!free || e.altKey || e.ctrlKey || e.metaKey || !(step || e.key === '+' || e.key === '=' || e.key === '-')) return;
    e.preventDefault();
    if (step) hand.current?.slide(step[0], step[1]);
    else hand.current?.zoom(e.key === '-' ? 1 / 1.35 : 1.35);
  };

  return (
    <div
      ref={stage}
      className={`yard ${free ? 'is-free' : ''} ${dragging ? 'is-dragging' : ''}`}
      data-station={station}
      role="group"
      aria-label="Your yard: gate, godown, desk, loading bay, shops and bank"
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      onKeyDown={onKey}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {keys.map((key) => {
        const tag = tagOf(key);
        if (!tag) return null;
        const words = [...(tag.short && tag.always ? [] : [tag.name]), ...(tag.text ? [tag.text + (tag.more ?? '')] : [])];
        return (
          <button
            key={key}
            ref={(el) => void (el ? buttons.current.set(key, el) : buttons.current.delete(key))}
            type="button"
            data-key={key}
            className="yard-spot"
            aria-label={tag.text ? `${tag.name}, ${tag.text}${tag.more ?? ''}` : tag.name}
            onClick={(e) => e.detail < 2 && onPick(key)}
            onFocus={() => hand.current?.light(key)}
            onBlur={() => hand.current?.light(null)}
          >
            {/* About how wide and tall it will be: enough to keep it inside the picture */}
            <span className={`yard-tag ${tag.always ? 'is-always' : ''} ${tag.tone ? `is-${tag.tone}` : ''}`} data-half={Math.min(170, Math.max(...words.map((w) => w.length)) * 6.6 + 18) / 2} data-tall={words.length > 1 ? 40 : 25}>
              {!(tag.short && tag.always) && <b>{tag.name}</b>}
              {tag.text && (
                <span>
                  {tag.text}
                  {tag.more && <span className="yard-tag-more">{tag.more}</span>}
                </span>
              )}
            </span>
          </button>
        );
      })}
      <div className="yard-tools" role="group" aria-label="The picture">
        {free && (
          <>
            <button type="button" className="yard-tool yard-zoom" aria-label="Zoom in" title="Zoom in" onClick={() => hand.current?.zoom(1.5)}>
              <Plus size={18} aria-hidden="true" />
            </button>
            <button type="button" className="yard-tool yard-zoom" aria-label="Zoom out" title="Zoom out" onClick={() => hand.current?.zoom(1 / 1.5)}>
              <Minus size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="yard-tool"
              aria-label="Whole yard"
              title="Whole yard"
              onClick={() => {
                hand.current?.home();
                onWhole?.();
              }}
            >
              <MapIcon size={17} aria-hidden="true" />
            </button>
          </>
        )}
        {children}
      </div>
      {help && (
        <div className="yard-help" aria-hidden="true">
          <span className="yard-help-mouse">Press anything to work on it. Drag to move, scroll to zoom.</span>
          <span className="yard-help-finger">Tap anything. Pinch to zoom.</span>
        </div>
      )}
    </div>
  );
};
