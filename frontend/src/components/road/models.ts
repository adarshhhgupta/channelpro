/**
 * The shapes on the homepage's 3D road, made of flat faces: four buildings, two vehicles and a carton.
 * Nothing is drawn here; draw.ts does that.
 */

/** x runs along the road, y is up, z comes towards the viewer. */
export type V = [x: number, y: number, z: number];
export type Paint = 'wall' | 'roof' | 'ink' | 'gold' | 'green' | 'slate' | 'glass';

/** Something drawn on a face: a window, a door, or just a line. */
export interface Mark {
  p: V[];
  paint?: Paint;
}
export interface Face {
  p: V[];
  paint: Paint;
  on?: Mark[];
  /** How much darker than its paint, from 0 (faces the light) up. */
  tone: number;
}
export interface Part {
  faces: Face[];
  /** Its middle: parts of the same layer are painted far to near. */
  at: V;
  layer: number;
}
type Side = Omit<Face, 'tone'>;

/* ---------- Building blocks ---------- */

const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normal = ([a, b, c]: V[]): V => {
  const [u, v] = [minus(b, a), minus(c, a)];
  const n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
const middle = (p: V[]): V => [0, 1, 2].map((i) => p.reduce((t, q) => t + q[i], 0) / p.length) as V;

/** A solid. Every face is turned to look outwards, and shaded by how much light it gets from the front left. */
function solid(layer: number, sides: Side[]): Part {
  const at = middle(sides.flatMap((s) => s.p));
  const faces = sides.map((s) => {
    const out = minus(middle(s.p), at);
    let n = normal(s.p);
    let p = s.p;
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) {
      p = [...p].reverse();
      n = [-n[0], -n[1], -n[2]];
    }
    return { ...s, p, tone: 0.17 * (1 - (-0.35 * n[0] + 0.85 * n[1] + 0.4 * n[2])) };
  });
  return { faces, at, layer };
}

/** A shape on the front, pulled back into depth. `sides` paints the edges, in the order of the points. The front comes last: it is always the nearest. */
export function prism(layer: number, paint: Paint, shape: [number, number][], back: number, front: number, on?: Mark[], sides: Partial<Record<number, { paint?: Paint; on?: Mark[] }>> = {}): Part {
  return solid(layer, [
    ...shape.map((a, i): Side => {
      const b = shape[(i + 1) % shape.length];
      return { paint: sides[i]?.paint ?? paint, on: sides[i]?.on, p: [[...a, back], [...b, back], [...b, front], [...a, front]] };
    }),
    { paint, on, p: shape.map(([x, y]) => [x, y, front]) },
  ]);
}
export const box = (layer: number, paint: Paint, [x0, y0, z0]: V, [x1, y1, z1]: V, on?: Mark[], left?: Mark[]): Part =>
  prism(layer, paint, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, on, { 3: { on: left } });

const round = (n: number, x: number, z: number, r: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * Math.PI), z + r * Math.sin((i / n) * 2 * Math.PI)]);
export function post(layer: number, paint: Paint, x: number, z: number, r: number, y0: number, y1: number): Part {
  const ring = round(10, x, z, r);
  return solid(layer, [
    { paint, p: ring.map(([a, b]) => [a, y1, b]) },
    ...ring.map(([a, b], i): Side => {
      const [c, d] = ring[(i + 1) % ring.length];
      return { paint, p: [[a, y0, b], [c, y0, d], [c, y1, d], [a, y1, b]] };
    }),
  ]);
}

export const pane = (z: number, paint: Paint, x0: number, y0: number, x1: number, y1: number): Mark => ({ paint, p: [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] });
export const line = (...p: V[]): Mark => ({ p });
const disc = (z: number, paint: Paint, x: number, y: number, r: number): Mark => ({ paint, p: round(18, x, y, r).map(([a, b]) => [a, b, z]) });
const steps = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));

/* ---------- The four places. The front wall of each stands at z = -1 ---------- */

const factory: Part[] = [
  post(0, 'wall', 5, -4, 0.38, 0, 5.3),
  post(1, 'gold', 5, -4, 0.44, 4.5, 4.85),
  box(2, 'wall', [0, 0, -5], [6, 2.2, -1], [pane(-1, 'ink', 0.55, 0, 2.05, 1.55), ...[2.75, 3.75, 4.75].map((x) => pane(-1, 'gold', x, 0.75, x + 0.7, 1.4))], [
    line([0, 1.5, -1.6], [0, 1.5, -4.4]),
    line([0, 0.8, -1.6], [0, 0.8, -4.4]),
  ]),
  ...[0, 2, 4].map((x) => prism(3, 'wall', [[x, 2.2], [x + 2, 2.2], [x, 3.5]], -5, -1, undefined, {
    1: { paint: 'roof' },
    2: { paint: 'glass', on: [-2, -3, -4].map((z) => line([x, 2.2, z], [x, 3.5, z])) },
  })),
];

const DOOR = { left: 2, right: 5, top: 2 };
const godown: Part[] = [
  prism(0, 'wall', [[0, 0], [7, 0], [7, 2.6], [3.5, 4.1], [0, 2.6]], -6, -1, [
    pane(-1, 'ink', DOOR.left, 0, DOOR.right, DOOR.top),
    pane(-1, 'glass', 0.6, 1.35, 1.4, 1.95),
    pane(-1, 'glass', 5.6, 1.35, 6.4, 1.95),
  ]),
  prism(1, 'roof', [[-0.45, 2.32], [3.5, 4.02], [7.45, 2.32], [7.45, 2.56], [3.5, 4.3], [-0.45, 2.56]], -6.3, -0.6, undefined, {
    3: { on: steps(6, -5.6, -1.4).map((z) => line([3.5, 4.3, z], [7.45, 2.56, z])) },
    4: { on: steps(6, -5.6, -1.4).map((z) => line([3.5, 4.3, z], [-0.45, 2.56, z])) },
  }),
];
/** The wall that has the roller shutter. */
export const DOOR_WALL = godown[0].faces[godown[0].faces.length - 1];
/** The shutter itself: `open` from 0 to 1. */
export const shutter = (open: number): Mark[] => {
  const foot = DOOR.top * open;
  return [pane(-1, 'wall', DOOR.left, foot, DOOR.right, DOOR.top), ...[0.35, 0.7, 1.05, 1.4, 1.7].map((h) => foot + (DOOR.top - foot) * (h / 2)).map((y) => line([DOOR.left, y, -1], [DOOR.right, y, -1]))];
};

const STRIPES = 8;
const shop: Part[] = [
  box(0, 'wall', [0, 0, -4.4], [4.4, 3, -1], [pane(-1, 'ink', 0.3, 1, 2.85, 2.3), pane(-1, 'glass', 3.2, 0, 4.1, 2.1)]),
  box(1, 'ink', [0.35, 3, -1.45], [4.05, 3.8, -1.1]),
  box(2, 'wall', [0.25, 0, -1], [2.9, 1, -0.4]),
  box(3, 'gold', [0.5, 1, -0.9], [0.85, 1.55, -0.55]),
  box(3, 'green', [1.15, 1, -0.9], [1.5, 1.65, -0.55]),
  box(3, 'slate', [1.8, 1, -0.9], [2.15, 1.5, -0.55]),
  ...Array.from({ length: STRIPES }, (_, i) => {
    const [a, b] = [-0.2 + (4.8 / STRIPES) * i, -0.2 + (4.8 / STRIPES) * (i + 1)];
    const paint: Paint = i % 2 ? 'wall' : 'gold';
    const hem = round(16, (a + b) / 2, 2.02, (b - a) / 2).slice(8, 17).map(([x, y]): V => [x, y, 0.25]);
    return solid(4, [
      { paint, p: [[a, 2.85, -1], [b, 2.85, -1], [b, 2.2, 0.25], [a, 2.2, 0.25]] },
      { paint, p: [[b, 2.2, 0.25], [a, 2.2, 0.25], ...hem, [b, 2.02, 0.25]] },
      { paint, p: [[a, 2.85, -1], [a, 2.2, 0.25], [a, 2.2, -1]] },
      { paint, p: [[b, 2.85, -1], [b, 2.2, 0.25], [b, 2.2, -1]] },
      { paint, p: [[a, 2.2, -1], [b, 2.2, -1], [b, 1.8, -1], [a, 1.8, -1]] },
    ]);
  }),
];

const bank: Part[] = [
  box(0, 'wall', [-0.6, 0, -5.6], [6.6, 0.3, 0]),
  box(1, 'wall', [-0.3, 0.3, -5.4], [6.3, 0.6, -0.4]),
  box(2, 'wall', [0.5, 0.6, -5.1], [5.5, 3.3, -2.1], [pane(-2.1, 'ink', 2.35, 0.6, 3.65, 2.7)]),
  ...[0.45, 1.72, 3, 4.28, 5.55].map((x) => post(3, 'wall', x, -1, 0.27, 0.6, 3.3)),
  box(4, 'wall', [0, 3.3, -5.2], [6, 3.8, -0.6]),
  prism(5, 'wall', [[-0.3, 3.8], [6.3, 3.8], [3, 5.4]], -5.4, -0.5, [disc(-0.5, 'gold', 3, 4.42, 0.4)], { 1: { paint: 'roof' }, 2: { paint: 'roof' } }),
];

/** Manufacturer, godown, shop, bank: the order of the road. */
export const BUILDINGS = [factory, godown, shop, bank];

const vehicle = (cab: Paint): Part[] => [
  box(0, 'ink', [-2.3, 0.42, 0.65], [2.35, 0.62, 2]),
  box(1, 'wall', [-2.3, 0.62, 0.6], [0.3, 1.2, 2.05], [-1.65, -1, -0.35].map((x) => line([x, 0.62, 2.05], [x, 1.2, 2.05]))),
  prism(1, cab, [[0.55, 0.62], [2.35, 0.62], [2.35, 1.2], [2, 1.35], [1.5, 2.3], [0.55, 2.3]], 0.65, 2, [{ paint: 'glass', p: [[0.8, 1.35, 2], [1.75, 1.35, 2], [1.36, 2.08, 2], [0.8, 2.08, 2]] }], { 3: { paint: 'glass' } }),
];
/** The manufacturer's truck and Ravi's van. The middle of the chassis is at x = 0. */
export const TRUCK = vehicle('slate');
export const VAN = vehicle('gold');
export const WHEELS = { at: [-1.35, 1.35], radius: 0.44, z: 2.12 };

export const CARTON = 0.62;
export const carton: Part[] = [box(0, 'gold', [0, 0, 0], [CARTON, CARTON, CARTON], [line([0, 0.42, CARTON], [CARTON, 0.42, CARTON]), line([CARTON / 2, 0.42, CARTON], [CARTON / 2, CARTON, CARTON])])];
