import { BUILDINGS, carton, DOOR_WALL, type Face, type Mark, type Paint, type Part, shutter, TRUCK, type V, VAN, WHEELS } from './models';
import { between, type Camera, clamp, isTall, mix, PLACES, sceneAt } from './story';

/**
 * Draws one moment of the road on a plain canvas, without a 3D library: flat-shaded shapes with ink
 * outlines, painted from far to near so that nearer things cover the ones behind them.
 */

export type RGB = [number, number, number];
export type Palette = Record<Paint | 'paper' | 'air' | 'red' | 'shade', RGB>;
export interface Frame {
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
  /** Where the camera's target lands, and how strongly it magnifies. */
  cx: number;
  cy: number;
  focal: number;
  /** The thickest line, in CSS pixels. Without a graphics card, lines up to one pixel are drawn several times faster. */
  thickest?: number;
}

/** A page of the ledger that things stand on: its edges, the red rules between its columns, and the road across it. */
export interface Page {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  thick: number;
  columns: readonly number[];
  road: readonly [number, number];
}
const PAGE: Page = { x0: -6, x1: 50, z0: -8.5, z1: 8.5, thick: 0.45, columns: [-4, 8, 22, 36, 48], road: [0.15, 2.55] };
/** Closer to the camera than this, things are cut off. */
const NEAR = 0.8;
/** Letters lower than this many pixels, and fine lines on things smaller than this, would only be dirt on the picture. */
const UNREADABLE = 3;
const TOO_FINE = 8;
type Point = [x: number, y: number];

/** Where each letter of a word starts, and at the end how long the word is, for letters 100 high. */
const measured = new Map<string, number[]>();
function lettering(ctx: CanvasRenderingContext2D, text: string): number[] {
  let places = measured.get(text);
  if (!places) measured.set(text, (places = Array.from({ length: text.length + 1 }, (_, i) => ctx.measureText(text.slice(0, i)).width)));
  return places;
}
/** To be called when the web fonts have arrived. */
export const forgetLettering = () => measured.clear();

/** Without a dent, none of its faces can cover another one. */
const dentless = new WeakMap<Part, boolean>();
function isConvex(part: Part) {
  let is = dentless.get(part);
  if (is === undefined) {
    const all = part.faces.flatMap((face) => face.p);
    is = part.faces.every(({ p: [a, b, c] }) => {
      const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const above = all.map((q) => n[0] * (q[0] - a[0]) + n[1] * (q[1] - a[1]) + n[2] * (q[2] - a[2]));
      return Math.max(...above) < 1e-4 || Math.min(...above) > -1e-4;
    });
    dentless.set(part, is);
  }
  return is;
}

/** The middle of a model and how far it reaches from there, to skip it when it is outside the picture. */
const reaches = new WeakMap<Part[], { middle: V; reach: number }>();
function reachOf(model: Part[]) {
  let size = reaches.get(model);
  if (!size) {
    const all = model.flatMap((part) => part.faces.flatMap((face) => face.p));
    const [low, high] = [Math.min, Math.max].map((most) => [0, 1, 2].map((i) => most(...all.map((p) => p[i])))) as [V, V];
    size = { middle: low.map((v, i) => (v + high[i]) / 2) as V, reach: Math.hypot(...low.map((v, i) => high[i] - v)) / 2 };
    reaches.set(model, size);
  }
  return size;
}

/** Vehicles turn around the middle of their chassis. */
const PIVOT = 1.325;
/** Moves the points of a model to where it stands, grown to `up` of its height and turned by `turn` around its middle. */
export function placing([x, y, z]: V, up = 1, turn = 0): (p: V) => V {
  if (!turn) return (p) => [p[0] + x, p[1] * up + y, p[2] + z];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return (p) => [p[0] * c - (p[2] - PIVOT) * s + x, p[1] * up + y, p[0] * s + (p[2] - PIVOT) * c + PIVOT + z];
}

/** The drawing tools for one camera. */
export function tools(ctx: CanvasRenderingContext2D, frame: Frame, c: Camera, pal: Palette) {
  const [sy, cy, sp, cp] = [Math.sin(c.yaw), Math.cos(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch)];
  const { width, height, ratio, focal, thickest = 1.7 } = frame;

  /** A point as the camera sees it: how far right, how far up, how far away. */
  const look = ([x, y, z]: V): V => {
    const [dx, dy, dz] = [x - c.x, y - c.y, z - c.z];
    return [dx * cy + dz * sy, dx * sy * sp + dy * cp - dz * cy * sp, c.dist + dx * sy * cp - dy * sp - dz * cy * cp];
  };
  const onScreen = ([x, y, d]: V): Point => [frame.cx + (focal * x) / d, frame.cy - (focal * y) / d];
  /** A colour, darkened by `shade`, and paler the further away it is. */
  const rgb = (a: RGB, d: number, shade = 0) => {
    const haze = clamp((d - c.dist * 1.25) / 34) * 0.8;
    return `rgb(${[0, 1, 2].map((i) => Math.round(mix(mix(a[i], pal.shade[i], shade), pal.air[i], haze))).join()})`;
  };
  const pen = (d: number) => Math.min(thickest, Math.max(0.55, (focal / d) * 0.031));

  /** A shape on the screen, cut off where it passes behind the camera, and how far away it is. Null if nothing of it can be seen. */
  const shapeOf = (seen: V[], closed: boolean): { points: Point[]; d: number } | null => {
    let cut = seen;
    if (seen.some((q) => q[2] < NEAR)) {
      cut = [];
      seen.forEach((a, i) => {
        if (a[2] >= NEAR) cut.push(a);
        const b = seen[(i + 1) % seen.length];
        const crosses = a[2] >= NEAR !== b[2] >= NEAR;
        if (crosses && (closed || i < seen.length - 1)) {
          const k = (NEAR - a[2]) / (b[2] - a[2]);
          cut.push([mix(a[0], b[0], k), mix(a[1], b[1], k), NEAR]);
        }
      });
    }
    if (cut.length < 2) return null;
    const points = cut.map(onScreen);
    const all = (test: (p: Point) => boolean) => points.every(test);
    if (all((p) => p[0] < -4) || all((p) => p[0] > width + 4) || all((p) => p[1] < -4) || all((p) => p[1] > height + 4)) return null;
    return { points, d: cut.reduce((s, q) => s + q[2], 0) / cut.length };
  };
  /** Makes some shapes the current path. Many shapes in one path are much quicker to draw than one after the other. */
  const lay = (shapes: Point[][], closed: boolean) => {
    ctx.beginPath();
    for (const points of shapes) {
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
      if (closed) ctx.closePath();
    }
  };
  /** Makes one shape the current path. Returns its distance, or 0 if nothing of it is on the screen. */
  const outline = (seen: V[], closed: boolean): number => {
    const shape = shapeOf(seen, closed);
    if (!shape) return 0;
    lay([shape.points], closed);
    return shape.d;
  };
  const trace = (points: V[], closed: boolean) => outline(points.map(look), closed);

  const stroke = (points: V[], colour: RGB, alpha: number, thick = 1, closed = false) => {
    const d = trace(points, closed);
    if (!d) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = rgb(colour, d);
    ctx.lineWidth = pen(d) * thick;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  /** Several lines of one colour that lie close together. */
  const strokeAll = (lines: V[][], colour: RGB, alpha: number, thick = 1) => {
    const shapes = lines.flatMap((l) => shapeOf(l.map(look), false) ?? []);
    if (!shapes.length) return;
    const d = shapes.reduce((t, s) => t + s.d, 0) / shapes.length;
    lay(shapes.map((s) => s.points), false);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = rgb(colour, d);
    ctx.lineWidth = pen(d) * thick;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const fill = (points: V[], colour: RGB, shade = 0, alpha = 1) => {
    if (!trace(points, true)) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = rgb(colour, 0, shade);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  /** Words in the scene, around `at`, made smaller if they are longer than `longest`. Each letter gets its own perspective. `along` and `down` say how the words lie. Returns half their length. */
  const letter = (text: string, at: V, along: V, down: V, size: number, colour: RGB, alpha = 1, longest = Infinity): number => {
    ctx.font = '600 100px "Space Grotesk", sans-serif';
    const places = lettering(ctx, text);
    const k = Math.min(size / 100, longest / places[text.length]);
    const half = (places[text.length] * k) / 2;
    if ((focal * k * 100) / Math.max(1, look(at)[2]) < UNREADABLE) return half;
    const to = (p: V, way: V, by: number): V => [p[0] + way[0] * by, p[1] + way[1] * by, p[2] + way[2] * by];
    ctx.globalAlpha = alpha;
    for (let i = 0; i < text.length; i++) {
      const u = places[i] * k - half;
      const p = to(at, along, u);
      const seen = look(p);
      if (seen[2] < 3) continue;
      const o = onScreen(seen);
      const room = (focal * size * 1.5) / seen[2];
      if (o[0] < -room || o[0] > width + room || o[1] < -room || o[1] > height + room) continue;
      // One small step along the line and one down show how this letter leans.
      const a = onScreen(look(to(p, along, 0.1)));
      const b = onScreen(look(to(p, down, 0.1)));
      const s = k * 10 * ratio;
      ctx.setTransform((a[0] - o[0]) * s, (a[1] - o[1]) * s, (b[0] - o[0]) * s, (b[1] - o[1]) * s, o[0] * ratio, o[1] * ratio);
      ctx.fillStyle = rgb(colour, seen[2]);
      ctx.fillText(text[i], 0, 0);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalAlpha = 1;
    return half;
  };
  /** Words lying on the page. */
  const write = (text: string, x: number, z: number, size: number, colour: RGB, alpha: number, turn = 0) =>
    letter(text, [x, 0, z], [Math.cos(turn), 0, Math.sin(turn)], [-Math.sin(turn), 0, Math.cos(turn)], size, colour, alpha);

  /** Is the outside of this face towards the camera? */
  const facing = (seen: V[]) => {
    const [a, b, e] = [seen[0], seen[1], seen[seen.length - 1]];
    const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [e[0] - a[0], e[1] - a[1], e[2] - a[2]]];
    return (u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * a[1] + (u[0] * v[1] - u[1] * v[0]) * a[2] > 1e-6;
  };
  /** Draws a model standing at a point, or placed by a function, grown to `up` of its height. `more` are extra marks for some of its faces. */
  const build = (model: Part[], at: V | ((p: V) => V), up = 1, more?: (face: Face) => Mark[]) => {
    const put = typeof at === 'function' ? at : placing(at, up);
    const { middle, reach } = reachOf(model);
    const heart = look(put(middle));
    let size = Infinity;
    if (heart[2] > reach + NEAR) {
      size = (focal * reach) / heart[2];
      const [[x, y], r] = [onScreen(heart), (focal * reach) / (heart[2] - reach) + 4];
      if (x + r < 0 || x - r > width || y + r < 0 || y - r > height) return;
    }
    const solidity = clamp(up * 5); // still a drawing on the page while it is almost flat
    const parts = model.map((part) => ({ part, d: look(put(part.at))[2] })).sort((a, b) => a.part.layer - b.part.layer || b.d - a.d);
    for (const { part, d: far } of parts) {
      const [edges, frames, lines]: Point[][][] = [[], [], []];
      const ink = () => {
        ctx.strokeStyle = rgb(pal.ink, far);
        for (const [shapes, closed, thick, alpha] of [[lines, false, 0.75, 0.45], [frames, true, 0.75, 1], [edges, true, 1, 1]] as const) {
          if (!shapes.length) continue;
          lay(shapes, closed);
          ctx.globalAlpha = alpha;
          ctx.lineWidth = pen(far) * thick;
          ctx.stroke();
          shapes.length = 0;
        }
        ctx.globalAlpha = 1;
      };
      // Where no face covers another, all of them are filled first, and then all their edges are drawn in one go.
      const together = isConvex(part);
      for (const face of part.faces) {
        const seen = face.p.map((p) => look(put(p)));
        if (!facing(seen)) continue;
        const shape = shapeOf(seen, true);
        if (!shape) continue;
        const paint = (points: Point[], d: number, colour: Paint) => {
          lay([points], true);
          ctx.globalAlpha = solidity;
          ctx.fillStyle = rgb(pal[colour], d, face.tone);
          ctx.fill();
          ctx.globalAlpha = 1;
        };
        paint(shape.points, shape.d, face.paint);
        edges.push(shape.points);
        for (const mark of more ? [...(face.on ?? []), ...more(face)] : face.on ?? []) {
          if (!mark.paint && size < TOO_FINE) continue;
          const m = shapeOf(mark.p.map((p) => look(put(p))), Boolean(mark.paint));
          if (!m) continue;
          if (mark.paint) paint(m.points, m.d, mark.paint);
          (mark.paint ? frames : lines).push(m.points);
        }
        if (!together) ink();
      }
      ink();
    }
  };
  /** The shadow of a box on the page, falling to the back right. */
  const shadow = (x0: number, x1: number, z0: number, z1: number, tall: number, up: number) => {
    const [sx, sz] = [tall * up * 0.55, -tall * up * 0.28];
    fill([[x0, 0, z1], [x1, 0, z1], [x1 + sx, 0, z1 + sz], [x1 + sx, 0, z0 + sz], [x0 + sx, 0, z0 + sz], [x0, 0, z0]], pal.shade, 0, 0.11 * up);
  };

  return { ctx, frame, pal, look, onScreen, rgb, pen, trace, stroke, strokeAll, fill, letter, write, build, shadow };
}
export type Tools = ReturnType<typeof tools>;

/** The ledger: a block of paper with rows, double red rules between the columns, and the road across it. `words` go under the road. */
export function drawPage({ pal, stroke, strokeAll, fill }: Tools, { x0, x1, z0, z1, thick, columns, road }: Page, words?: () => void) {
  fill([[x0 + 0.6, -thick, z1 + 1.1], [x1 + 1.2, -thick, z1 + 1.1], [x1 + 1.2, -thick, z0 + 0.6], [x0 + 0.6, -thick, z0 + 0.6]], pal.shade, 0, 0.09);
  for (const x of [x0, x1]) fill([[x, 0, z1], [x, 0, z0], [x, -thick, z0], [x, -thick, z1]], pal.paper, 0.1);
  fill([[x0, 0, z1], [x1, 0, z1], [x1, -thick, z1], [x0, -thick, z1]], pal.paper, 0.06);
  for (const y of [-0.15, -0.3, -thick]) stroke([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], pal.ink, y === -thick ? 0.8 : 0.3, 0.7);

  const top: V[] = [[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]];
  fill(top, pal.paper);
  for (let z = z0 + 1.5; z < z1; z += 1) stroke([[x0, 0, z], [x1, 0, z]], pal.slate, 0.2, 0.7);
  for (const x of columns) for (const gap of [0, 0.16]) stroke([[x + gap, 0, z0], [x + gap, 0, z1]], pal.red, 0.45, 0.7);
  stroke(top, pal.ink, 0.8, 1, true);
  words?.();

  const middle = (road[0] + road[1]) / 2;
  for (const z of road) stroke([[x0, 0, z], [x1, 0, z]], pal.ink, 0.75, 0.9);
  const dashes: V[][] = [];
  for (let x = x0 + 0.4; x < x1; x += 1.6) dashes.push([[x, 0, middle], [Math.min(x + 0.8, x1), 0, middle]]);
  for (let i = 0; i < dashes.length; i += 6) strokeAll(dashes.slice(i, i + 6), pal.ink, 0.4, 0.9);
}

/** A rubber stamp on the page. `land` goes from 0 (in the air) to 1 (pressed down). */
export function drawStamp({ pal, stroke, write }: Tools, text: string, x: number, z: number, paint: Paint, land: number) {
  if (land <= 0) return;
  const size = 0.95 * mix(1.7, 1, land);
  const turn = -0.12;
  const half = write(text, x, z, size, pal[paint], land * 0.9, turn);
  const [tx, tz] = [Math.cos(turn), Math.sin(turn)];
  const corner = (u: number, v: number): V => [x + tx * u - tz * v, 0, z + tz * u + tx * v];
  for (const [pad, thick] of [[0.42, 2.6], [0.26, 0.9]]) {
    const [side, up, down] = [half + pad, -size * 0.7 - pad, pad];
    stroke([corner(-side, up), corner(side, up), corner(side, down), corner(-side, down)], pal[paint], land * 0.9, thick, true);
  }
}

/** `rolled` is how far the vehicle has driven, `put` says where it stands. */
export function drawWheels({ ctx, pal, rgb, pen, trace, stroke }: Tools, put: (p: V) => V, rolled: number) {
  const { radius, z } = WHEELS;
  for (const offset of WHEELS.at) {
    const rim = (angle: number, r: number): V => put([offset + Math.cos(angle) * r, radius + Math.sin(angle) * r, z]);
    const d = trace(Array.from({ length: 20 }, (_, i) => rim((i / 20) * 2 * Math.PI, radius)), true);
    if (!d) continue;
    ctx.fillStyle = rgb(pal.wall, d);
    ctx.fill();
    ctx.strokeStyle = rgb(pal.ink, d);
    ctx.lineWidth = pen(d) * 2.4;
    ctx.stroke();
    const turned = -rolled / radius;
    for (const a of [turned, turned + Math.PI / 2]) stroke([rim(a, 0.24), rim(a + Math.PI, 0.24)], pal.ink, 1, 0.9);
  }
}

/** The goods and the two vehicles. Vehicles are always nearer to us than the buildings, so they come after them. */
function drawTraffic(tool: Tools, t: number) {
  const { look, build, shadow } = tool;
  const now = sceneAt(t);
  const far = (v: V) => look(v)[2];
  const vehicles = [
    { x: now.truck, model: TRUCK, up: between(t, 0.55, 0.85) },
    { x: now.van, model: VAN, up: between(t, 1.45, 1.75) },
  ].sort((a, b) => far([b.x, 0, 1]) - far([a.x, 0, 1]));
  const boxes = [...now.goods].sort((a, b) => a[1] - b[1] || far(b) - far(a));
  const carriedBy = (x: number) => (v: V) => v[2] >= 0 && Math.abs(v[0] - x + 1) < 2;
  const put = (test: (v: V) => boolean) => boxes.filter(test).forEach((v) => build(carton, v));

  if (t > 0.57) put((v) => v[2] < 0); // on the ground, in front of a building
  for (const { x, model, up } of vehicles) {
    if (up < 0.02) continue;
    shadow(x - 2.3, x + 2.35, 0.6, 2.05, 1.4, up);
    build(model, [x, 0, 0], up);
    drawWheels(tool, placing([x, 0, 0], up), x);
    put(carriedBy(x));
  }
  put((v) => v[2] >= 0 && !vehicles.some(({ x }) => carriedBy(x)(v))); // in the air
  if (now.coin) drawCoin(tool, now.coin.at, now.coin.size);
}

function drawCoin({ ctx, frame, pal, look, onScreen, rgb, pen }: Tools, at: V, size: number) {
  const seen = look(at);
  const [x, y] = onScreen(seen);
  const r = ((frame.focal * 0.62) / seen[2]) * size;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = rgb(pal.green, seen[2]);
  ctx.fill();
  ctx.strokeStyle = rgb(pal.ink, seen[2]);
  ctx.lineWidth = pen(seen[2]) * 1.2;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${r * 1.25}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('₹', x, y + r * 0.44);
  ctx.textAlign = 'start';
}

/** Lets the scene fade out behind the words: on the left of a wide screen, at the bottom of a phone. */
function drawVeil({ ctx, frame: { width, height }, pal }: Tools, strength: number) {
  if (strength <= 0) return;
  const edge = Math.max(32, (width - 1116) / 2) + Math.min(360, width * 0.4) - 10; // where the words end, see .journey-step
  const veil = isTall(width, height) ? ctx.createLinearGradient(0, height * 0.72, 0, height * 0.58) : ctx.createLinearGradient(edge, 0, edge + 130, 0);
  veil.addColorStop(0, `rgba(${pal.air.join()},${strength})`);
  veil.addColorStop(1, `rgba(${pal.air.join()},0)`);
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, width, height);
}

export function drawRoad(ctx: CanvasRenderingContext2D, frame: Frame, camera: Camera, t: number, pal: Palette): void {
  ctx.setTransform(frame.ratio, 0, 0, frame.ratio, 0, 0);
  ctx.clearRect(0, 0, frame.width, frame.height);
  ctx.lineJoin = ctx.lineCap = 'round';
  const tool = tools(ctx, frame, camera, pal);
  const { built, shutter: open } = sceneAt(t);

  drawPage(tool, PAGE, () => PLACES.forEach((p) => tool.write(p.book, p.x, PAGE.z0 + 1.3, 0.85, pal.ink, 0.55)));
  PLACES.forEach((p, i) => {
    tool.write(p.name, p.x, 3.95, 1.05, pal.ink, 1);
    drawStamp(tool, p.stamp, p.x + 0.4, 5.95, p.paint, clamp((t - p.at) / 0.05));
    tool.shadow(p.from, p.from + p.size[0], -1 - p.size[1], -1, p.size[2], built[i]);
  });
  PLACES.map((p, i) => ({ p, i, d: tool.look([p.x, 0, -3])[2] }))
    .filter(({ d }) => d > 2)
    .sort((a, b) => b.d - a.d)
    .forEach(({ p, i }) => tool.build(BUILDINGS[i], [p.from, 0, 0], Math.max(0.0001, built[i]), (face) => (face === DOOR_WALL ? shutter(open) : [])));
  if (t > 0.3) drawTraffic(tool, t);
  drawVeil(tool, between(t, 0.35, 0.85) - between(t, 4.15, 4.6));
}
