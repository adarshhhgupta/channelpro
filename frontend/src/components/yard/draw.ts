import { drawPage, drawWheels, type Frame, type Palette, placing, tools, type Tools } from '../road/draw';
import { BUILDINGS, CARTON, carton, TRUCK, type V, VAN } from '../road/models';
import { type Camera, mix } from '../road/story';
import { BOOM_AT, DESK_AT, onShelf, PAGE, PLATFORM_AT, plotOf, RACK_Z, type RackInfo, ROAD, SHOP_AT, type Step } from './board';
import { CRATE, crate, DESK, GATE_POST, GODOWN, GODOWN_BACK, GODOWN_SIDE, PLATFORM, RACK, RACK_BACK, RACK_FRONT, RACK_SIGN, RUBBER_STAMP, SHELF, SIGN, slip, SLIP_LINES, STAMP_MARK } from './models';
import type { Thing, Yard } from './motion';

/** Draws one moment of the yard. Far things come first, so that nearer ones cover them. */

export interface Look {
  racks: RackInfo[];
  /** What the pointer is on, and what is chosen in the panel beside the picture. */
  hot: string | null;
  chosen: string | null;
  /** Crates that go with the next van. */
  picked: string[];
  /** Boxes that would come if the order in the panel were sent. */
  ghost: { product: string; more: number } | null;
  /** Vans that would take the crate that is being dragged. */
  open: string[];
  /** What a new owner has not built yet: empty plots, the next one marked. */
  missing: Step[];
}
/** Where something that can be pressed is on the screen. */
export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

const SHOP = BUILDINGS[2];
const [WALL_LEFT, WALL_RIGHT] = [GODOWN_SIDE(GODOWN.x0), GODOWN_SIDE(GODOWN.x1 - 0.2)];
const STAMP_MODEL = RUBBER_STAMP('green');
/** The bed and the cab apart, because the load may be in front of the cab or behind it. */
const HALVES = { truck: [TRUCK.slice(0, 2), TRUCK.slice(2)], van: [VAN.slice(0, 2), VAN.slice(2)] };
const LEDGER = { ...PAGE, columns: [-24.6, GODOWN.x0 - 0.5, GODOWN.x1 + 0.35, SHOP_AT - 1.2, 31.8], road: [ROAD.from, ROAD.to] as const };
const NAMES = [['Gate', -12.4], ['Godown', 0], ['Loading bay', 13.4], ['Shop', 28.4]] as const;
const VEHICLE: [V, V] = [[-2.3, 0, 0.65], [2.35, 2.3, 2.05]];
/** From this line on, things are in front of the godown. */
const ON_THE_ROAD = 1.3;

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const square = ([x0, y, z0]: V, [x1, , z1]: V): V[] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];

export function drawYard(ctx: CanvasRenderingContext2D, frame: Frame, camera: Camera, pal: Palette, yard: Yard, { racks, hot, chosen, picked, ghost, open, missing }: Look): Map<string, Place> {
  ctx.setTransform(frame.ratio, 0, 0, frame.ratio, 0, 0);
  ctx.clearRect(0, 0, frame.width, frame.height);
  ctx.lineJoin = ctx.lineCap = 'round';
  const tool = tools(ctx, frame, camera, pal);
  const { build, look, onScreen, stroke, fill, shadow, write } = tool;
  const far = (v: V) => look(v)[2];
  const all = [...yard.things.values()];
  const [godown, gateway, shopUp] = [yard.risen(0, 'godown'), yard.risen(BOOM_AT, 'gate'), yard.risen(SHOP_AT, 'shop')];
  const height = (t: Thing) => Math.max(0.0001, t.up * yard.risen(t.at[0]));

  /** The gold frame around what the pointer is on or what is chosen. */
  const frameOf = (key: string, a: V, b: V) => {
    const strong = key === hot || key === chosen || picked.includes(key);
    if (!strong && !open.includes(key)) return;
    fill(square(a, b), pal.gold, 0, strong ? 0.24 : 0.1);
    stroke(square(a, b), pal.gold, strong ? 1 : 0.6, strong ? 3.4 : 1.8, true);
  };
  const crateAt = (t: Thing) => {
    frameOf(t.key, add(t.at, [-0.14, 0.01, -0.14]), add(t.at, [CRATE + 0.14, 0, CRATE + 0.14]));
    drawCrate(tool, t.label, placing(t.key === hot ? add(t.at, [0, 0.12, 0]) : t.at, height(t)), height(t));
  };

  /* The page and everything that is painted on it */
  drawPage(tool, LEDGER);
  if (godown) fill(square([GODOWN.x0, 0.01, GODOWN.z0], [GODOWN.x1, 0, GODOWN.z1]), pal.roof, 0.03, godown);
  if (gateway) for (const x of [-9.3, -14.7]) stroke([[x, 0.01, 0.7], [x, 0.01, 2.4]], pal.ink, 0.45, 1.6);
  if (godown) for (const n of [0, 1, 2, 3]) stroke([[12.75, 0.01, -6.4 + n * 2.9], [17.9, 0.01, -6.4 + n * 2.9]], pal.ink, 0.35, 1.2);
  for (const [name, x] of NAMES) write(name, x, 6.4, 1.15, pal.ink, 1);
  // What is not there yet is only marked out on the page
  missing.forEach((step, i) => {
    for (const [a, b] of plotOf(step, racks)) {
      const plot = square([a[0], 0.01, a[2]], [b[0], 0, b[2]]);
      const strong = i === 0 || hot === `plot:${step}`;
      if (strong) fill(plot, pal.gold, 0, hot === `plot:${step}` ? 0.3 : 0.16);
      ctx.setLineDash([7, 6]);
      stroke(plot, strong ? pal.gold : pal.ink, strong ? 1 : 0.5, strong ? 2.6 : 1.6, true);
      ctx.setLineDash([]);
    }
  });

  if (godown) build(GODOWN_BACK, [0, 0, 0], godown);

  /* Three areas, side by side: before, in and behind the godown. The one with the camera is the nearest. */
  const standing = all.filter((t) => !t.flying && !t.rides);
  const onRoad = (t: Thing) => (t.kind === 'truck' || t.kind === 'van') && t.at[2] > ON_THE_ROAD;
  const area = (list: { at: V; draw: () => void }[]) => list.map((o) => ({ ...o, d: far(o.at) })).sort((a, b) => b.d - a.d).forEach((o) => o.draw());
  const vehicle = (t: Thing) => ({ at: add(t.at, [0, 1, 1.3]), draw: () => drawVehicle(tool, t, all.filter((r) => r.rides === t.key), height(t), () => frameOf(t.key, add(t.at, [-2.5, 0.01, 0.45]), add(t.at, [2.55, 0, 2.25]))) });

  const gate = () => {
    area([
      ...standing.filter((t) => t.kind === 'truck' && !onRoad(t)).map(vehicle),
      { at: [BOOM_AT, 0.5, 1.5], draw: () => gateway > 0 && drawBoom(tool, yard.boom, gateway) },
    ]);
  };
  const inside = () => {
    area([
      ...racks.map((info) => ({ at: [info.x + 1.15, 1.5, RACK_Z + 0.5] as V, draw: () => {
        frameOf(`rack:${info.product.id}`, [info.x - 0.25, 0.02, RACK_Z - 0.1], [info.x + RACK.width + 0.25, 0, RACK_Z + RACK.depth + 0.45]);
        drawRack(tool, info, standing.filter((t) => t.kind === 'carton' && t.key.startsWith(`carton:${info.product.id}:`)), Math.max(0.0001, yard.risen(info.x, `rack:${info.product.id}`)), ghost);
      } })),
      { at: add(DESK_AT, [1.6, 0.5, 0.7]), draw: () => drawDesk(tool, standing.filter((t) => t.kind === 'slip' || (t.kind === 'crate' && t.up < 0.2)), yard, () => frameOf('desk', add(DESK_AT, [-0.3, 0.02, -0.3]), add(DESK_AT, [3.5, 0, 1.8]))) },
    ]);
  };
  const bay = () => {
    if (godown) build(PLATFORM, PLATFORM_AT, godown);
    if (shopUp) shadow(SHOP_AT, SHOP_AT + 4.4, -4.4, -1, 3.2, shopUp);
    area([
      ...standing.filter((t) => t.kind === 'van' && !onRoad(t)).map(vehicle),
      ...standing.filter((t) => t.kind === 'crate' && t.up >= 0.2).map((t) => ({ at: add(t.at, [0.5, 0.4, 0.5]), draw: () => crateAt(t) })),
      { at: [SHOP_AT + 2.2, 1.5, -2.7], draw: () => shopUp > 0 && build(SHOP, [SHOP_AT, 0, 0], shopUp) },
    ]);
  };
  const eye = camera.x - camera.dist * Math.sin(camera.yaw) * Math.cos(camera.pitch);
  const left = [gate, () => godown > 0 && build(WALL_LEFT, [0, 0, 0], godown)];
  const right = [bay, () => godown > 0 && build(WALL_RIGHT, [0, 0, 0], godown)];
  const order = eye < GODOWN.x0 ? [...right, inside, left[1], left[0]] : eye > GODOWN.x1 ? [...left, inside, right[1], right[0]] : [...left, ...right, inside];
  order.forEach((draw) => draw());

  area(standing.filter(onRoad).map(vehicle));

  /* In the air: nearest to us */
  area(
    all.filter((t) => t.flying).map((t) => ({
      at: t.at,
      draw: () => {
        if (t.kind === 'carton') build(carton, t.at, Math.max(0.05, t.up));
        else if (t.kind === 'slip' || t.up < 0.06) drawSlip(tool, t);
        else drawCrate(tool, t.label, placing(t.at, t.up), t.up);
      },
    })),
  );

  /* What can be pressed */
  const places = new Map<string, Place>();
  const press = (key: string, a: V, b: V, put: (p: V) => V = (p) => p) => {
    const seen = [a[0], b[0]].flatMap((x) => [a[1], b[1]].flatMap((y) => [a[2], b[2]].map((z) => onScreen(look(put([x, y, z]))))));
    const [xs, ys] = [seen.map((p) => p[0]), seen.map((p) => p[1])];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    places.set(key, { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y });
  };
  for (const step of missing) {
    const plots = plotOf(step, racks);
    if (plots.length) press(`plot:${step}`, plots[0][0], add(plots[plots.length - 1][1], [0, step === 'stock' ? SIGN.y : 0, 0]));
  }
  for (const { x, product } of racks) press(`rack:${product.id}`, [x, 0, RACK_Z], [x + RACK.width, SIGN.y + SIGN.tall / 2, RACK_Z + RACK.depth]);
  press('desk', DESK_AT, add(DESK_AT, [3.2, 1, 1.5]));
  press('stamp', add(DESK_AT, [2.4, 0.9, 0.6]), add(DESK_AT, [2.9, 1.6, 1.1]));
  if (shopUp) press('shop', [SHOP_AT, 0, -4.4], [SHOP_AT + 4.4, 3.8, 0.2]);
  for (const t of all) {
    if (t.kind === 'truck' || t.kind === 'van') press(t.key, ...VEHICLE, placing(t.at, 1, t.turn));
    else if (t.kind === 'crate' && !t.rides) press(t.key, t.at, add(t.at, [CRATE, 0.85, CRATE]));
  }
  return places;
}

/** A crate with the shop's code on its label. */
function drawCrate({ build, letter, pal }: Tools, label: string | undefined, put: (p: V) => V, up: number) {
  build(crate, put, up);
  if (!label || up < 0.6) return;
  const [o, a, b] = [put([CRATE / 2, 0.325, CRATE]), put([CRATE / 2 + 1, 0.325, CRATE]), put([CRATE / 2, -0.675, CRATE])];
  const way = (p: V): V => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  letter(label, o, way(a), way(b), 0.3, pal.ink);
}

function drawRack({ build, letter, stroke, fill, pal, look }: Tools, info: RackInfo, boxes: Thing[], up: number, ghost: Look['ghost']) {
  build(RACK_BACK, [info.x, 0, RACK_Z], up);
  const more = ghost?.product === info.product.id ? ghost.more : 0;
  for (let level = 0; level < RACK.levels; level++) {
    build(SHELF, [info.x, level * RACK.step * up, RACK_Z], up);
    boxes
      .filter((b) => Math.round((b.at[1] - 0.09) / RACK.step) === level)
      .sort((a, b) => look(b.at)[2] - look(a.at)[2])
      .forEach((b) => build(carton, [b.at[0], b.at[1] * up, b.at[2]], up * b.up));
    for (let n = Math.max(info.shown, level * RACK.across); n < Math.min(info.shown + more, (level + 1) * RACK.across); n++) {
      const [x, y, z] = onShelf(info.x, n);
      const front: V[] = [[x, y, z + CARTON], [x + CARTON, y, z + CARTON], [x + CARTON, y + CARTON, z + CARTON], [x, y + CARTON, z + CARTON]];
      fill(front, pal.gold, 0, 0.3);
      stroke(front, pal.gold, 1, 1.3, true);
    }
  }
  build(RACK_FRONT, [info.x, 0, RACK_Z], up);
  build(RACK_SIGN, [info.x, 0, RACK_Z], up);
  if (up > 0.9) letter(shortName(info.product.name), [info.x + RACK.width / 2, SIGN.y - 0.1, RACK_Z + RACK.depth + 0.07], [1, 0, 0], [0, -1, 0], 0.3, pal.ink, 1, 2.1);
  // The level at which more has to be ordered
  const z = RACK_Z + RACK.depth + 0.02;
  if (up > 0.9) stroke([[info.x - 0.14, info.mark, z], [info.x + RACK.width + 0.14, info.mark, z]], pal.red, info.low ? 1 : 0.7, info.low ? 3.4 : 2);
}

/** Without the size, so that it fits on the rack's sign. */
const shortName = (name: string) => name.replace(/\s+[\d.]+\s*(kg|g|l|ml|pcs?|units?)?\b.*$/i, '').split(' ').slice(0, 2).join(' ');

function drawVehicle(tool: Tools, t: Thing, riders: Thing[], up: number, framed: () => void) {
  const { build, letter, look, pal, shadow } = tool;
  const [bed, front] = HALVES[t.kind === 'truck' ? 'truck' : 'van'];
  const put = placing(t.at, up, t.turn);
  if (Math.abs(t.turn) < 0.25) shadow(t.at[0] - 2.3, t.at[0] + 2.35, t.at[2] + 0.6, t.at[2] + 2.05, 1.4, up);
  framed();
  build(bed, put, up);
  drawWheels(tool, put, t.rolled);
  // What lies on the bed is painted before the cab when it is behind it, and after it when it is in front.
  const cab = look(put([1.45, 1.2, 1.3]))[2];
  const cargo = [
    ...Array.from({ length: t.load }, (_, n) => ({ part: carton, at: [-2.05 + n * (CARTON + 0.06), 1.2, 1] as V, label: undefined as string | undefined })),
    ...riders.map((r) => ({ part: r.kind === 'carton' ? carton : crate, at: r.seat, label: r.label })),
  ].map((c) => ({ ...c, d: look(put(add(c.at, [0.4, 0, 0.3])))[2] }));
  cargo.sort((a, b) => a.at[1] - b.at[1] || b.d - a.d);
  const load = (list: typeof cargo) => list.forEach((c) => (c.part === crate ? drawCrate(tool, c.label, (p) => put(add(p, c.at)), up) : build(c.part, (p) => put(add(p, c.at)), up)));
  load(cargo.filter((c) => c.d >= cab));
  build(front, put, up);
  load(cargo.filter((c) => c.d < cab));
  if (t.label && up > 0.9) letter(t.label, put([-0.34, 0.78, 2.06]), [Math.cos(t.turn), 0, Math.sin(t.turn)], [0, -1, 0], 0.42, pal.ink, 1, 1.05);
}

function drawSlip({ build, letter, stroke, pal }: Tools, { at, label, stamped }: Thing) {
  build(slip, at);
  if (label) letter(label, add(at, [0.29, 0.04, 0.36]), [1, 0, 0], [0, 0, 1], 0.27, pal.ink);
  for (const l of SLIP_LINES) stroke(l.map((p) => add(p, at)), pal.ink, 0.5, 0.8);
  if (stamped) stroke(STAMP_MARK.map((p) => add(p, at)), pal.green, 1, 2.6, true);
}

function drawDesk(tool: Tools, slips: Thing[], yard: Yard, framed: () => void) {
  const up = Math.max(0.0001, yard.risen(DESK_AT[0]));
  framed();
  tool.build(DESK, DESK_AT, up);
  if (up > 0.9) [...slips].sort((a, b) => a.at[1] - b.at[1]).forEach((s) => drawSlip(tool, s));
  const rest = add(DESK_AT, [2.65, 0.92, 0.85]);
  const { on, over, lift } = yard.stamp;
  tool.build(STAMP_MODEL, [mix(rest[0], on[0], over), mix(rest[1] * up, on[1], over) + lift * 1.15, mix(rest[2], on[2], over)], up);
}

/** The barrier at the gate, lifted while a truck leaves. */
function drawBoom({ build, stroke, pal }: Tools, open: number, up: number) {
  const [x, z] = [BOOM_AT, 0.6];
  build(GATE_POST, [x, 0, z], up);
  const angle = open * 1.35;
  const point = (r: number): V => [x, (0.95 + Math.sin(angle) * r) * up, z + Math.cos(angle) * r];
  stroke([point(0), point(2)], pal.ink, 1, 6.5);
  for (let i = 0; i < 5; i++) stroke([point(0.08 + i * 0.4), point(0.28 + i * 0.4)], i % 2 ? pal.wall : pal.red, 1, 4.4);
}

