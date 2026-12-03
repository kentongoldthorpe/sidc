// Avenues of approach and mobility corridors as drawn on a modified combined obstacle overlay (D87).
//   An avenue of approach is a path; it is drawn as a hollow arrow along it.
//   A mobility corridor is a width measured across a gap (two points). Its symbol lies along the
//   corridor, at right angles to that width: two shafts ending in open chevrons, with the mark of
//   the size of unit the width takes between them (>-||-<).
// Both are worked out on a flat plane through the first point (metres east and north), which is
// exact enough over the few tens of kilometres a symbol covers, and given back as lat/lng lines, so
// the map, the slides and anything else that draws lines can draw them.
import { EARTH_RADIUS, distance } from './geodesy.js';

/**
 * The narrowest width (metres) that takes each size of unit, widest first: the doctrinal table
 * "Typical widths of mobility corridors" (division 6 km, brigade 3 km, battalion 1.5 km,
 * company 500 m), checked against the table the user supplied. Below a company's width the app
 * shows a platoon, which the table does not list. A corridor's own `annotation` overrides the
 * size (see corridorSize).
 */
export const CORRIDOR_SIZES = Object.freeze([
  Object.freeze({ size: 'division', marks: 'XX', min: 6000 }),
  Object.freeze({ size: 'brigade', marks: 'X', min: 3000 }),
  Object.freeze({ size: 'battalion', marks: 'II', min: 1500 }),
  Object.freeze({ size: 'company', marks: 'I', min: 500 }),
  Object.freeze({ size: 'platoon', marks: '•••', min: 0 }),
]);
const ALIASES = Object.freeze({ div: 'division', bde: 'brigade', regiment: 'brigade', rgt: 'brigade', bn: 'battalion', co: 'company', coy: 'company', plt: 'platoon', '...': 'platoon' });

/** A size typed by hand ("X", "II", "BN", "brigade"…), or null when the text is not a size. */
export function readCorridorSize(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  return CORRIDOR_SIZES.find((s) => s.marks === t.toUpperCase() || s.marks === t || s.size === lower || s.size === ALIASES[lower]) ?? null;
}

/** The size of unit a corridor `metres` wide takes; a size typed as `override` wins. */
export const corridorSize = (metres, override = '') => readCorridorSize(override) ?? CORRIDOR_SIZES.find((s) => metres >= s.min);

/** A flat plane through `origin`: metres east (x) and north (y). */
export function plane(origin) {
  const k = (Math.PI / 180) * EARTH_RADIUS;
  const kx = k * Math.cos((origin.lat * Math.PI) / 180);
  return {
    to: (p) => ({ x: (p.lng - origin.lng) * kx, y: (p.lat - origin.lat) * k }),
    from: ({ x, y }) => ({ lat: origin.lat + y / k, lng: origin.lng + x / kx }),
  };
}
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b, s = 1) => ({ x: a.x + b.x * s, y: a.y + b.y * s });
const len = (v) => Math.hypot(v.x, v.y);
const unit = (v) => { const l = len(v) || 1; return { x: v.x / l, y: v.y / l }; };
const left = (v) => ({ x: -v.y, y: v.x });

/** The width a corridor's points measure: from its first point to its last. */
export const corridorWidth = (points) => (points.length < 2 ? 0 : distance(points[0], points.at(-1)));

/**
 * A mobility corridor's symbol from the two ends of its measured width.
 * @param {{ lat: number, lng: number }[]} points  the width: first and last point
 * @param {string} [override]  a size typed by hand
 * @returns {{ width: number, size: object, lines: { lat, lng }[][], dots: { lat, lng }[] } | null}
 *   lines: the two shafts, the four chevron arms and the size's strokes; dots: a platoon's three dots
 */
export function corridorSymbol(points, override = '') {
  if (points.length < 2) return null;
  const pl = plane(points[0]);
  const a = pl.to(points[0]);
  const b = pl.to(points.at(-1));
  const width = len(sub(b, a));
  if (!(width > 0)) return null;
  const size = corridorSize(corridorWidth(points), override);
  const across = unit(sub(b, a));
  const along = left(across); // the way the corridor runs
  const mid = add(a, sub(b, a), 0.5);
  const L = Math.min(width * 0.7, 2500); // the symbol's length along the corridor: most of the width, but no giant across a wide gap
  const at = (u, v) => add(add(mid, along, u * L), across, v * L);
  const tick = 0.11; // half the height of a stroke
  const lines = [];
  const dots = [];
  let gap; // half the space the marks take between the shafts
  if (size.marks === 'I') { gap = 0.05; lines.push([at(0, -tick), at(0, tick)]); }
  else if (size.marks === 'II') { gap = 0.09; for (const u of [-0.035, 0.035]) lines.push([at(u, -tick), at(u, tick)]); }
  else if (size.marks === 'X' || size.marks === 'XX') {
    const s = 0.07;
    const centres = size.marks === 'X' ? [0] : [-0.085, 0.085];
    gap = size.marks === 'X' ? 0.11 : 0.19;
    for (const c of centres) lines.push([at(c - s, -tick), at(c + s, tick)], [at(c - s, tick), at(c + s, -tick)]);
  } else { gap = 0.13; for (const u of [-0.07, 0, 0.07]) dots.push(at(u, 0)); }
  const half = 0.5;
  const arm = 0.13;
  for (const sign of [-1, 1]) {
    lines.push([at(sign * gap, 0), at(sign * half, 0)]);
    // An open chevron at each end, opening away from the middle: >-  -<
    lines.push([at(sign * (half + arm), -arm), at(sign * half, 0), at(sign * (half + arm), arm)]);
  }
  return { width: corridorWidth(points), size, lines: lines.map((l) => l.map(pl.from)), dots: dots.map(pl.from) };
}

/** Where a polyline (plane points) is `d` along it: the point and the direction there. */
function alongPath(pts, d) {
  let left0 = d;
  for (let i = 1; i < pts.length; i++) {
    const seg = len(sub(pts[i], pts[i - 1]));
    if (left0 <= seg || i === pts.length - 1) return { at: add(pts[i - 1], unit(sub(pts[i], pts[i - 1])), Math.min(left0, seg)), index: i, dir: unit(sub(pts[i], pts[i - 1])) };
    left0 -= seg;
  }
  return null;
}

/**
 * An avenue of approach as a hollow arrow along its path: one open line from the tail up one side,
 * round the arrowhead and back down the other. The arrow is as wide as a twelfth of the path's
 * length, between 150 m and 3 km: wide enough to hold its name at the scale the path is read at.
 * @param {{ lat: number, lng: number }[]} points
 * @returns {{ outline: { lat, lng }[], halfWidth: number } | null}
 */
export function avenueOutline(points) {
  if (points.length < 2) return null;
  const pl = plane(points[0]);
  const raw = points.map(pl.to).filter((p, i, all) => i === 0 || len(sub(p, all[i - 1])) > 0);
  if (raw.length < 2) return null;
  const total = raw.slice(1).reduce((n, p, i) => n + len(sub(p, raw[i])), 0);
  const hw = Math.min(1500, Math.max(75, total / 24));
  const headLength = Math.min(total * 0.45, hw * 3.2);
  // The shaft: the path up to where the arrowhead starts.
  const cut = alongPath(raw, total - headLength);
  const shaft = [...raw.slice(0, cut.index), cut.at].filter((p, i, all) => i === 0 || len(sub(p, all[i - 1])) > 1e-6);
  const tip = raw.at(-1);
  const headDir = unit(sub(tip, cut.at));
  // Each shaft point pushed out to one side; at a bend, along the bisector (limited, so a sharp bend does not spike).
  const side = (sign) => shaft.map((p, i) => {
    const before = i > 0 ? unit(sub(p, shaft[i - 1])) : null;
    const after = i < shaft.length - 1 ? unit(sub(shaft[i + 1], p)) : headDir;
    const n1 = left(before ?? after);
    const n2 = left(after);
    const bis = unit(add(n1, n2));
    const scale = Math.min(2.5, 1 / Math.max(0.4, bis.x * n1.x + bis.y * n1.y));
    return add(p, bis, sign * hw * scale);
  });
  const n = left(headDir);
  const outline = [...side(1), add(cut.at, n, hw * 2.1), tip, add(cut.at, n, -hw * 2.1), ...side(-1).reverse()];
  return { outline: outline.map(pl.from), halfWidth: hw };
}
