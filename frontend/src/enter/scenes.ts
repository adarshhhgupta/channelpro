import { drawPage, drawStamp, drawWheels, type Page, type Palette, placing, tools, type Tools } from '../components/road/draw';
import { box, BUILDINGS, carton, CARTON, DOOR_WALL, line, pane, type Part, post, shutter, TRUCK, type V, VAN } from '../components/road/models';
import { between, type Camera, clamp, mix } from '../components/road/story';
import type { Scene, Size } from './Stage';

/**
 * The two pictures at the door of ChannelPro. Logging in is a truck at the closed gate of a godown at night.
 * Starting a free trial is an empty page in the morning, on which your own godown goes up while you fill in the form.
 */

const rad = Math.PI / 180;
const GODOWN = BUILDINGS[1];
const SHOP = BUILDINGS[2];
/** The board over the godown's door, with the name of the business. */
const BOARD: Part[] = [box(0, 'wall', [0.95, 2.18, -0.98], [6.05, 2.86, -0.86])];

/** Moves a value towards its goal, quickly at first. Says whether it is still on its way. */
const ease = (now: number, goal: number, dt: number, pace: number): [number, boolean] => {
  const next = goal + (now - goal) * Math.exp(-dt * pace);
  return Math.abs(goal - next) < 0.002 ? [goal, false] : [next, true];
};
const begin = (ctx: CanvasRenderingContext2D, size: Size, camera: Camera, cx: number, cy: number, focal: number, pal: Palette): Tools => {
  ctx.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.lineJoin = ctx.lineCap = 'round';
  return tools(ctx, { ...size, cx, cy, focal }, camera, pal);
};
/** Far things first, so that nearer ones cover them. */
const inOrder = (tool: Tools, things: { at: V; draw: () => void }[]) =>
  things.map((t) => ({ ...t, d: tool.look(t.at)[2] })).sort((a, b) => b.d - a.d).forEach((t) => t.draw());

function drawBarrier({ build, stroke, pal }: Tools, x: number, open: number, up = 1) {
  build(BARRIER_POST, [x, 0, -0.05], up);
  const angle = open * 1.35;
  const point = (r: number): V => [x, (0.98 + Math.sin(angle) * r) * up, 0.05 + Math.cos(angle) * r];
  stroke([point(0), point(3)], pal.ink, 1, 6.5);
  const white = pal === NIGHT ? pal.ink : pal.wall;
  for (let i = 0; i < 7; i++) stroke([point(0.1 + i * 0.42), point(0.32 + i * 0.42)], i % 2 ? white : pal.red, 1, 4.4);
}
const BARRIER_POST: Part[] = [box(0, 'slate', [-0.17, 0, -0.32], [0.17, 1.2, 0.02])];

function drawVehicle(tool: Tools, model: Part[], x: number, rolled: number, load: number, up = 1) {
  tool.shadow(x - 2.3, x + 2.35, 0.6, 2.05, 1.4, up);
  tool.build(model, [x, 0, 0], up);
  drawWheels(tool, placing([x, 0, 0], up), rolled);
  for (let n = 0; n < load; n++) tool.build(carton, [x - 2.05 + n * (CARTON + 0.06), 1.2 * up, 1], up);
}

/* ------------------------------- The gate at night ------------------------------- */

const NIGHT: Palette = {
  air: [14, 20, 18], paper: [20, 28, 26], ink: [136, 153, 146], wall: [34, 45, 42], roof: [25, 35, 33], slate: [70, 94, 112], glass: [40, 54, 58],
  gold: [201, 161, 92], green: [79, 158, 118], red: [214, 112, 97], shade: [2, 5, 4],
};
/** Light grows weaker quickly at first and then slowly, so that nobody sees where it ends. */
const FADE = [[0, 1], [0.08, 0.62], [0.2, 0.32], [0.4, 0.12], [0.7, 0.03], [1, 0]] as const;
const YARD: Page = { x0: -13, x1: 22, z0: -9.5, z1: 8.4, thick: 0.45, columns: [-11, 1.1, 20], road: [0.15, 2.55] };
const WALLS: Part[][] = [[box(0, 'wall', [0.95, 0, -9], [1.25, 1.3, -0.5])], [box(0, 'wall', [0.95, 0, 3.3], [1.25, 1.3, 7.9])]];
const CABIN: Part[] = [
  box(0, 'wall', [2.1, 0, -2.7], [4, 2.3, -0.9], [pane(-0.9, 'gold', 2.35, 1.05, 3.05, 1.85), pane(-0.9, 'ink', 3.3, 0, 3.8, 1.85)], [
    { paint: 'gold', p: [[2.1, 1.05, -2.35], [2.1, 1.05, -1.25], [2.1, 1.85, -1.25], [2.1, 1.85, -2.35]] },
    line([2.1, 1.05, -1.8], [2.1, 1.85, -1.8]),
  ]),
  box(1, 'roof', [1.9, 2.3, -2.95], [4.2, 2.52, -0.65]),
];
const LAMP: Part[] = [post(0, 'slate', 0.2, -0.75, 0.07, 0, 4.4), box(1, 'slate', [0.13, 4.34, -0.8], [0.27, 4.44, 0.75]), box(2, 'gold', [0.05, 4.2, 0.35], [0.35, 4.34, 0.95])];
const HOUSE_X = 7.6;
const WAITS = -2.75;

export interface Gate extends Scene {
  /** What is written over the godown's door. */
  name: string;
  /** The way is free: the barrier goes up and the truck drives in. Resolves when it is through. */
  open(): Promise<void>;
  /** Wrong password: the barrier stays down and shakes. */
  refuse(): void;
  /** Where the pointer is, from -0.5 to 0.5. */
  lean(x: number, y: number): void;
}

export function gateScene(): Gate {
  let [time, opened, refused] = [0, -1, -10];
  let through: (() => void) | null = null;
  const tilt = { x: 0, y: 0, toX: 0, toY: 0 };

  return {
    name: '',
    wake: () => undefined,
    open() {
      if (opened < 0) opened = time;
      return new Promise((done) => {
        through = done;
        this.wake();
      });
    },
    refuse() {
      refused = time;
      this.wake();
    },
    lean(x, y) {
      [tilt.toX, tilt.toY] = [x, y];
      this.wake();
    },
    step(dt) {
      time += dt;
      let leaning = false;
      [tilt.x, leaning] = ease(tilt.x, tilt.toX, dt, 5);
      let also = false;
      [tilt.y, also] = ease(tilt.y, tilt.toY, dt, 5);
      if (opened >= 0 && time > opened + 1.05) {
        through?.();
        through = null;
      }
      return leaning || also || time < refused + 0.5 || (opened >= 0 && time < opened + 1.5);
    },
    paint(ctx, size, _palette) {
      const { width, height } = size;
      const since = opened < 0 ? 0 : time - opened;
      const lift = between(since, 0, 0.5);
      const drive = between(since, 0.2, 1.5);
      const x = mix(WAITS, 9.2, drive);
      const shake = time < refused + 0.5 ? Math.sin((time - refused) * 46) * 0.035 * (1 - (time - refused) / 0.5) : 0;
      // Beside the pass on a wide screen, above it on a phone
      const wide = height > window.innerHeight * 0.8;
      const near = between(since, 0.25, 1.5);
      const camera: Camera = {
        x: mix(wide ? 3.4 : 1.9, 9.6, near), y: mix(1.25, 1.5, near), z: mix(-0.4, -0.6, near),
        yaw: (mix(37, 24, near) + tilt.x * 5) * rad, pitch: (mix(17, 13, near) + tilt.y * 2.5) * rad, dist: mix(wide ? 21 : 17.5, 12, near),
      };
      const tool = begin(ctx, size, camera, width * (wide ? 0.335 : 0.5), height * (wide ? 0.6 : 0.52), wide ? Math.min(width * 0.72, height * 1.3) : Math.max(width * 0.95, height * 1.5), NIGHT);
      const { build, look, onScreen, fill, letter, frame } = tool;

      /** Light on the ground: a shape filled from bright to nothing. */
      const light = (points: V[], from: V, to: V, strength: number) => {
        if (!tool.trace(points, true)) return;
        const [a, b] = [onScreen(look(from)), onScreen(look(to))];
        const glow = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
        glow.addColorStop(0, `rgba(240, 201, 130, ${strength})`);
        glow.addColorStop(1, 'rgba(240, 201, 130, 0)');
        ctx.fillStyle = glow;
        ctx.fill();
      };
      const halo = (at: V, reach: number, strength: number) => {
        const seen = look(at);
        if (seen[2] < 1) return;
        const [px, py] = onScreen(seen);
        const r = (frame.focal * reach) / seen[2];
        const glow = ctx.createRadialGradient(px, py, 0, px, py, r);
        for (const [at, left] of FADE) glow.addColorStop(at, `rgba(244, 207, 140, ${strength * left})`);
        ctx.fillStyle = glow;
        ctx.fillRect(px - r, py - r, r * 2, r * 2);
      };

      drawPage(tool, YARD);
      // Under the lamp, from the godown's door, and in front of the truck
      const pool = (cx: number, cz: number, r: number): V[] => Array.from({ length: 28 }, (_, i) => [cx + Math.cos((i / 28) * 2 * Math.PI) * r, 0.01, cz + Math.sin((i / 28) * 2 * Math.PI) * r]);
      for (let r = 5.6; r > 0.7; r -= 0.35) fill(pool(0.3, 1, r), NIGHT.gold, 0, 0.0135);
      const door = between(since, 0.35, 1.3);
      if (door > 0) light([[HOUSE_X + 2, 0.01, -1], [HOUSE_X + 5, 0.01, -1], [HOUSE_X + 6.6, 0.01, 4.4], [HOUSE_X + 0.4, 0.01, 4.4]], [HOUSE_X + 3.5, 0, -1], [HOUSE_X + 3.5, 0, 4.4], 0.5 * door);
      light([[x + 2.35, 0.01, 0.75], [x + 11, 0.01, -1.6], [x + 11, 0.01, 4.4], [x + 2.35, 0.01, 1.9]], [x + 2.2, 0, 1.3], [x + 10, 0, 1.3], 0.42);

      const house = () => {
        tool.shadow(HOUSE_X, HOUSE_X + 7, -6, -1, 3.6, 1);
        build(GODOWN, [HOUSE_X, 0, 0], 1, (face) => (face === DOOR_WALL ? [pane(-1, 'gold', 2, 0, 5, 2), ...shutter(door)] : []));
        build(BOARD, [HOUSE_X, 0, 0]);
        letter(this.name || 'ChannelPro', [HOUSE_X + 3.5, 2.37, -0.85], [1, 0, 0], [0, -1, 0], 0.46, NIGHT.gold, 1, 4.7);
        halo([HOUSE_X + 3.5, 2.5, -0.8], 5, 0.2);
      };
      inOrder(tool, [
        { at: [HOUSE_X + 3.5, 1.5, -3.4], draw: house },
        { at: [1.1, 0.6, -4.7], draw: () => build(WALLS[0], [0, 0, 0]) },
        { at: [3, 1.2, -1.8], draw: () => { build(CABIN, [0, 0, 0]); halo([2.2, 1.45, -1.6], 3, 0.42); } },
        { at: [0.2, 2, -0.7], draw: () => build(LAMP, [0, 0, 0]) },
        { at: [1.1, 0.9, 1.4], draw: () => drawBarrier(tool, 1.1, lift + shake) },
        { at: [x, 1, 1.3], draw: () => { drawVehicle(tool, TRUCK, x, x, 3); for (const z of [0.85, 1.8]) halo([x + 2.4, 0.9, z], 0.8, 0.75); } },
        { at: [1.1, 0.6, 5.6], draw: () => build(WALLS[1], [0, 0, 0]) },
      ]);
      halo([0.2, 4.2, 0.65], 5, 1);
    },
  };
}

/* --------------------------- Your own yard goes up ---------------------------- */

const MORNING: Page = { x0: -9.5, x1: 20.5, z0: -8, z1: 7.4, thick: 0.45, columns: [-8, -0.9, 8, 19], road: [0.15, 2.55] };
const SIGNPOST: Part[] = [post(0, 'slate', 0, 0, 0.07, 0, 2.3), box(1, 'gold', [-1.35, 1.6, 0.05], [1.35, 2.25, 0.16])];
const SHOP_X = 12.6;

export interface Progress {
  /** The name of the business, for the board over the door. */
  name: string;
  city: string;
  /** How much of the form is done: the business, the person, the login. */
  business: boolean;
  person: boolean;
  login: boolean;
  /** The account is made. */
  open: boolean;
}
export interface Plot extends Scene {
  now: Progress;
  show(next: Progress): void;
}

export function plotScene(): Plot {
  /** How far each part has risen or gone, and how fast it goes there. */
  const part = { day: 0, godown: 0, board: 0, sign: 0, truck: 0, shop: 0, van: 0, door: 0, trip: 0, stamp: 0 };
  const pace: Record<keyof typeof part, number> = { day: 2.2, godown: 4.2, board: 7, sign: 5, truck: 2.6, shop: 4.2, van: 4, door: 3, trip: 1.7, stamp: 16 };
  let [city, waited] = ['', 0];
  return {
    now: { name: '', city: '', business: false, person: false, login: false, open: false },
    wake: () => undefined,
    show(next) {
      if (Object.keys(next).every((k) => next[k as keyof Progress] === this.now[k as keyof Progress])) return;
      this.now = next;
      if (next.city) city = next.city;
      this.wake();
    },
    step(dt) {
      const { name, city: town, business, person, login, open } = this.now;
      const goal: typeof part = {
        day: (Number(business) + Number(person) + Number(login) + Number(open)) / 4,
        godown: name.trim().length > 1 ? 1 : 0,
        board: part.godown > 0.8 ? 1 : 0,
        sign: town ? 1 : 0,
        truck: business && person ? 1 : 0,
        shop: login ? 1 : 0,
        van: login ? 1 : 0,
        door: open ? 1 : 0,
        trip: open && part.door > 0.7 ? 1 : 0,
        stamp: open && part.trip > 0.9 ? 1 : 0,
      };
      let moving = false;
      for (const key of Object.keys(part) as (keyof typeof part)[]) {
        const [next, busy] = ease(part[key], goal[key], dt, pace[key]);
        part[key] = next;
        moving = moving || busy;
      }
      // Something may start only when another part has arrived
      waited = moving ? 0 : waited + dt;
      return waited < 0.1;
    },
    paint(ctx, size, pal) {
      const { width, height } = size;
      const wide = width > height * 1.15;
      const { name } = this.now;
      // An empty page is looked at from above. The camera comes down while things go up on it.
      const down = between(part.godown, 0, 1);
      const camera: Camera = {
        x: mix(5.4, 4.5, down), y: mix(0, 1, down), z: mix(-0.4, -0.7, down),
        yaw: mix(12, 25, down) * rad, pitch: mix(52, wide ? 25 : 29, down) * rad, dist: 30,
      };
      const tool = begin(ctx, size, camera, width * 0.5, height * mix(0.5, 0.57, down), Math.min(width * 1.04, height * (wide ? 1.75 : 2.1)), pal);
      const { build, stroke, fill, letter, shadow } = tool;

      // The sun comes up with every step that is done
      const sun = height * mix(0.5, 0.17, part.day);
      ctx.globalAlpha = Math.min(0.85, part.day * 2);
      ctx.fillStyle = tool.rgb(pal.gold, 0);
      ctx.beginPath();
      ctx.arc(width * 0.8, sun, Math.min(width, height) * 0.062, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
      drawPage(tool, MORNING, () => {
        tool.write('Goods in', -5.2, 4.1, 0.95, pal.ink, 0.35 + 0.65 * part.truck);
        tool.write('Your godown', 3.5, 4.1, 0.95, pal.ink, 0.35 + 0.65 * part.godown);
        tool.write('Your shops', SHOP_X + 1.8, 4.1, 0.95, pal.ink, 0.35 + 0.65 * part.shop);
      });
      const plot = (x0: number, x1: number, z0: number, z1: number, done: number, next: boolean) => {
        if (done > 0.6) return;
        const corners: V[] = [[x0, 0.01, z0], [x1, 0.01, z0], [x1, 0.01, z1], [x0, 0.01, z1]];
        const alpha = 1 - done / 0.6;
        if (next) fill(corners, pal.gold, 0, 0.16 * alpha);
        ctx.setLineDash([7, 6]);
        stroke(corners, next ? pal.gold : pal.ink, (next ? 1 : 0.45) * alpha, next ? 2.4 : 1.5, true);
        ctx.setLineDash([]);
      };
      const { business, person, login } = this.now;
      plot(0, 7, -6, -1, part.godown, !business);
      plot(-7.6, -2.8, 0.6, 2.05, part.truck, business && !person);
      plot(SHOP_X, SHOP_X + 4.4, -4.4, -1, part.shop, business && person && !login);
      if (part.stamp > 0) drawStamp(tool, 'OPEN', 3.5, 6.25, 'green', part.stamp);

      const truck = mix(-9, -5.2, part.truck);
      const van = mix(9.4, 14, part.trip);
      if (part.godown > 0.01) shadow(0, 7, -6, -1, 3.6, part.godown);
      if (part.shop > 0.01) shadow(SHOP_X, SHOP_X + 4.4, -4.4, -1, 3.2, part.shop);
      inOrder(tool, [
        { at: [3.5, 1.5, -3.4], draw: () => {
          if (part.godown < 0.01) return;
          build(GODOWN, [0, 0, 0], part.godown, (face) => (face === DOOR_WALL ? shutter(part.door) : []));
          if (part.board < 0.05) return;
          build(BOARD, [0, 0, 0], part.godown);
          letter(name.trim(), [3.5, 2.37 * part.godown, -0.85], [1, 0, 0], [0, -1, 0], 0.5, pal.ink, part.board, 4.7);
        } },
        { at: [SHOP_X + 2.2, 1.5, -2.7], draw: () => void (part.shop > 0.01 && build(SHOP, [SHOP_X, 0, 0], part.shop)) },
        { at: [-1.9, 1, -0.9], draw: () => {
          if (part.sign < 0.01) return;
          build(SIGNPOST, [-1.9, 0, -0.9], part.sign);
          letter(city, [-1.9, 1.78 * part.sign, -0.73], [1, 0, 0], [0, -1, 0], 0.4, [28, 38, 36], clamp(part.sign * 3 - 2), 2.4);
        } },
        { at: [truck, 1, 1.3], draw: () => void (part.truck > 0.01 && drawVehicle(tool, TRUCK, truck, truck, 3, clamp(part.truck * 2.4))) },
        { at: [van, 1, 1.3], draw: () => void (part.van > 0.01 && drawVehicle(tool, VAN, van, van, 2, part.van)) },
      ]);
    },
  };
}
