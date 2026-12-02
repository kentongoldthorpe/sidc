// The area of operations (Epic 6 E6-6, D47): one per project, kept with its settings. Items outside it
// are flagged (never refused): a transposed grid digit usually puts a point kilometres away, outside
// the AO, where it shows at once.
//
//   ao = { name, points: LatLng[] }   a polygon of 3 to 200 points (WGS 84), in order
import { parseLatLng } from './lat-lng.js';
import { toUtmInZone, fromUtm, zoneOf } from './mgrs.js';
import { shapeOf } from './graphic.js';
import { isObject } from '../shared/values.js';

export const AO_NAME_MAX = 60;
export const AO_POINTS_MAX = 200;

/** Check an area of operations { name?, points } (points may be { lat, lng } or { mgrs }). */
export function parseAo(raw, field = 'ao') {
  if (!isObject(raw)) return { problems: [{ field, reason: 'must be an object { name?, points } (or null to clear it)' }] };
  const problems = Object.keys(raw).filter((k) => k !== 'name' && k !== 'points').map((k) => ({ field: `${field}.${k}`, reason: 'unknown field' }));
  const name = raw.name ?? '';
  if (typeof name !== 'string' || name.trim().length > AO_NAME_MAX) problems.push({ field: `${field}.name`, reason: `must be text of at most ${AO_NAME_MAX} characters` });
  if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length > AO_POINTS_MAX) {
    problems.push({ field: `${field}.points`, reason: `must be a list of 3 to ${AO_POINTS_MAX} points (two corners make a box: see boxAo)` });
    return { problems };
  }
  const points = raw.points.map((p, i) => {
    const parsed = parseLatLng(p, `${field}.points[${i}]`);
    if (parsed.problems) problems.push(...parsed.problems);
    return parsed.value;
  });
  return problems.length ? { problems } : { problems: [], value: { name: name.trim(), points } };
}

/**
 * A box from two opposite corners, square to the UTM grid of the first (as a map sheet is).
 * @returns {{ lat: number, lng: number }[]} SW, SE, NE, NW
 */
export function boxAo(a, b) {
  const zone = zoneOf(a.lat, a.lng);
  const hemisphere = a.lat < 0 ? 'S' : 'N';
  const [ua, ub] = [toUtmInZone(a, zone), toUtmInZone(b, zone)];
  const [e0, e1] = [Math.min(ua.easting, ub.easting), Math.max(ua.easting, ub.easting)];
  const [n0, n1] = [Math.min(ua.northing, ub.northing), Math.max(ua.northing, ub.northing)];
  return [[e0, n0], [e1, n0], [e1, n1], [e0, n1]].map(([easting, northing]) => fromUtm({ zone, hemisphere, easting, northing }));
}

/** Is a position inside (or on the edge of) the area? Ray casting in degrees; AOs are small. */
export function insideAo(position, ao) {
  const pts = ao.points;
  let inside = false;
  const { lat: y, lng: x } = position;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi, xj, yj] = [pts[i].lng, pts[i].lat, pts[j].lng, pts[j].lat];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * A COA's units, lines and areas with a point outside the AO.
 * @returns {{ kind: 'unit'|'line', id: string, name: string, position: { lat, lng } }[]} position: the first point outside
 */
export function itemsOutside(coa, ao) {
  if (!ao) return [];
  const out = [];
  for (const u of coa.symbols) if (!insideAo(u.position, ao)) out.push({ kind: 'unit', id: u.id, name: u.label, position: u.position });
  for (const g of coa.graphics) {
    const pts = shapeOf(g.kind) === 'circle' || shapeOf(g.kind) === 'sector' ? [g.center] : g.points;
    const first = pts.find((p) => !insideAo(p, ao));
    if (first) out.push({ kind: 'line', id: g.id, name: g.label, position: first });
  }
  return out;
}

// ---- the area of interest, as a rule of thumb (D77) ----

/**
 * The outline `metres` beyond a polygon: its hull, pushed out, with rounded corners (hollows in the
 * outline closer than the buffer fill in anyway). Worked in metres about the polygon's middle.
 * @param {{ lat: number, lng: number }[]} points @returns {{ lat: number, lng: number }[]} [] for fewer than 3 points or no distance
 */
export function bufferOutline(points, metres, { stepDegrees = 15 } = {}) {
  if (!Array.isArray(points) || points.length < 3 || !(metres > 0)) return [];
  const M = 111320; // metres per degree of latitude
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng0 = points.reduce((s, p) => s + p.lng, 0) / points.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map((p) => [(p.lng - lng0) * M * k, (p.lat - lat0) * M]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const hull = [...half(xy), ...half([...xy].reverse())]; // counter-clockwise
  if (hull.length < 3) return [];
  const out = [];
  const step = (stepDegrees * Math.PI) / 180;
  hull.forEach((v, i) => {
    const prev = hull[(i - 1 + hull.length) % hull.length];
    const next = hull[(i + 1) % hull.length];
    const a1 = Math.atan2(v[1] - prev[1], v[0] - prev[0]) - Math.PI / 2; // outward of the edge arriving
    let a2 = Math.atan2(next[1] - v[1], next[0] - v[0]) - Math.PI / 2; // outward of the edge leaving
    while (a2 < a1) a2 += 2 * Math.PI;
    const n = Math.max(1, Math.ceil((a2 - a1) / step));
    for (let j = 0; j <= n; j += 1) { const a = a1 + ((a2 - a1) * j) / n; out.push([v[0] + metres * Math.cos(a), v[1] + metres * Math.sin(a)]); }
  });
  return out.map(([x, y]) => ({ lat: lat0 + y / M, lng: lng0 + x / (M * k) }));
}

/**
 * The longest indirect-fire system in the orders of battle: the usual distance to push the area of
 * interest out from the area of operations. Units' equipment is looked up in the systems catalogue
 * by name; a unit's own weapons count too.
 * @returns {{ name: string, range: number, unit: string } | null}
 */
export function longestIndirectFire(orbats = [], systems = []) {
  const byName = new Map(systems.filter((s) => s.role === 'indirect' && s.maxRange > 0).map((s) => [s.name.trim().toLowerCase(), s]));
  let best = null;
  const take = (name, range, unit) => { if (!best || range > best.range) best = { name, range, unit }; };
  for (const u of orbats.flatMap((o) => o.units ?? [])) {
    for (const e of u.details?.equipment ?? []) { const s = byName.get(e.name.trim().toLowerCase()); if (s) take(s.name, s.maxRange, u.label); }
    for (const w of u.weapons ?? []) if (w.role === 'indirect' && w.maxRange > 0) take(w.name ?? 'weapon', w.maxRange, u.label);
  }
  return best;
}
