import type { Palette, RGB } from './draw';

const blend = (a: RGB, b: RGB, k: number) => a.map((v, i) => v + (b[i] - v) * k) as RGB;

/** The scenes use the site's own colours, so they follow the light and dark theme. */
export function readPalette(): Palette {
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
