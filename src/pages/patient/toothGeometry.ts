// Teeth drawn from their anatomy, for the 3D dental chart. Each tooth is built from the average
// dimensions of its type (millimetres, from dental anatomy tables): the crown with its true outline
// (narrow at the neck, widest at the contact areas), the incisal edge with its rounded corners and the
// hollow of the tongue side for the incisors, a pointed cusp for the canines, cusps and grooves on the
// chewing surface of premolars and molars, and the roots — one, two or three as the tooth has them.
// The part of the tooth under the gums is drawn apart (geometry group 1), to be shown only on demand.
// Each tooth leans as in the mouth: the upper front teeth forwards, the lower back teeth towards the
// tongue. The gums follow the necks, scalloped between the teeth and swelling over the roots, to an
// even edge; the palate closes the upper arch. Built once per type and shared; only the colours (the
// state of each tooth) are per tooth.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ToothState } from '@/lib/consultations';

export type Kind = 'incisor' | 'canine' | 'premolar' | 'molar';

/** Millimetres to scene units (an upper central incisor is about 0.57 unit wide). */
export const MM = 1 / 15;

export interface ToothSpec {
  kind: Kind;
  /** Place in its half arch, from 1 (central incisor) to 8. */
  pos: number;
  /** Mesio-distal width, bucco-lingual depth and height of the crown; length of the root. */
  w: number;
  d: number;
  h: number;
  r: number;
  roots: 1 | 2 | 3;
  lower: boolean;
  milk: boolean;
}

// [kind, width, depth, crown height, root length, roots] by position (1 = central incisor).
type Row = [Kind, number, number, number, number, 1 | 2 | 3];
const UPPER: Row[] = [
  ['incisor', 8.5, 7.0, 10.5, 13, 1],
  ['incisor', 6.5, 6.0, 9.0, 13, 1],
  ['canine', 7.5, 8.0, 10.0, 17, 1],
  ['premolar', 7.0, 9.0, 8.5, 14, 2],
  ['premolar', 6.5, 9.0, 8.5, 14, 1],
  ['molar', 10.0, 11.0, 7.5, 13, 3],
  ['molar', 9.0, 11.0, 7.0, 12, 3],
  ['molar', 8.5, 10.0, 6.5, 11, 3],
];
const LOWER: Row[] = [
  ['incisor', 5.0, 6.0, 9.0, 12.5, 1],
  ['incisor', 5.5, 6.5, 9.5, 14, 1],
  ['canine', 7.0, 7.5, 11.0, 16, 1],
  ['premolar', 7.0, 7.5, 8.5, 14, 1],
  ['premolar', 7.0, 8.0, 8.0, 14.5, 1],
  ['molar', 11.0, 10.5, 7.5, 14, 2],
  ['molar', 10.5, 10.0, 7.0, 13, 2],
  ['molar', 10.0, 9.5, 7.0, 11, 2],
];
const MILK_UPPER: Row[] = [
  ['incisor', 6.5, 5.0, 6.0, 10, 1],
  ['incisor', 5.1, 4.0, 5.6, 11.4, 1],
  ['canine', 7.0, 7.0, 6.5, 13.5, 1],
  ['molar', 7.3, 8.5, 5.0, 10, 3],
  ['molar', 8.2, 10.0, 5.7, 11.7, 3],
];
const MILK_LOWER: Row[] = [
  ['incisor', 4.0, 4.0, 5.0, 9, 1],
  ['incisor', 4.4, 4.0, 5.2, 10, 1],
  ['canine', 5.0, 5.0, 6.0, 11.5, 1],
  ['molar', 7.7, 7.0, 6.0, 9.8, 2],
  ['molar', 9.9, 8.7, 5.5, 10, 2],
];

/** The anatomy of a tooth from its FDI number (11–48 permanent, 51–85 milk teeth). */
export const toothSpec = (n: number): ToothSpec => {
  const quadrant = Math.floor(n / 10);
  const milk = quadrant >= 5;
  const lower = milk ? quadrant >= 7 : quadrant >= 3;
  const table = milk ? (lower ? MILK_LOWER : MILK_UPPER) : lower ? LOWER : UPPER;
  const pos = n % 10;
  const [kind, w, d, h, r, roots] = table[pos - 1];
  return { kind, pos, w: w * MM, d: d * MM, h: h * MM, r: r * MM, roots, lower, milk };
};

// How far the crown leans towards the lips or the cheek, in degrees, by place: the upper front teeth
// lean forwards, the lower back teeth towards the tongue and the upper ones a little outwards (the
// curve of the bite seen from the front).
const TILT = {
  upper: [14, 11, 6, 2, 1, 2, 4, 5],
  lower: [6, 5, 3, -3, -5, -8, -10, -12],
  milkUpper: [8, 7, 4, 2, 3],
  milkLower: [4, 4, 2, -4, -6],
};
/** The lean of a tooth, in radians (positive: the crown towards the lips or the cheek). */
export const toothTilt = (spec: ToothSpec) =>
  THREE.MathUtils.degToRad((spec.milk ? (spec.lower ? TILT.milkLower : TILT.milkUpper) : spec.lower ? TILT.lower : TILT.upper)[spec.pos - 1]);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
/** A rounded box section: exponent 2 is an ellipse, higher is squarer. */
const superellipse = (theta: number, n: number): [number, number] => {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [Math.sign(c) * Math.abs(c) ** (2 / n), Math.sign(s) * Math.abs(s) ** (2 / n)];
};
const bump = (x: number, z: number, cx: number, cz: number, sx: number, sz: number) => Math.exp(-(((x - cx) / sx) ** 2 + ((z - cz) / sz) ** 2));

/**
 * Height of the chewing surface above the marginal ridges, in parts of the crown height, at a point
 * of the occlusal table (x along the arch, z towards the cheek, both from -1 to 1).
 */
const occlusal = (spec: ToothSpec, x: number, z: number) => {
  const cusp = (cx: number, cz: number, a: number, s = 0.32) => a * 1.2 * bump(x, z, cx, cz, s, s);
  const groove = (depth: number) => depth * Math.exp(-((z / 0.1) ** 2)) * (1 - 0.6 * x * x);
  const fissure = (cx: number, cz: number, sx: number, sz: number) => 0.06 * bump(x, z, cx, cz, sx, sz);
  if (spec.kind === 'premolar') {
    // A cusp on the cheek side, one on the tongue side (small on lower premolars), a central groove.
    return cusp(0, 0.48, 0.2) + cusp(0, -0.48, spec.lower ? 0.08 : 0.16) - groove(0.1) - 0.05 * bump(x, z, 0, 0, 0.5, 0.5);
  }
  if (spec.lower) {
    // Lower molar: three cusps on the cheek side, two on the tongue side, a long central groove and
    // the grooves between the cusps.
    return (
      cusp(-0.5, 0.45, 0.15) +
      cusp(0.02, 0.5, 0.14) +
      cusp(0.55, 0.38, 0.1) +
      cusp(-0.42, -0.46, 0.17) +
      cusp(0.38, -0.46, 0.15) -
      groove(0.11) -
      fissure(-0.22, 0.25, 0.07, 0.35) -
      fissure(0.3, 0.25, 0.07, 0.35) -
      fissure(0, -0.3, 0.07, 0.35)
    );
  }
  // Upper molar: four cusps (the tongue-side front one the largest), the central fossa, and the
  // oblique ridge joining the tongue-side front cusp to the cheek-side back one.
  return (
    cusp(-0.42, 0.45, 0.15) +
    cusp(0.45, 0.45, 0.12) +
    cusp(-0.35, -0.45, 0.18) +
    cusp(0.5, -0.5, 0.08, 0.28) +
    0.05 * bump(x, z, 0.05, 0, 0.55, 0.14) -
    0.09 * bump(x, z, -0.15, 0.05, 0.2, 0.2) -
    0.06 * bump(x, z, 0.35, -0.15, 0.16, 0.16) -
    fissure(0.05, 0.55, 0.06, 0.3)
  );
};

const SEG = 64;

/**
 * The sides of the crown at a height v (0 at the neck, 1 at the edge or at the rim of the chewing
 * surface): half width and half depth in parts of the tooth's, and how square the section is.
 */
const crownSection = (kind: Kind, v: number) => {
  switch (kind) {
    case 'incisor':
      return {
        wx: v < 0.72 ? lerp(0.66, 1, smooth(v / 0.72)) : lerp(1, 0.96, (v - 0.72) / 0.28),
        dz: v < 0.25 ? lerp(0.9, 1, smooth(v / 0.25)) : lerp(1, 0.2, ((v - 0.25) / 0.75) ** 1.25),
        n: lerp(2.3, 2.8, v),
      };
    case 'canine':
      return {
        wx: v < 0.6 ? lerp(0.68, 1, smooth(v / 0.6)) : lerp(1, 0.78, (v - 0.6) / 0.4),
        dz: v < 0.3 ? lerp(0.9, 1, smooth(v / 0.3)) : lerp(1, 0.62, (v - 0.3) / 0.7),
        n: 2.2,
      };
    case 'premolar':
      return {
        wx: v < 0.55 ? lerp(0.72, 1, smooth(v / 0.55)) : lerp(1, 0.88, (v - 0.55) / 0.45),
        dz: v < 0.32 ? lerp(0.9, 1, smooth(v / 0.32)) : lerp(1, 0.74, (v - 0.32) / 0.68),
        n: lerp(2.3, 2.7, v),
      };
    default:
      return {
        wx: v < 0.5 ? lerp(0.8, 1, smooth(v / 0.5)) : lerp(1, 0.9, (v - 0.5) / 0.5),
        dz: v < 0.3 ? lerp(0.9, 1, smooth(v / 0.3)) : lerp(1, 0.8, (v - 0.3) / 0.7),
        n: lerp(2.6, 3.1, v),
      };
  }
};

/** Height of the incisal edge, of the start of the canine's cusp, or of the rim of the chewing surface. */
const edgeHeight = (spec: ToothSpec) => (spec.kind === 'incisor' ? spec.h : spec.kind === 'canine' ? spec.h * 0.74 : spec.h * 0.84);

/** The part of the root drawn with the crown, so that a tooth leaning out of the gums shows no gap. */
const COLLAR = 0.1;

/**
 * The crown and the root trunk of a tooth as one closed surface, the neck (cervical line) at y = 0,
 * the crown upwards. x runs along the arch (positive away from the middle of the mouth), z towards
 * the cheek. A single root is part of it; separate roots are added by rootGeometries.
 */
const bodyGeometry = (spec: ToothSpec): THREE.BufferGeometry => {
  const { kind, h } = spec;
  const hw = spec.w / 2;
  const hd = spec.d / 2;
  const rows: { y: number; ax: number; bz: number; n: number; top?: number }[] = [];

  // Root part: down to the apex for a single root, to the trunk (where roots part) otherwise.
  const rootRows = 16;
  const single = spec.roots === 1;
  const trunk = single ? spec.r : spec.r * 0.32;
  for (let i = 0; i <= rootRows; i++) {
    const t = i / rootRows; // 0 at the bottom, 1 at the neck
    const taper = single ? (1 - (1 - t) ** 1.7) ** 0.62 : Math.sqrt(1 - (1 - t) ** 4);
    rows.push({ y: -trunk * (1 - t), ax: hw * (kind === 'molar' ? 0.8 : 0.66) * taper, bz: hd * 0.86 * taper, n: 2.2 });
  }

  // Crown sides: narrow at the neck, widest at the contact areas, then towards the chewing surface
  // or the edge.
  const edge = edgeHeight(spec);
  const crownRows = 26;
  for (let j = 1; j <= crownRows; j++) {
    const v = j / crownRows;
    const { wx, dz, n } = crownSection(kind, v);
    rows.push({ y: edge * v, ax: hw * wx, bz: hd * dz, n });
  }

  // The top: an edge closing along the arch (incisors), a cusp tip (canines), or the chewing surface
  // with its cusps and grooves (premolars and molars). `top` keeps the share of the radius left.
  const topRows = kind === 'incisor' ? 8 : kind === 'canine' ? 16 : 22;
  const last = rows[rows.length - 1];
  for (let k = 1; k <= topRows; k++) {
    const s = 1 - k / topRows;
    if (kind === 'incisor') {
      rows.push({ y: edge + h * 0.035 * Math.sin(Math.PI * (1 - s) * 0.5), ax: last.ax * (1 - 0.06 * (1 - s)), bz: last.bz * s, n: last.n, top: s });
    } else if (kind === 'canine') {
      rows.push({ y: edge + (h - edge) * (1 - s ** 1.5), ax: last.ax * s, bz: last.bz * s, n: last.n, top: s });
    } else {
      rows.push({ y: edge, ax: last.ax * s, bz: last.bz * s, n: last.n, top: s });
    }
  }

  const positions: number[] = [];
  const at = (row: (typeof rows)[number], theta: number) => {
    const [cx, cz] = superellipse(theta, row.n);
    const x = row.ax * cx;
    let z = row.bz * cz;
    let y = row.y;
    if (row.top !== undefined && (kind === 'premolar' || kind === 'molar')) {
      // Cusps rise inside the marginal ridges; the rim stays where the sides end.
      const xn = x / (last.ax || 1);
      const zn = z / (last.bz || 1);
      y += h * occlusal(spec, xn, zn) * smooth((1 - row.top) / 0.22);
    }
    if (kind === 'incisor' && y > 0) {
      const up = y / edge;
      // The tongue side hollowed between its two ridges (the shovel), most in the middle third.
      if (z < 0) z *= 1 - 0.35 * Math.sin(Math.PI * clamp01((up - 0.25) / 0.7)) * (1 - cx * cx) ** 1.5;
      // The corners of the edge rounded: the outer one (away from the midline) more, the lateral
      // incisor more than the central one.
      const corner = smooth((Math.abs(cx) - 0.45) / 0.55);
      y -= h * 0.09 * corner * corner * smooth((up - 0.7) / 0.3) * (cx > 0 ? 1.3 : 0.7) * (spec.pos === 2 ? 1.35 : 1);
    }
    return [x, y, z];
  };
  for (const row of rows) {
    for (let i = 0; i <= SEG; i++) positions.push(...at(row, (i / SEG) * Math.PI * 2));
  }
  // The crown (with a collar of root) first, the rest of the root after: two groups, two materials.
  const crown: number[] = [];
  const root: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    const list = rows[r].y < -COLLAR ? root : crown;
    for (let i = 0; i < SEG; i++) {
      const a = r * (SEG + 1) + i;
      const b = a + SEG + 1;
      list.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex([...crown, ...root]);
  geometry.addGroup(0, crown.length, 0);
  geometry.addGroup(crown.length, root.length, 1);
  // One vertex where the seam, the apex and the centre of the top meet: smooth everywhere. The order
  // of the triangles, hence the groups, is kept.
  geometry = mergeVertices(geometry, 1e-5);
  geometry.computeVertexNormals();
  return geometry;
};

/** A root: thick at its top, tapering to a rounded apex. */
const rootShape = (length: number, radius: number) => {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14; // 0 at the apex
    points.push(new THREE.Vector2(Math.max(radius * (1 - (1 - t) ** 1.8) ** 0.6, 0.0005), -length * (1 - t)));
  }
  return new THREE.LatheGeometry(points, 24);
};

/** The separate roots of a tooth with two or three, placed under its trunk and slightly apart. */
const rootGeometries = (spec: ToothSpec): THREE.BufferGeometry[] => {
  if (spec.roots === 1) return [];
  const top = -spec.r * 0.18;
  const length = spec.r * 0.86;
  const spread = spec.milk ? 0.3 : 0.14;
  const place = (g: THREE.BufferGeometry, x: number, z: number, tiltX: number, tiltZ: number, sx: number, sz: number) => {
    g.scale(sx, 1, sz);
    g.rotateZ(tiltZ);
    g.rotateX(tiltX);
    g.translate(x, top, z);
    return g;
  };
  const hw = spec.w / 2;
  const hd = spec.d / 2;
  if (spec.roots === 2 && spec.kind === 'premolar') {
    // Upper first premolar: a cheek-side root and a palate-side root.
    return [
      place(rootShape(length, hd * 0.42), 0, hd * 0.38, -spread, 0, 0.75, 0.8),
      place(rootShape(length * 0.95, hd * 0.4), 0, -hd * 0.38, spread, 0, 0.75, 0.8),
    ];
  }
  if (spec.roots === 2) {
    // Lower molars: a front (mesial) and a back (distal) root, flat, curving backwards.
    return [
      place(rootShape(length, hw * 0.42), -hw * 0.42, 0, 0, spread * 0.4, 0.62, 1.55),
      place(rootShape(length * 0.94, hw * 0.4), hw * 0.42, 0, 0, spread * 1.1, 0.62, 1.5),
    ];
  }
  // Upper molars: two cheek-side roots and a longer palate-side root.
  return [
    place(rootShape(length, hw * 0.32), -hw * 0.4, hd * 0.42, -spread * 0.6, spread * 0.4, 1, 0.9),
    place(rootShape(length * 0.92, hw * 0.3), hw * 0.4, hd * 0.42, -spread * 0.6, spread * 0.7, 1, 0.9),
    place(rootShape(length * 1.08, hw * 0.36), 0, -hd * 0.42, spread * 1.3, 0, 1.1, 1),
  ];
};

export interface ToothGeometry {
  body: THREE.BufferGeometry;
  roots: THREE.BufferGeometry[];
}

const cache = new Map<string, ToothGeometry>();
/** The geometry of a type of tooth, built once. */
export const toothGeometry = (spec: ToothSpec): ToothGeometry => {
  const key = `${spec.kind}|${spec.pos}|${spec.w}|${spec.d}|${spec.h}|${spec.r}|${spec.roots}|${spec.lower}|${spec.milk}`;
  let g = cache.get(key);
  if (!g) {
    g = { body: bodyGeometry(spec), roots: rootGeometries(spec) };
    cache.set(key, g);
  }
  return g;
};

// ---------------------------------------------------------------------------
// Colours: enamel, root, and the state of the tooth where it shows
// ---------------------------------------------------------------------------

const ENAMEL = new THREE.Color('#f6f1e7');
const ENAMEL_NECK = new THREE.Color('#e8d9b5');
const MILK_ENAMEL = new THREE.Color('#fbfaf4');
/** The thin edge of the front teeth lets the light through: a little blue-grey. */
const HALO = new THREE.Color('#c8d2de');
const ROOT = new THREE.Color('#e2cfa3');
export const STATE_COLORS: Record<ToothState, string> = {
  extracted: '#9ca3af',
  root_canal: '#8b5cf6',
  filled: '#38bdf8',
  care: '#f59e0b',
};

/**
 * Vertex colours of a tooth for its state, where it shows in the mouth:
 * - filled: the grooves and pits of the chewing surface (back teeth), the corner of the edge towards
 *   the midline (front teeth);
 * - root canal: the filled opening (middle of the chewing surface, or the tongue side of a front
 *   tooth, which also greys a little) and the roots;
 * - care under way: a dressing in the same opening and a tint over the crown.
 */
export const colourise = (geometry: THREE.BufferGeometry, spec: ToothSpec, state: ToothState | undefined, part: 'body' | 'root') => {
  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  const mark = state && state !== 'extracted' ? new THREE.Color(STATE_COLORS[state]) : null;
  const c = new THREE.Color();
  const back = spec.kind === 'premolar' || spec.kind === 'molar';
  const edge = edgeHeight(spec);
  // The chewing surface as the cusps were drawn on it (bodyGeometry).
  const table = crownSection(spec.kind, 1);
  const ax = (spec.w / 2) * table.wx;
  const bz = (spec.d / 2) * table.dz;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (part === 'root' || y < 0) {
      c.copy(ROOT);
      if (state === 'root_canal') c.lerp(mark!, 0.75);
    } else {
      const up = y / spec.h;
      // Ivory, warmer towards the neck; canines a little more yellow; a translucent edge in front.
      c.copy(ENAMEL_NECK).lerp(spec.milk ? MILK_ENAMEL : ENAMEL, smooth(up / 0.45));
      if (spec.kind === 'canine') c.lerp(ENAMEL_NECK, 0.18);
      if (!back) c.lerp(HALO, 0.55 * smooth((up - 0.8) / 0.2));
      if (mark) {
        const xn = x / (spec.w / 2);
        const zn = z / (spec.d / 2);
        let patch: number;
        if (back) {
          const tx = x / ax;
          const tz = z / bz;
          // Inside the cusps, down to the bottom of the grooves (the sides are outside the circle).
          const top = y > edge - spec.h * 0.25 ? smooth((0.82 - Math.hypot(tx, tz)) / 0.14) : 0;
          patch =
            state === 'filled'
              ? top * smooth((0.085 - occlusal(spec, tx, tz)) / 0.05)
              : top * smooth((0.44 - Math.hypot(tx * 0.9, tz)) / 0.12);
        } else if (state === 'filled') {
          patch = smooth((up - 0.6) / 0.1) * smooth((-xn - 0.1) / 0.25);
        } else {
          patch = smooth((-zn - 0.15) / 0.2) * smooth((1 - Math.hypot(xn / 0.45, (up - 0.55) / 0.2)) / 0.35);
        }
        const amount = state === 'care' ? 0.3 + 0.55 * patch : state === 'root_canal' && !back ? 0.1 + 0.82 * patch : 0.92 * patch;
        c.lerp(mark, amount);
      }
    }
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  const coloured = geometry.clone();
  coloured.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return coloured;
};

// ---------------------------------------------------------------------------
// Gums and palate
// ---------------------------------------------------------------------------

export interface PlacedTooth {
  n: number;
  spec: ToothSpec;
  /** Position of the neck of the tooth (the cervical line) and its turn along the arch. */
  x: number;
  y: number;
  z: number;
  angle: number;
}

/** How far the gums go past the necks: most of the length of the roots. */
const gumReach = (teeth: PlacedTooth[]) => (0.58 * teeth.reduce((sum, t) => sum + t.spec.r, 0)) / teeth.length + 0.05;

/** The level of the edge of the gums of a jaw (the vault of the palate is just under it). */
export const gumLevel = (teeth: PlacedTooth[], lower: boolean) => {
  const ys = teeth.map((t) => t.y);
  return lower ? Math.min(...ys) - gumReach(teeth) : Math.max(...ys) + gumReach(teeth);
};

const UP = new THREE.Vector3(0, 1, 0);

/**
 * A curve along the necks of a jaw, going on past the last tooth at each end, and its teeth by angle.
 * A curve through the necks bends a little differently from one tooth to the next, which the light
 * would show as a line over each tooth: it is smoothed.
 */
const archCurve = (teeth: PlacedTooth[], beyond: number) => {
  const ordered = [...teeth].sort((a, b) => a.angle - b.angle);
  const centres = ordered.map((t) => new THREE.Vector3(t.x, t.y, t.z));
  const past = (a: THREE.Vector3, b: THREE.Vector3, w: number) => a.clone().add(a.clone().sub(b).setLength(w * beyond));
  const points =
    beyond > 0
      ? [past(centres[0], centres[1], ordered[0].spec.w), ...centres, past(centres[centres.length - 1], centres[centres.length - 2], ordered[ordered.length - 1].spec.w)]
      : centres;
  const middle = centres.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(centres.length);
  let dense = new THREE.CatmullRomCurve3(points, false, 'centripetal').getSpacedPoints(240);
  for (let pass = 0; pass < 30; pass++) {
    dense = dense.map((p, i) => (i === 0 || i === dense.length - 1 ? p : dense[i - 1].clone().add(dense[i + 1]).multiplyScalar(0.25).addScaledVector(p, 0.5)));
  }
  return { ordered, centres, middle, curve: new THREE.CatmullRomCurve3(dense, false, 'centripetal') };
};

/** The horizontal direction away from the inside of the arch at a point of its curve. */
const outwardAt = (curve: THREE.CatmullRomCurve3, u: number, p: THREE.Vector3, middle: THREE.Vector3) => {
  const tangent = curve.getTangentAt(u);
  const outward = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
  if (outward.dot(new THREE.Vector3(p.x - middle.x, 0, p.z - middle.z)) < 0) outward.negate();
  return outward;
};

/**
 * The gums of a jaw: a band along the necks of the teeth, from the neck down to an even edge (up for
 * the upper jaw), rounded on the outside, swelling over each root (most over the canine), rising
 * between the teeth (the papillae) and rounded off behind the last teeth.
 */
export const gumGeometry = (teeth: PlacedTooth[], lower: boolean): THREE.BufferGeometry => {
  const toward = lower ? 1 : -1; // from the band towards the crowns
  const far = gumLevel(teeth, lower);
  const { ordered, centres, middle, curve } = archCurve(teeth, 1.1);
  const steps = Math.max(110, ordered.length * 20);
  const ring = 32;
  const samples = curve.getSpacedPoints(steps);
  const total = curve.getLength();
  // Where each tooth is along the curve (its nearest sample), to put the papillae between them.
  const toothAt = centres.map((c) => {
    let best = 0;
    samples.forEach((p, i) => {
      if (p.distanceToSquared(c) < samples[best].distanceToSquared(c)) best = i;
    });
    return (best / steps) * total;
  });
  const positions: number[] = [];
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const p = curve.getPointAt(u);
    const outward = outwardAt(curve, u, p, middle);
    const along = u * total;
    let k = 0;
    while (k < toothAt.length - 1 && toothAt[k + 1] < along) k++;
    const inside = along >= toothAt[0] && along <= toothAt[toothAt.length - 1];
    const f = inside && k < toothAt.length - 1 ? (along - toothAt[k]) / (toothAt[k + 1] - toothAt[k] || 1) : 0;
    const a = ordered[k].spec;
    const b = ordered[Math.min(k + 1, ordered.length - 1)].spec;
    const papilla = inside ? Math.sin(Math.PI * f) ** 6 : 0; // 1 halfway between two teeth
    const near = f < 0.5 ? a : b;
    // Highest over each root, none halfway between two teeth; past the last tooth at each end, it
    // fades out over half a tooth.
    const past = inside ? f : Math.min(0.5, Math.min(Math.abs(along - toothAt[0]), Math.abs(along - toothAt[toothAt.length - 1])) / near.w);
    const swell = Math.cos(Math.PI * past) ** 2 * (near.kind === 'canine' ? 1.7 : 1) * (near.milk ? 0.6 : 1);
    // Rounded off at each end of the arch, down to a point.
    const end = clamp01(Math.min(along, total - along) / 0.45);
    const close = Math.sqrt(1 - (1 - end) ** 2);
    // From one tooth's depth to the next, eased so that the surface has no crease over the teeth.
    const half = (lerp(a.d, b.d, smooth(f)) * 0.62 + 0.06) * close;
    const height = Math.abs(far - p.y) * close;
    for (let r = 0; r <= ring; r++) {
      const phi = (r / ring) * Math.PI * 2;
      const [cx, cy] = superellipse(phi, 3);
      // cy = 1 is the margin at the neck; the band goes down (up for the upper jaw) from there.
      const margin = cy > 0 ? (papilla * 0.12 + 0.03) * close * cy ** 6 : 0;
      const v = (cy - 1) / 2; // 0 at the margin, -1 at the far edge
      const bulge = cx > 0 ? 0.032 * swell * cx * cx * 4 * -v * (1 + v) * close : 0;
      const point = p
        .clone()
        .addScaledVector(outward, half * cx + bulge)
        .addScaledVector(UP, toward * (v * height + margin));
      positions.push(point.x, point.y, point.z);
    }
  }
  const index: number[] = [];
  for (let s = 0; s < steps; s++) {
    for (let r = 0; r < ring; r++) {
      const a = s * (ring + 1) + r;
      const b = a + ring + 1;
      // Faces outwards: the ring turns the other way round in the upper jaw.
      if (lower) index.push(a, b, a + 1, a + 1, b, b + 1);
      else index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry = mergeVertices(geometry, 1e-5);
  geometry.computeVertexNormals();
  return geometry;
};

/**
 * The palate: from the tongue side of the upper gums, a little above the necks, up to its vault just
 * under the edge of the gums; its back edge arched, where a model of the jaw is cut.
 */
export const palateGeometry = (teeth: PlacedTooth[]): THREE.BufferGeometry => {
  const { ordered, middle, curve } = archCurve(teeth, 0);
  const vault = gumLevel(ordered, false) - 0.04;
  const depth = ordered.reduce((sum, t) => sum + t.spec.d, 0) / ordered.length;
  const along = 64;
  const rim: THREE.Vector3[] = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    const p = curve.getPointAt(u);
    rim.push(p.clone().addScaledVector(outwardAt(curve, u, p, middle), -(depth * 0.62 + 0.06) * 0.72).setY(p.y + 0.1));
  }
  // Across the back, from the last point on one side to the first on the other, arched upwards.
  const a = rim[rim.length - 1];
  const b = rim[0];
  const across = Math.max(8, Math.round((a.distanceTo(b) / curve.getLength()) * along));
  for (let i = 1; i < across; i++) {
    const t = i / across;
    const q = a.clone().lerp(b, t);
    q.y += (vault - q.y) * 0.85 * Math.sin(Math.PI * t) ** 0.6;
    rim.push(q);
  }
  const centre = rim.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(rim.length);
  const rings = 14;
  const positions: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const f = r / rings; // 0 at the rim, 1 at the top of the vault
    for (const p of rim) {
      const q = p.clone().lerp(centre, f);
      q.y = p.y + (vault - p.y) * Math.sin((Math.PI / 2) * f) ** 0.55;
      positions.push(q.x, q.y, q.z);
    }
  }
  const count = rim.length;
  const index: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < count; i++) {
      const p = r * count + i;
      const q = r * count + ((i + 1) % count);
      index.push(p, p + count, q, q, p + count, q + count);
    }
  }
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  // The top of the vault, where the rings meet, is one vertex: no seam in the light.
  geometry = mergeVertices(geometry, 1e-5);
  geometry.computeVertexNormals();
  return geometry;
};
