import React, { useEffect, useRef } from 'react';
import { forgetLettering, type Palette } from '../components/road/draw';
import { effort } from '../components/road/effort';
import { readPalette } from '../components/road/palette';
import { reducedMotion } from '../components/ScrollEffects';

export interface Size {
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
  /** See `Frame` in road/draw.ts. */
  thickest?: number;
}
/** A small 3D scene beside a form. It is painted only while something in it moves. */
export interface Scene {
  /** Moves on by `dt` seconds. Says whether anything is still moving. */
  step(dt: number): boolean;
  paint(ctx: CanvasRenderingContext2D, size: Size, palette: Palette): void;
  /** To be called when something is to move. The stage puts its own function here. */
  wake(): void;
}

/** More pixels than these would not look sharper, only slower. */
const MOST = 3_600_000;

export const Stage: React.FC<{ scene: Scene; className?: string }> = ({ scene, className = '' }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!surface || !ctx) return;
    const still = reducedMotion();
    let palette = readPalette();
    let size: Size = { width: 0, height: 0, ratio: 1 };
    let [frame, last] = [0, 0];

    const device = effort(2);
    const paint = () => size.width && scene.paint(ctx, { ...size, thickest: device.thickest(size.ratio, frame !== 0) }, palette);
    const tick = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, time - last) / 1000);
      last = time;
      const moving = scene.step(dt);
      paint();
      if (device.took(dt, size.ratio)) resize();
      frame = moving ? requestAnimationFrame(tick) : 0;
      if (!frame && device.saves()) paint(); // now with all its lines
    };
    scene.wake = () => {
      if (still) {
        for (let i = 0; i < 400 && scene.step(0.05); i++);
        paint();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    const resize = () => {
      const [width, height] = [surface.clientWidth, surface.clientHeight];
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, device.sharpness(), Math.sqrt(MOST / (width * height)));
      size = { width, height, ratio };
      [surface.width, surface.height] = [Math.round(width * ratio), Math.round(height * ratio)];
      paint();
    };
    const theme = () => {
      palette = readPalette();
      paint();
    };
    resize();
    scene.wake();
    void document.fonts?.ready.then(() => {
      forgetLettering();
      paint();
    });
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    sizes?.observe(surface);
    window.addEventListener('channelpro-theme', theme);
    return () => {
      cancelAnimationFrame(frame);
      scene.wake = () => undefined;
      sizes?.disconnect();
      window.removeEventListener('channelpro-theme', theme);
    };
  }, [scene]);
  return <canvas ref={canvas} className={className} aria-hidden="true" />;
};
