import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { drawRoad, forgetLettering, type Palette, type RGB } from './road/draw';
import { cameraAt, frameAt, isTall } from './road/story';
import { reducedMotion } from './ScrollEffects';

/** One per place on the road, in order. The flat page comes before them and the whole road after. */
const STEPS: [title: string, text: string][] = [
  ['Stock runs low, so you order more', 'ChannelPro forecasts what you will sell and prepares the purchase order. The manufacturer accepts and dispatches it in their own login.'],
  ['Your godown counts it in', 'Goods are checked against the order as they arrive. Your stock, and the space left in each godown, change at once.'],
  ['Safe orders go out, risky ones wait', 'If a shop is over its credit limit or has bills overdue, its order waits for your decision. The rest go out with the address and map on the driver’s phone.'],
  ['The money reaches your bank', 'Cash stays on the collector’s name until the deposit is recorded, so you always know who is holding it.'],
];

const blend = (a: RGB, b: RGB, k: number) => a.map((v, i) => v + (b[i] - v) * k) as RGB;

/** The scene uses the site's own colours, so it follows the light and dark theme. */
function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string, on: RGB): RGB => {
    const v = css.getPropertyValue(name).trim();
    if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) as RGB;
    const [r, g, b, a = 1] = (v.match(/[\d.]+/g) || []).map(Number);
    return r === undefined ? on : blend(on, [r, g, b], a);
  };
  const dark = document.documentElement.classList.contains('dark');
  const air = read('--panel', [255, 255, 255]);
  const ink = read('--ink', [28, 38, 36]);
  const slate = read('--slate', [70, 99, 122]);
  const wall = dark ? blend(air, ink, 0.09) : air;
  const roof = read('--slate-soft', wall);
  return { air, ink, slate, wall, roof, glass: blend(roof, slate, 0.12), paper: read('--paper', air), gold: read('--accent', ink), green: read('--green', ink), red: read('--red', ink), shade: dark ? [2, 5, 4] : ink };
}

/** The order's road in 3D. The page stays still while scrolling moves the camera, the vehicles and the goods. */
export const Journey: React.FC<{ onOpenDemo: () => void }> = ({ onOpenDemo }) => {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // With animations turned off, the finished road stands above the same words.
  const [still] = useState(reducedMotion);

  useEffect(() => {
    const el = section.current;
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!el || !surface || !ctx) return;
    const words = [...el.querySelectorAll<HTMLElement>('.journey-step')];
    let palette = readPalette();
    let [width, height, ratio] = [0, 0, 1];
    let [frame, before] = [0, 0];
    /** Sharpness on dense screens, lowered if this device cannot keep up. `pace` is the average time per frame. */
    let [sharpness, pace] = [2, 0.016];
    const lean = { x: 0, y: 0, toX: 0, toY: 0 };

    /** 0 while the flat page is in the middle of the screen, 1 at the manufacturer, and so on. */
    const wanted = () => {
      if (still) return 5;
      const step = words[0].offsetHeight;
      return Math.min(5, Math.max(0, (window.innerHeight / 2 - el.getBoundingClientRect().top - step / 2) / step));
    };
    let shown = wanted();
    /** Set while the scene is off the screen: next time it starts where the reader is, not where they left. */
    let jump = false;
    const visible = () => {
      const r = surface.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    };
    const paint = () => {
      const c = cameraAt(shown, isTall(width, height));
      drawRoad(ctx, { width, height, ratio, ...frameAt(shown, width, height), ...(still && { cy: height * 0.52 }) }, { ...c, yaw: c.yaw + lean.x * 0.06, pitch: c.pitch + lean.y * 0.03 }, shown, palette);
      if (still) return;
      words.forEach((w, i) => {
        const away = Math.abs(shown - i);
        const opacity = Math.min(1, Math.max(0, (0.44 - away) / 0.18));
        w.style.opacity = String(opacity);
        w.style.pointerEvents = opacity < 0.5 ? 'none' : '';
      });
    };
    // Follows the scroll with a little weight, so a mouse wheel's jumps become one smooth move.
    const tick = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, time - before) / 1000);
      before = time;
      const goal = wanted();
      const k = 1 - Math.exp(-dt * 9);
      shown = jump || Math.abs(goal - shown) < 0.0005 ? goal : shown + (goal - shown) * k;
      jump = false;
      lean.x += (lean.toX - lean.x) * k * 0.6;
      lean.y += (lean.toY - lean.y) * k * 0.6;
      paint();
      pace += (dt - pace) * 0.1;
      if (pace > 0.03 && ratio > 1) {
        [sharpness, pace] = [Math.max(1, ratio - 0.5), 0.016];
        resize();
      }
      const settled = shown === goal && Math.abs(lean.toX - lean.x) + Math.abs(lean.toY - lean.y) < 0.004;
      frame = settled || !visible() ? 0 : requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame) return;
      if (!visible()) {
        jump = true;
        return;
      }
      before = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, sharpness);
      [width, height] = [surface.clientWidth, surface.clientHeight];
      [surface.width, surface.height] = [Math.round(width * ratio), Math.round(height * ratio)];
      paint();
      wake();
    };
    const theme = () => {
      palette = readPalette();
      paint();
    };
    const point = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || still) return;
      [lean.toX, lean.toY] = [e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5];
      wake();
    };

    resize();
    void document.fonts?.ready.then(() => {
      forgetLettering();
      paint();
    });
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    watcher?.observe(surface);
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('channelpro-theme', theme);
    el.addEventListener('pointermove', point);
    return () => {
      cancelAnimationFrame(frame);
      watcher?.disconnect();
      window.removeEventListener('scroll', wake);
      window.removeEventListener('channelpro-theme', theme);
      el.removeEventListener('pointermove', point);
    };
  }, [still]);

  return (
    <section ref={section} id="product" className={`journey ${still ? 'is-still' : ''} border-t border-[var(--line)] bg-[var(--panel)]`}>
      <div className="journey-stage" aria-hidden="true">
        <canvas ref={canvas} className="block w-full h-full" />
      </div>
      <div className="journey-words max-w-[1180px] mx-auto px-4 sm:px-8">
        <div className="journey-step is-title">
          <div>
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">The channel, one record</div>
            <h2 className="display text-2xl sm:text-4xl font-semibold m-0 leading-snug [text-wrap:balance]">You sit in the middle. ChannelPro keeps both sides in step.</h2>
            <p className="mt-3 text-[15px] text-[var(--ink-soft)] leading-relaxed">{still ? 'Follow' : 'Scroll to follow'} the goods from the factory to the shop, and the money to your bank.</p>
          </div>
        </div>
        {STEPS.map(([title, text]) => (
          <div key={title} className="journey-step">
            <div>
              <h3 className="display text-[22px] sm:text-[30px] font-semibold m-0 leading-tight [text-wrap:balance]">{title}</h3>
              <p className="mt-2.5 sm:mt-3.5 text-[14.5px] sm:text-[16px] text-[var(--ink-soft)] leading-relaxed">{text}</p>
            </div>
          </div>
        ))}
        <div className="journey-step is-title">
          <div>
            <h3 className="display text-2xl sm:text-4xl font-semibold m-0 leading-snug">One road, one record</h3>
            <p className="mt-3 text-[15px] text-[var(--ink-soft)] leading-relaxed">Stock, bills and cash move together, and you can see where everything is.</p>
            <button onClick={onOpenDemo} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium underline underline-offset-4">
              Explore the full live demo <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
