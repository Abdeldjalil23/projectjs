// Small drawing helpers shared by the charts: smooth curves through points, points around a circle,
// a repeatable random series, and shades of the brand colour of the chosen theme.

export type Point = [number, number];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A smooth curve through the points (Catmull-Rom as cubic Béziers), closed or open. */
export const smoothPath = (points: Point[], closed = true, tension = 1) => {
  const n = points.length;
  if (n === 0) return '';
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${r2(points[0][0])},${r2(points[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: Point = [p1[0] + ((p2[0] - p0[0]) / 6) * tension, p1[1] + ((p2[1] - p0[1]) / 6) * tension];
    const c2: Point = [p2[0] - ((p3[0] - p1[0]) / 6) * tension, p2[1] - ((p3[1] - p1[1]) / 6) * tension];
    d += ` C${r2(c1[0])},${r2(c1[1])} ${r2(c2[0])},${r2(c2[1])} ${r2(p2[0])},${r2(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
};

/** The point at an angle (degrees, 0 at the top, clockwise) on a circle. */
export const polar = (cx: number, cy: number, r: number, degrees: number): Point => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};

/** A repeatable series of numbers between 0 and 1 (the same seed draws the same shape). */
export const seeded = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A shade of the brand colour: t = 0 is pale, t = 1 deep. As CSS, so that it follows the theme;
 * to be used in `style`, where custom properties are read (not in SVG attributes).
 */
export const shade = (t: number, alpha = 1) => {
  const x = Math.min(1, Math.max(0, t));
  const lightness = lerp(94, 48, x);
  const saturation = lerp(100, 92, x);
  // The deepest shades lean a little towards red, as fire does, rather than towards brown.
  const hue = `calc(var(--brand-h) - ${Math.round(x * x * 10)})`;
  return `hsl(${hue} ${saturation}% ${lightness}%${alpha < 1 ? ` / ${alpha}` : ''})`;
};

/** How the series of the hour clock are painted, in order: three shades, then a dashed outline. */
export const PETAL_FILLS = [shade(0.62), shade(0.28), shade(0.92)];
