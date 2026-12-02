// Water and roads for the MCOO (D72): the streams, water bodies and roads of the USGS topo map data,
// classed, cut to the area, joined end to end and thinned, as lines and areas to draft into the
// layer beside the slope classes (terrain.js). Pure: works on { points: [[lng, lat], …] } and
// { rings: [[[lng, lat], …], …] } with the data's own codes.
//
//   roadClass(frc), flowClass(ftype, fcode), waterClass(ftype, fcode) → a DRAFT_CLASSES id, or null
//   draftFeatures(data, { bbox, classes, tolerance?, minKm2?, maxPoints? }) → { items, counts }
//     items: [{ id (class), kind, color, points: [{ lat, lng }] }]
import { DRAFT_CLASSES } from './terrain.js';

/** The National Map's road classes: 1 controlled-access highway, 2 secondary highway, 3 local connecting road, 4 local road, 5 ramp, 6 4WD. */
export function roadClass(frc) {
  if (frc === 1 || frc === 2 || frc === 3 || frc === 5) return 'roadMain';
  if (frc === 4) return 'roadLocal';
  if (frc === 6) return 'track';
  return null; // ferries, tunnels, unclassed
}
/** NHD flowlines: 460 stream or river (46006 perennial; 46003 intermittent, 46007 ephemeral), 336 canal or ditch. Paths through water bodies, pipelines and connectors are left out. */
export function flowClass(ftype, fcode) {
  if (ftype === 336) return 'stream';
  if (ftype === 460) return fcode === 46006 ? 'stream' : 'wash';
  return null;
}
/** NHD water bodies and areas: lakes, ponds and reservoirs that hold water; playas, washes and intermittent lakes as seasonal. */
export function waterClass(ftype, fcode) {
  if (ftype === 361 || ftype === 484) return 'dryLake'; // playa; wash
  if (ftype === 390) return fcode === 39001 || fcode === 39005 || fcode === 39006 ? 'dryLake' : 'water'; // lake or pond: intermittent ones are seasonal
  if (ftype === 436 || ftype === 466 || ftype === 460 || ftype === 493) return 'water'; // reservoir, swamp or marsh, river (as an area), estuary
  return null;
}

const key = (p) => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;
const inside = (p, b) => p[0] >= b.west && p[0] <= b.east && p[1] >= b.south && p[1] <= b.north;

/** The runs of a line that are inside the area (a point outside ends a run). */
export function clipLine(points, bbox) {
  const runs = []; let run = [];
  for (const p of points) { if (inside(p, bbox)) run.push(p); else { if (run.length > 1) runs.push(run); run = []; } }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** An outline cut to the area (Sutherland–Hodgman against its four edges); [] when none of it is inside. */
export function clipRing(ring, bbox) {
  const edges = [
    [(p) => p[0] >= bbox.west, (a, b) => [bbox.west, a[1] + ((b[1] - a[1]) * (bbox.west - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= bbox.east, (a, b) => [bbox.east, a[1] + ((b[1] - a[1]) * (bbox.east - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= bbox.south, (a, b) => [a[0] + ((b[0] - a[0]) * (bbox.south - a[1])) / (b[1] - a[1]), bbox.south]],
    [(p) => p[1] <= bbox.north, (a, b) => [a[0] + ((b[0] - a[0]) * (bbox.north - a[1])) / (b[1] - a[1]), bbox.north]],
  ];
  let out = key(ring[0]) === key(ring.at(-1)) ? ring.slice(0, -1) : ring;
  for (const [isIn, cross] of edges) {
    const input = out; out = [];
    for (let i = 0; i < input.length; i += 1) {
      const a = input[i]; const b = input[(i + 1) % input.length];
      if (isIn(a)) { out.push(a); if (!isIn(b)) out.push(cross(a, b)); } else if (isIn(b)) out.push(cross(a, b));
    }
    if (out.length < 3) return [];
  }
  return out;
}

/**
 * Lines joined end to end, so a road is one line and not hundreds: where exactly two meet (a road cut
 * at a map sheet's edge, a stream in segments) and, with `through`, at a junction too, along the pair
 * that runs straightest through it (within `bend` degrees of straight on): the road goes on, the side
 * street stops. Without `through`, lines meeting three or more at a point stay apart.
 */
export function chainLines(lines, { through = false, bend = 30 } = {}) {
  // Each line has two ends: 2i its start, 2i + 1 its end. partner[e]: the end it carries on into.
  const at = new Map();
  lines.forEach((l, i) => { for (const e of [0, 1]) { const k = key(e ? l.at(-1) : l[0]); at.set(k, [...(at.get(k) ?? []), i * 2 + e]); } });
  const partner = new Int32Array(lines.length * 2).fill(-1);
  const away = (e) => { const l = lines[e >> 1]; const [a, b] = e & 1 ? [l.at(-1), l.at(-2)] : [l[0], l[1]]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const limit = -Math.cos((bend * Math.PI) / 180);
  for (const ends of at.values()) {
    if (ends.length === 2) { if (ends[0] >> 1 !== ends[1] >> 1) { partner[ends[0]] = ends[1]; partner[ends[1]] = ends[0]; } continue; }
    if (!through || ends.length < 3 || ends.length > 8) continue;
    const dirs = ends.map(away);
    const pairs = [];
    for (let i = 0; i < ends.length; i += 1) for (let j = i + 1; j < ends.length; j += 1) pairs.push([dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1], i, j]); // -1: straight on
    pairs.sort((x, y) => x[0] - y[0]);
    const taken = new Set();
    for (const [dot, i, j] of pairs) {
      if (dot > limit) break;
      if (taken.has(i) || taken.has(j) || ends[i] >> 1 === ends[j] >> 1) continue;
      taken.add(i); taken.add(j);
      partner[ends[i]] = ends[j]; partner[ends[j]] = ends[i];
    }
  }
  const used = new Uint8Array(lines.length);
  const out = [];
  for (let start = 0; start < lines.length; start += 1) {
    if (used[start]) continue;
    used[start] = 1;
    let chain = [...lines[start]];
    for (let p = partner[start * 2 + 1]; p >= 0 && !used[p >> 1];) { // onwards from its end
      const j = p >> 1; used[j] = 1;
      chain = chain.concat((p & 1 ? [...lines[j]].reverse() : lines[j]).slice(1));
      p = partner[j * 2 + (p & 1 ? 0 : 1)];
    }
    for (let p = partner[start * 2]; p >= 0 && !used[p >> 1];) { // and back from its start
      const j = p >> 1; used[j] = 1;
      chain = (p & 1 ? lines[j] : [...lines[j]].reverse()).slice(0, -1).concat(chain);
      p = partner[j * 2 + (p & 1 ? 0 : 1)];
    }
    out.push(chain);
  }
  return out;
}

/** Whether a point [lng, lat] is inside an outline [{ lat, lng }] (crossings to the east: even is outside). */
export function insidePolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i]; const b = polygon[j];
    if ((a.lat > p[1]) !== (b.lat > p[1]) && p[0] < a.lng + ((b.lng - a.lng) * (p[1] - a.lat)) / (b.lat - a.lat)) inside = !inside;
  }
  return inside;
}
/** The runs of a line inside an outline (each run from its first point inside to its last). */
export function clipLineTo(points, polygon) {
  const runs = []; let run = [];
  for (const p of points) { if (insidePolygon(p, polygon)) run.push(p); else { if (run.length > 1) runs.push(run); run = []; } }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** Fewer points (Douglas–Peucker), keeping the line within `tolerance` degrees of where it was. */
export function simplifyLine(points, tolerance) {
  if (points.length < 3 || tolerance <= 0) return points;
  const keep = new Uint8Array(points.length); keep[0] = 1; keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a]; const [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-12;
    let worst = 0; let at = -1;
    for (let i = a + 1; i < b; i += 1) { const d = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / len; if (d > worst) { worst = d; at = i; } }
    if (worst > tolerance && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** The same for a closed outline (no repeated end point): split at the point furthest from the first, each half thinned. */
export function simplifyOutline(ring, tolerance) {
  if (ring.length < 5) return ring;
  let far = 1; let d = -1;
  for (let i = 1; i < ring.length; i += 1) { const q = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (q > d) { d = q; far = i; } }
  return [...simplifyLine(ring.slice(0, far + 1), tolerance).slice(0, -1), ...simplifyLine([...ring.slice(far), ring[0]], tolerance).slice(0, -1)];
}

const lengthKm = (points) => { let m = 0; for (let i = 1; i < points.length; i += 1) m += Math.hypot((points[i][0] - points[i - 1][0]) * Math.cos((points[i][1] * Math.PI) / 180), points[i][1] - points[i - 1][1]) * 111.32; return m; };
const ringKm2 = (ring) => { let a = 0; for (let i = 0; i < ring.length; i += 1) { const p = ring[i]; const q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2) * 111.32 * 111.32 * Math.cos((ring[0][1] * Math.PI) / 180); };
const geo = (p) => ({ lat: Math.round(p[1] * 1e6) / 1e6, lng: Math.round(p[0] * 1e6) / 1e6 });

/**
 * @param {{ roads?: object[], flowlines?: object[], waterbodies?: object[], waterAreas?: object[] }} data several sheets' together
 * @param {{ bbox: { west, south, east, north }, classes?: string[] (ids to draft; default: those on), tolerance?: number (metres, default 25),
 *           minKm?: number (lines shorter are left out, default 0.5; washes 3: there are thousands), minKm2?: number (default 0.05),
 *           maxPoints?: number (default 400), maxItems?: number (default 600: the longest lines and largest areas are kept),
 *           localKm?: number (local roads shorter are left out, default 2: the streets of a town go, the road across the desert stays),
 *           within?: { lat, lng }[] (an outline, such as the area of operations: lines are cut to it, areas kept when part of them is inside) }} options
 * @returns {{ items: { id: string, kind: string, color: string, points: { lat, lng }[] }[], counts: Record<string, { found: number, drafted: number }>, dropped: number }}
 *   counts.found: features of that class in the area (so a class that is off still says what it would add).
 */
export function draftFeatures(data, { bbox, classes = DRAFT_CLASSES.filter((c) => c.on).map((c) => c.id), tolerance = 25, minKm = 0.5, washKm = 3, localKm = 2, minKm2 = 0.05, maxPoints = 400, maxItems = 600, within = null } = {}) {
  const cut = (points) => (within ? clipLine(points, bbox).flatMap((run) => clipLineTo(run, within)) : clipLine(points, bbox));
  const tol = tolerance / 111_320;
  const byClass = new Map(DRAFT_CLASSES.map((c) => [c.id, { c, lines: [], rings: [] }]));
  for (const r of data.roads ?? []) { const id = roadClass(r.frc); if (id) byClass.get(id).lines.push(...cut(r.points)); }
  for (const f of data.flowlines ?? []) { const id = flowClass(f.ftype, f.fcode); if (id) byClass.get(id).lines.push(...cut(f.points)); }
  for (const w of [...(data.waterbodies ?? []), ...(data.waterAreas ?? [])]) {
    const id = waterClass(w.ftype, w.fcode);
    const outer = w.rings.reduce((best, r) => (!best || r.length > best.length ? r : best), null); // its outline; islands are not kept
    const ring = id && outer ? clipRing(outer, bbox) : [];
    if (ring.length >= 3 && (!within || ring.some((p) => insidePolygon(p, within)))) byClass.get(id).rings.push(ring);
  }
  const items = []; const counts = {};
  for (const [id, { c, lines, rings }] of byClass) {
    const on = classes.includes(id);
    counts[id] = { found: lines.length + rings.length, drafted: 0 };
    if (!on) continue;
    if (c.shape === 'line') {
      // The same line arrives once per sheet at a sheet's edge, and each segment separately: one of each, joined.
      const seen = new Set();
      const unique = lines.filter((l) => { const k = [key(l[0]), key(l.at(-1)), l.length].sort().join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
      const isRoad = c.kind === 'route'; // a road runs on through its junctions; a stream does not
      for (const chain of chainLines(unique, { through: isRoad })) {
        const km = lengthKm(chain);
        if (km < (id === 'wash' ? Math.max(minKm, washKm) : id === 'roadLocal' ? Math.max(minKm, localKm) : minKm)) continue;
        let t = tol; let simple = simplifyLine(chain, t);
        while (simple.length > maxPoints) { t *= 1.5; simple = simplifyLine(chain, t); }
        items.push({ id, kind: c.kind, color: c.color, points: simple.map(geo), size: km });
        counts[id].drafted += 1;
      }
    } else {
      const seen = new Set();
      for (const ring of rings) {
        const km2 = ringKm2(ring);
        if (km2 < minKm2) continue;
        const k = `${key(ring[0])}|${ring.length}`;
        if (seen.has(k)) continue; // a lake across two sheets comes with both: its parts differ, a repeat does not
        seen.add(k);
        const open = key(ring[0]) === key(ring.at(-1)) ? ring.slice(0, -1) : ring;
        let t = tol; let simple = simplifyOutline(open, t);
        while (simple.length > maxPoints) { t *= 1.5; simple = simplifyOutline(open, t); }
        if (simple.length < 3) continue;
        items.push({ id, kind: c.kind, color: c.color, points: simple.map(geo), size: km2 * 4 });
        counts[id].drafted += 1;
      }
    }
  }
  // Too many to be an overlay: keep the longest lines and largest areas, class by class in proportion.
  let dropped = 0;
  let kept = items;
  if (items.length > maxItems) {
    const share = maxItems / items.length;
    kept = [];
    for (const c of DRAFT_CLASSES) {
      const mine = items.filter((i) => i.id === c.id).sort((a, b) => b.size - a.size);
      const keep = Math.max(Math.min(mine.length, 10), Math.floor(mine.length * share));
      kept.push(...mine.slice(0, keep));
      counts[c.id].drafted = Math.min(mine.length, keep);
    }
    dropped = items.length - kept.length;
  }
  return { items: kept.map(({ size: _size, ...i }) => i), counts, dropped };
}
