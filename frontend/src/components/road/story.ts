import { CARTON, type V } from './models';

/**
 * What happens on the road, and where the camera is. Everything is a function of `t`, the place in the
 * story: 0 is the flat page, 1 to 4 are the four places, 5 is the whole road. So scrolling back simply
 * plays it backwards.
 */

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Starts and ends gently. */
const smooth = (v: number) => {
  const u = clamp(v);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const between = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The four places. `from` is where the building starts, `size` its width, depth and height (for its shadow), `at` when its stamp lands. */
export const PLACES = [
  { name: 'Manufacturer', book: 'Purchases', x: 1, from: -2, size: [6, 4, 3], stamp: 'DISPATCHED', at: 0.97, paint: 'slate' },
  { name: 'Your godown', book: 'Stock', x: 15, from: 11.5, size: [7, 5, 3.6], stamp: 'RECEIVED', at: 1.97, paint: 'green' },
  { name: 'Retail shop', book: 'Sales', x: 29, from: 26.8, size: [4.4, 3.4, 3.2], stamp: 'DELIVERED', at: 2.97, paint: 'green' },
  { name: 'Bank', book: 'Bank', x: 43, from: 40, size: [6.4, 5, 4.4], stamp: 'IN THE BANK', at: 3.99, paint: 'green' },
] as const;
/** Where goods are put down: beside the factory, at the godown's door, at the shop's door. */
const PILES: V[] = [[4.6, 0, -0.75], [14.3, 0, -0.75], [30, 0, -0.65]];
const onBed = (x: number): V => [x - 2.05, 1.2, 1];
const STACK: V[] = [[0, 0, 0], [CARTON + 0.06, 0, 0], [(CARTON + 0.06) / 2, CARTON, 0]];

/** Where everything is at one moment. Goods and money only ever move forward along the road. */
export function sceneAt(t: number) {
  const truck = mix(1.6, 10, between(t, 1.16, 1.86));
  const van = mix(mix(18.9, 24.9, between(t, 2.24, 2.86)), 38, between(t, 3.2, 3.88));
  const hops: [from: V, to: V, start: number][] = [
    [PILES[0], onBed(truck), 0.82],
    [onBed(truck), PILES[1], 1.86],
    [PILES[1], onBed(van), 2.08],
    [onBed(van), PILES[2], 2.86],
  ];
  const goods = STACK.map((s, i): V => {
    let at: V = PILES[0];
    for (const [from, to, start] of hops) {
      const k = between(t, start + 0.035 * (2 - i), start + 0.1 + 0.035 * (2 - i));
      if (k > 0) at = [mix(from[0], to[0], k), mix(from[1], to[1], k) + Math.sin(Math.PI * k) * 1.5, mix(from[2], to[2], k)];
    }
    return [at[0] + s[0], at[1] + s[1], at[2] + s[2]];
  });
  const paid = between(t, 3.06, 3.18);
  const banked = between(t, 3.88, 4.02);
  return {
    truck,
    van,
    goods,
    /** The coin flies from the counter to the van, and from the van into the bank. */
    coin: paid > 0 && banked < 1 ? { at: [mix(mix(28.3, van - 1, paid), 43, banked), mix(2 + paid * 0.4, 4.4, banked) + Math.sin(Math.PI * paid) * 0.8, mix(mix(-0.4, 1.3, paid), -0.4, banked)] as V, size: Math.min(1, paid * 3) } : null,
    shutter: Math.max(between(t, 1.6, 1.85) - between(t, 2.3, 2.5), 0),
    /** How far each building has risen from its drawing on the page. */
    built: PLACES.map((_, i) => between(t, i + 0.28, i + 0.82)),
  };
}

export interface Camera {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  dist: number;
}
const rad = Math.PI / 180;
const cam = (x: number, y: number, z: number, yaw: number, pitch: number, dist: number): Camera => ({ x, y, z, yaw: yaw * rad, pitch: pitch * rad, dist });
const WIDE = [cam(22, 0, 0, 0, 80, 48), cam(2.6, 1, 0.9, 36, 23, 17), cam(15, 1.2, 0.9, 28, 21, 18), cam(28.2, 1.2, 0.9, 38, 19, 15.5), cam(42, 1.7, 0.7, 26, 15, 18.5), cam(22, 0.5, 0, -20, 27, 50)];
const TALL = [cam(22, 0, 0, 32, 64, 72), cam(2.4, 1, 0.9, 38, 24, 21), cam(14.8, 1.2, 0.9, 32, 22, 22), cam(29, 1.2, 0.9, 40, 19, 19.5), cam(42.8, 1.7, 0.7, 28, 15, 22.5), cam(22, 0, 0, -56, 32, 66)];

/** The camera rests a little at every place and travels in between. */
export function cameraAt(t: number, tall: boolean): Camera {
  const path = tall ? TALL : WIDE;
  const i = Math.min(path.length - 2, Math.max(0, Math.floor(t)));
  const k = smooth((t - i - 0.1) / 0.8);
  const [a, b] = [path[i], path[i + 1]];
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k), yaw: mix(a.yaw, b.yaw, k), pitch: mix(a.pitch, b.pitch, k), dist: mix(a.dist, b.dist, k) };
}

/** Where on the screen the camera's target lands, and how strongly the view magnifies. Beside the words on a wide screen, above them on a phone. */
export function frameAt(t: number, width: number, height: number): { cx: number; cy: number; focal: number } {
  const tall = isTall(width, height);
  const near = between(t, 0.05, 0.85) - between(t, 4.15, 4.95);
  return tall
    ? { cx: width * mix(0.47, 0.5, near), cy: height * mix(0.66, 0.38, near), focal: Math.min(width * 1.5, height * 0.95) }
    : { cx: width * mix(0.5, 0.66, near), cy: height * mix(height < 520 ? 0.73 : 0.62, 0.55, near), focal: Math.min(width * 0.76, height * 1.24) };
}
export const isTall = (width: number, height: number) => width < 768 || width < height;
