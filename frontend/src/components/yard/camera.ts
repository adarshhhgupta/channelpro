import type { V } from '../road/models';
import { type Camera, clamp, mix } from '../road/story';
import { BANK, type RackInfo, RACK_Z, SHOP_AT, type Station } from './board';
import { RACK } from './models';

/**
 * Where the camera stands. Every view is a list of points that must be in the picture, so it fits a wide
 * screen, a tablet and a phone alike: the camera moves closer until the first point reaches the edge.
 */

interface View {
  points: V[];
  /** Degrees, for a wide and for an upright picture. The more upright it is, the more the camera looks along the road. */
  yaw: [wide: number, upright: number];
  pitch: [wide: number, upright: number];
}
const corners = (x0: number, x1: number, y1: number, z0: number, z1: number): V[] => [x0, x1].flatMap((x) => [[x, 0, z1], [x, y1, z0]] as V[]);

/** A `narrow` picture shows only the heart of a place, so that it is not too small. */
function viewOf(station: Station, chosen: string | null, racks: RackInfo[], narrow: boolean): View {
  const rack = station === 'racks' && racks.find((r) => chosen === `rack:${r.product.id}`);
  if (rack) return { points: corners(rack.x - (narrow ? 0.5 : 2.4), rack.x + RACK.width + (narrow ? 0.5 : 2.4), 4, RACK_Z, -4.6), yaw: [12, 12], pitch: [14, 14] };
  switch (station) {
    case 'gate':
      return { points: narrow ? corners(-14.6, -7.4, 2.4, 0.9, 7) : [...corners(-19.6, -8, 2.4, 0.9, 7), [6.6, 3.9, RACK_Z]], yaw: [26, 32], pitch: [27, 26] };
    case 'racks':
      return { points: corners(-7.1, 7.1, 4, RACK_Z, -4.4), yaw: [9, 14], pitch: [15, 18] };
    case 'desk':
      return { points: corners(-2, 2, 2.3, -1.7, 0.3), yaw: [20, 20], pitch: [36, 36] };
    case 'bay':
      return { points: narrow ? corners(8, 18, 2.4, -6.6, 1) : corners(8, 23, 2.2, -6.4, 5), yaw: [18, 24], pitch: [30, 32] };
    case 'shops':
      return { points: narrow ? corners(SHOP_AT - 6.6, SHOP_AT + 4.6, 3.8, -4.4, 4.7) : corners(SHOP_AT - 11, SHOP_AT + 4.6, 3.8, -4.4, 5), yaw: [18, 28], pitch: [27, 30] };
    case 'bank':
      return { points: corners(BANK.x - (narrow ? 1.5 : 5.4), BANK.x + BANK.width + (narrow ? 0.7 : 1.4), BANK.tall, -BANK.depth, narrow ? 2.6 : 3), yaw: [20, 24], pitch: [20, 22] };
    default:
      return { points: [...corners(narrow ? -13.4 : -15, BANK.x + BANK.width, 0, -4, 6.8), [0, 5.7, -7.6], [BANK.x + 2.4, BANK.tall, -BANK.depth]], yaw: [27, 46], pitch: [34, 40] };
  }
}

const ROOM_ABOVE: Record<Station, number> = { all: 40, gate: 60, racks: 58, desk: 26, bay: 54, shops: 54, bank: 54 };

/** How strongly the picture magnifies: the same for every view, so that flying between them feels like one camera. */
export const focalOf = (width: number, height: number) => Math.max(width, height) * 1.35;

/** The point under the pointer, `y` above the ground. */
export function pointAt(px: number, py: number, y: number, c: Camera, width: number, height: number): V {
  const [sy, cy, sp, cp] = [Math.sin(c.yaw), Math.cos(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch)];
  const [a, b, f] = [px - width / 2, height / 2 - py, focalOf(width, height)];
  const way: V = [sy * cp * f + cy * a + sy * sp * b, -sp * f + cp * b, -cy * cp * f + sy * a - cy * sp * b];
  const eye: V = [c.x - c.dist * sy * cp, c.y + c.dist * sp, c.z + c.dist * cy * cp];
  const k = (y - eye[1]) / Math.min(way[1], -1);
  return [eye[0] + way[0] * k, y, eye[2] + way[2] * k];
}

/** One step of a flight from where the camera is to where it should be, without a jerk at either end. */
export function fly(now: Camera, speed: Camera, goal: Camera, dt: number): boolean {
  let moving = false;
  for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'dist'] as const) {
    for (let left = dt; left > 0; left -= 0.01) {
      const step = Math.min(left, 0.01);
      speed[key] += ((goal[key] - now[key]) * 30 - speed[key] * 11) * step;
      now[key] += speed[key] * step;
    }
    const fine = key === 'yaw' || key === 'pitch' ? 0.0004 : 0.004;
    if (Math.abs(goal[key] - now[key]) > fine || Math.abs(speed[key]) > fine * 4) moving = true;
  }
  if (!moving) {
    Object.assign(now, goal);
    Object.assign(speed, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, dist: 0 });
  }
  return moving;
}

export function cameraFor(station: Station, chosen: string | null, racks: RackInfo[], width: number, height: number): Camera {
  const shape = width / height;
  const view = viewOf(station, chosen, racks, width < 640 || shape < 1.2);
  const upright = clamp((2.1 - shape) / 1.1);
  const [yaw, pitch] = [view.yaw, view.pitch].map(([wide, tall]) => (mix(wide, tall, upright) * Math.PI) / 180);
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const focal = focalOf(width, height);
  const c: Camera = { x: 0, y: 0, z: 0, yaw, pitch, dist: 60 };
  // Room for the labels over trucks, racks and crates
  const [above, below] = [ROOM_ABOVE[station], 18];
  const [halfWidth, halfHeight] = [width / 2 - 14, (height - above - below) / 2];
  for (let i = 0; i < 40; i++) {
    const seen = view.points.map(([x, y, z]) => {
      const [dx, dy, dz] = [x - c.x, y - c.y, z - c.z];
      const d = Math.max(2, c.dist + dx * sy * cp - dy * sp - dz * cy * cp);
      return [(focal * (dx * cy + dz * sy)) / d, (focal * (dx * sy * sp + dy * cp - dz * cy * sp)) / d];
    });
    const [left, right, low, high] = [Math.min(...seen.map((p) => p[0])), Math.max(...seen.map((p) => p[0])), Math.min(...seen.map((p) => p[1])), Math.max(...seen.map((p) => p[1]))];
    // Into the middle, then closer or further away
    const [a, b] = [((left + right) / 2) * (c.dist / focal), ((low + high + above - below) / 2) * (c.dist / focal)];
    c.x += cy * a + sy * sp * b;
    c.y += cp * b;
    c.z += sy * a - cy * sp * b;
    c.dist *= 1 + (Math.max((right - left) / 2 / halfWidth, (high - low) / 2 / halfHeight) - 1) * 0.7;
  }
  return c;
}
