import type { Place } from './draw';

/** What is under a point of the picture. The things in it stand in boxes; seen from the side, a box is a six-cornered shape. */

type Point = [number, number];
/** Which side of the line from `a` to `b` the point is on, times how long the line is. */
const side = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

/** The outline around some points, as if a rubber band were put around them. */
export function outline(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const line: Point[] = [];
    for (const p of list) {
      while (line.length > 1 && side(line[line.length - 2], line[line.length - 1], p) <= 0) line.pop();
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** How far a point is from a shape. 0 is inside it. */
export function beside(shape: Point[], p: Point): number {
  let [inside, nearest] = [true, Infinity];
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length];
    if (side(a, b, p) < 0) inside = false;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k));
  });
  return inside ? 0 : nearest;
}

/** How exact a press is: things smaller than `size` are treated as if they had it, and `reach` beside a thing still counts when nothing is hit. */
export const MOUSE = { size: 18, reach: 4 };
export const FINGER = { size: 38, reach: 14 };

/** The nearest thing at a point, among those that `counts`. A place only counts where there is no thing. */
export function under(places: Map<string, Place>, x: number, y: number, { size, reach }: typeof MOUSE, counts: (key: string) => boolean): string | null {
  type Hit = { key: string; off: number; far: number };
  const before = (a: Hit, b: Hit) => ((a.far === Infinity) !== (b.far === Infinity) ? b.far === Infinity : a.off !== b.off ? a.off < b.off : a.far < b.far);
  let best: Hit | null = null;
  for (const [key, p] of places) {
    const slack = Math.max(0, (size - Math.min(p.width, p.height)) / 2);
    const most = reach + slack;
    if (x < p.x - most || x > p.x + p.width + most || y < p.y - most || y > p.y + p.height + most) continue;
    const hit = { key, off: Math.max(0, beside(outline(p.corners), [x, y]) - slack), far: p.far };
    if (hit.off <= reach && (!best || before(hit, best)) && counts(key)) best = hit;
  }
  return best?.key ?? null;
}
