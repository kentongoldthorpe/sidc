// Terrain from elevation (D71): the slope of the ground, its mobility class for mechanized and armored
// forces (ATP 2-01.3 table B-2: unrestricted under 30 %, restricted 30 to 45 %, severely restricted
// over 45 %), and those classes as areas to draw: the first draft of a modified combined obstacle
// overlay. Slope is all elevation says: water, vegetation and roads are added by hand.
//
//   ElevationGrid { west, north, dx, dy (degrees per post), cols, rows, data: Float32Array (metres, NaN: none) }
//   slopePercent(grid)                    → Float32Array, per post
//   classify(slope, { restricted, severe }) → Uint8Array: 0 unrestricted, 1 restricted, 2 severely restricted
//   coarsen(classes, cols, rows, factor, share) → { classes, cols, rows }: blocks of factor × factor posts
//   regions(classes, cols, rows, level, minCells) → rings of block corners [[col, row], …]
//   mcooAreas(grid, options)              → { areas: [{ level, points: [{ lat, lng }], km2 }], stats }

const M_PER_DEG = 111_320;
export const SLOPE_CLASSES = Object.freeze({ restricted: 30, severe: 45 });
export const CLASS_NAMES = Object.freeze(['unrestricted', 'restricted', 'severely restricted']);

/** Slope in percent at each post (Horn's method over its eight neighbours); NaN at the edge and beside missing posts. */
export function slopePercent(grid) {
  const { cols, rows, data } = grid;
  const out = new Float32Array(cols * rows).fill(NaN);
  const sy = grid.dy * M_PER_DEG;
  for (let r = 1; r < rows - 1; r += 1) {
    const lat = grid.north - (r + 0.5) * grid.dy;
    const sx = grid.dx * M_PER_DEG * Math.cos((lat * Math.PI) / 180);
    for (let c = 1; c < cols - 1; c += 1) {
      const i = r * cols + c;
      const a = data[i - cols - 1]; const b = data[i - cols]; const d = data[i - cols + 1];
      const e = data[i - 1]; const f = data[i + 1];
      const g = data[i + cols - 1]; const h = data[i + cols]; const k = data[i + cols + 1];
      const dzdx = ((d + 2 * f + k) - (a + 2 * e + g)) / (8 * sx);
      const dzdy = ((g + 2 * h + k) - (a + 2 * b + d)) / (8 * sy);
      out[i] = Math.hypot(dzdx, dzdy) * 100; // NaN when any neighbour is
    }
  }
  return out;
}

/**
 * Relief shading: how lit each post is (0 dark to 255 bright) by a sun in the north-west (azimuth 315°,
 * 45° up, the convention of shaded maps), from the slope and the way it faces. The edge is flat grey.
 */
export function hillshade(grid, { azimuth = 315, altitude = 45, exaggeration = 2 } = {}) {
  const { cols, rows, data } = grid;
  const out = new Uint8Array(cols * rows).fill(180);
  const sy = grid.dy * M_PER_DEG;
  const az = ((360 - azimuth + 90) * Math.PI) / 180; const alt = (altitude * Math.PI) / 180;
  const sinAlt = Math.sin(alt); const cosAlt = Math.cos(alt);
  for (let r = 1; r < rows - 1; r += 1) {
    const sx = grid.dx * M_PER_DEG * Math.cos(((grid.north - (r + 0.5) * grid.dy) * Math.PI) / 180);
    for (let c = 1; c < cols - 1; c += 1) {
      const i = r * cols + c;
      const dzdx = (((data[i - cols + 1] + 2 * data[i + 1] + data[i + cols + 1]) - (data[i - cols - 1] + 2 * data[i - 1] + data[i + cols - 1])) / (8 * sx)) * exaggeration;
      const dzdy = (((data[i + cols - 1] + 2 * data[i + cols] + data[i + cols + 1]) - (data[i - cols - 1] + 2 * data[i - cols] + data[i - cols + 1])) / (8 * sy)) * exaggeration; // southwards, as rows run
      if (Number.isNaN(dzdx) || Number.isNaN(dzdy)) continue;
      const slope = Math.atan(Math.hypot(dzdx, dzdy));
      const aspect = Math.atan2(dzdy, -dzdx);
      const lit = sinAlt * Math.cos(slope) + cosAlt * Math.sin(slope) * Math.cos(az - aspect);
      out[i] = Math.max(0, Math.min(255, Math.round(lit * 255)));
    }
  }
  return out;
}

/** 0 unrestricted, 1 restricted, 2 severely restricted (a post with no slope is 0). */
export function classify(slope, { restricted = SLOPE_CLASSES.restricted, severe = SLOPE_CLASSES.severe } = {}) {
  const out = new Uint8Array(slope.length);
  for (let i = 0; i < slope.length; i += 1) out[i] = slope[i] >= severe ? 2 : slope[i] >= restricted ? 1 : 0;
  return out;
}

/** The class of a post outside the outline asked for: not ground of the area. */
export const OUTSIDE = 3;
/**
 * Marks the posts outside an outline [{ lat, lng }] (such as the area of operations) as OUTSIDE, row
 * by row between the outline's crossings. @returns {number} the posts inside
 */
export function maskOutside(classes, grid, polygon) {
  let inside = 0;
  for (let r = 0; r < grid.rows; r += 1) {
    const lat = grid.north - (r + 0.5) * grid.dy;
    const xs = [];
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
      const a = polygon[i]; const b = polygon[j];
      if ((a.lat > lat) !== (b.lat > lat)) xs.push(a.lng + ((b.lng - a.lng) * (lat - a.lat)) / (b.lat - a.lat));
    }
    xs.sort((p, q) => p - q);
    let k = 0; let isIn = false;
    for (let c = 0; c < grid.cols; c += 1) {
      const lng = grid.west + (c + 0.5) * grid.dx;
      while (k < xs.length && xs[k] <= lng) { isIn = !isIn; k += 1; }
      if (isIn) inside += 1; else classes[r * grid.cols + c] = OUTSIDE;
    }
  }
  return inside;
}

/**
 * Blocks of factor × factor posts: a block is severely restricted when at least `share` of its posts
 * are; restricted when at least `share` are restricted or worse. So scattered steep posts do not make
 * an obstacle, and a slope a vehicle cannot pick its way through does.
 */
export function coarsen(classes, cols, rows, factor, share = 0.5) {
  const C = Math.floor(cols / factor); const R = Math.floor(rows / factor);
  const out = new Uint8Array(C * R);
  const need = share * factor * factor;
  for (let r = 0; r < R; r += 1) for (let c = 0; c < C; c += 1) {
    let n1 = 0; let n2 = 0;
    for (let y = 0; y < factor; y += 1) for (let x = 0; x < factor; x += 1) {
      const v = classes[(r * factor + y) * cols + c * factor + x];
      if (v === 2) n2 += 1; else if (v === 1) n1 += 1;
    }
    out[r * C + c] = n2 >= need ? 2 : n1 + n2 >= need ? 1 : 0;
  }
  return { classes: out, cols: C, rows: R };
}

/**
 * What the app drafts into the MCOO layer (D71, D72), by colour: the drafted lines and areas carry no
 * label, so the colour is what says what each is, with the legend. `on`: drafted unless turned off.
 */
export const DRAFT_CLASSES = Object.freeze([
  { id: 'restricted', shape: 'area', kind: 'area', color: '#2e7d32', text: 'Restricted terrain' },
  { id: 'severe', shape: 'area', kind: 'area', color: '#8a4b08', text: 'Severely restricted terrain' },
  { id: 'water', shape: 'area', kind: 'area', color: '#1565c0', text: 'Water body', on: true },
  { id: 'dryLake', shape: 'area', kind: 'area', color: '#c2a14a', text: 'Dry lake or wash (seasonal)', on: true },
  { id: 'stream', shape: 'line', kind: 'line', color: '#1976d2', text: 'Stream or canal (perennial)', on: true },
  { id: 'wash', shape: 'line', kind: 'line', color: '#64b5f6', text: 'Wash (intermittent)', on: false },
  { id: 'roadMain', shape: 'line', kind: 'route', color: '#212121', text: 'Highway or connecting road', on: true },
  { id: 'roadLocal', shape: 'line', kind: 'route', color: '#757575', text: 'Local road', on: false },
  { id: 'track', shape: 'line', kind: 'route', color: '#a1887f', text: 'Track (4WD)', on: false },
].map(Object.freeze));
export const TERRAIN_COLORS = Object.freeze({ 1: DRAFT_CLASSES[0].color, 2: DRAFT_CLASSES[1].color });
const EARLIER_LABELS = new Set(['R', 'SR', 'RESTRICTED', 'SEVERELY RESTRICTED']); // drafts made before the legend
const LINE_KINDS = new Set(['line', 'route']);
/** The class of a line or area the app drafted: one of its colours for that shape, and no label of your own; else null. */
export function draftedClass(g) {
  if (g.label && !EARLIER_LABELS.has(g.label)) return null;
  const shape = g.kind === 'area' ? 'area' : LINE_KINDS.has(g.kind) ? 'line' : null;
  const color = (g.color ?? '').toLowerCase();
  return DRAFT_CLASSES.find((c) => c.shape === shape && c.kind === g.kind && c.color === color) ?? null;
}
/** The slope class (1 or 2) of a drafted area; else 0. */
export function draftedLevel(g) {
  const id = draftedClass(g)?.id;
  return id === 'restricted' ? 1 : id === 'severe' ? 2 : 0;
}
/** The legend entries a map, slide or overlay needs for these graphics: [{ id, color, text, line }], none without drafted items. */
export function terrainLegend(graphics = []) {
  const present = new Set(graphics.map((g) => draftedClass(g)?.id));
  return DRAFT_CLASSES.filter((c) => present.has(c.id)).map((c) => ({ id: c.id, level: c.id === 'restricted' ? 1 : c.id === 'severe' ? 2 : 0, color: c.color, text: c.text, line: c.shape === 'line' }));
}

const ringArea = (ring) => { let a = 0; for (let i = 0; i < ring.length; i += 1) { const p = ring[i]; const q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/**
 * The outer ring of each connected group (touching by a side) of blocks at `level` or above, as
 * block corners [col, row]; groups of fewer than `minCells` blocks are left out. Holes are not kept.
 * @returns {{ ring: number[][], cells: number }[]}
 */
export function regions(classes, cols, rows, level, minCells = 1) {
  const label = new Int32Array(cols * rows).fill(-1);
  const out = [];
  const stack = [];
  for (let start = 0; start < classes.length; start += 1) {
    if (classes[start] < level || label[start] !== -1) continue;
    const id = out.length + 1;
    const cells = [];
    stack.push(start); label[start] = id;
    while (stack.length) {
      const i = stack.pop(); cells.push(i);
      const c = i % cols; const r = (i - c) / cols;
      if (c > 0 && classes[i - 1] >= level && label[i - 1] === -1) { label[i - 1] = id; stack.push(i - 1); }
      if (c < cols - 1 && classes[i + 1] >= level && label[i + 1] === -1) { label[i + 1] = id; stack.push(i + 1); }
      if (r > 0 && classes[i - cols] >= level && label[i - cols] === -1) { label[i - cols] = id; stack.push(i - cols); }
      if (r < rows - 1 && classes[i + cols] >= level && label[i + cols] === -1) { label[i + cols] = id; stack.push(i + cols); }
    }
    if (cells.length < minCells) { out.push(null); continue; }
    // Its boundary: every side of a block with no block of the group beyond it, clockwise round the block.
    const inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && label[r * cols + c] === id;
    const next = new Map(); // corner → corners its edges go to
    const key = (c, r) => r * (cols + 1) + c;
    const edge = (c0, r0, c1, r1) => { const k = key(c0, r0); if (!next.has(k)) next.set(k, []); next.get(k).push([c1, r1]); };
    for (const i of cells) {
      const c = i % cols; const r = (i - c) / cols;
      if (!inside(c, r - 1)) edge(c, r, c + 1, r);
      if (!inside(c + 1, r)) edge(c + 1, r, c + 1, r + 1);
      if (!inside(c, r + 1)) edge(c + 1, r + 1, c, r + 1);
      if (!inside(c - 1, r)) edge(c, r + 1, c, r);
    }
    let best = null;
    for (const [k, list] of next) {
      while (list.length) {
        const ring = [[k % (cols + 1), Math.floor(k / (cols + 1))]];
        let to = list.pop();
        for (let guard = 0; guard < 4_000_000; guard += 1) {
          const kk = key(to[0], to[1]);
          if (kk === k) break;
          ring.push(to);
          const onward = next.get(kk);
          if (!onward?.length) break;
          to = onward.pop();
        }
        if (!best || Math.abs(ringArea(ring)) > Math.abs(ringArea(best))) best = ring; // the outer one is the largest
      }
    }
    out.push({ ring: best, cells: cells.length });
  }
  return out.filter(Boolean);
}

/** Fewer corners (Douglas–Peucker, in block units), keeping the shape within `tolerance`; a closed ring. */
export function simplifyRing(ring, tolerance) {
  // Drop the middle of straight runs first (the staircase of block sides).
  const pts = ring.filter((p, i) => { const a = ring[(i - 1 + ring.length) % ring.length]; const b = ring[(i + 1) % ring.length]; return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]); });
  if (pts.length <= 4 || tolerance <= 0) return pts;
  // Split at the two corners furthest apart, simplify each half.
  let far = 0; let d = -1;
  for (let i = 1; i < pts.length; i += 1) { const q = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (q > d) { d = q; far = i; } }
  const dp = (list) => {
    if (list.length < 3) return list;
    const [a, b] = [list[0], list.at(-1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let worst = 0; let at = 0;
    for (let i = 1; i < list.length - 1; i += 1) {
      const dist = Math.abs((b[0] - a[0]) * (a[1] - list[i][1]) - (a[0] - list[i][0]) * (b[1] - a[1])) / len;
      if (dist > worst) { worst = dist; at = i; }
    }
    if (worst <= tolerance) return [a, b];
    return [...dp(list.slice(0, at + 1)).slice(0, -1), ...dp(list.slice(at))];
  };
  const out = [...dp(pts.slice(0, far + 1)).slice(0, -1), ...dp([...pts.slice(far), pts[0]]).slice(0, -1)];
  return out.length >= 3 ? out : pts;
}

/**
 * The restricted and severely restricted ground of a grid, as areas.
 * @param {object} grid an ElevationGrid
 * @param {{ restricted?: number, severe?: number, block?: number (metres, default 150), minKm2?: number (default 0.5), maxPoints?: number, maxAreas?: number,
 *           within?: { lat, lng }[] (an outline, such as the area of operations: only the ground inside it is classed and drafted) }} options
 * @returns {{ classes: Uint8Array (per post: 0, 1, 2, or OUTSIDE), areas: { level: 1|2, points: { lat: number, lng: number }[], km2: number }[], stats: { km2: number, share: number[], block: number, posts: number, dropped: number } }}
 *   A restricted area is the ground that is restricted or worse (the severely restricted areas lie
 *   inside it, drawn over it). stats.share: of the posts, unrestricted / restricted / severely restricted.
 */
export function mcooAreas(grid, { restricted = SLOPE_CLASSES.restricted, severe = SLOPE_CLASSES.severe, block = 150, minKm2 = 0.5, maxPoints = 400, maxAreas = 150, within = null } = {}) {
  const classes = classify(slopePercent(grid), { restricted, severe });
  const inside = within?.length >= 3 ? maskOutside(classes, grid, within) : classes.length;
  const counts = [0, 0, 0, 0];
  for (const v of classes) counts[v] += 1;
  const midLat = grid.north - (grid.rows * grid.dy) / 2;
  const postX = grid.dx * M_PER_DEG * Math.cos((midLat * Math.PI) / 180); const postY = grid.dy * M_PER_DEG;
  const factor = Math.max(1, Math.round(block / Math.max(postX, postY)));
  const coarse = coarsen(classes, grid.cols, grid.rows, factor);
  const cellKm2 = (postX * factor * postY * factor) / 1e6;
  const minCells = Math.max(1, Math.round(minKm2 / cellKm2));
  const areas = [];
  let dropped = 0;
  for (const level of [1, 2]) {
    const found = regions(coarse.classes, coarse.cols, coarse.rows, level, minCells).sort((a, b) => b.cells - a.cells);
    dropped += Math.max(0, found.length - maxAreas);
    for (const { ring, cells } of found.slice(0, maxAreas)) {
      let tolerance = 0.75; let simple = simplifyRing(ring, tolerance);
      while (simple.length > maxPoints) { tolerance *= 1.5; simple = simplifyRing(ring, tolerance); }
      areas.push({ level, km2: Math.round(cells * cellKm2 * 10) / 10,
        points: simple.map(([c, r]) => ({ lat: Math.round((grid.north - r * factor * grid.dy) * 1e6) / 1e6, lng: Math.round((grid.west + c * factor * grid.dx) * 1e6) / 1e6 })) });
    }
  }
  const total = Math.max(1, inside);
  return { classes, areas, stats: { km2: Math.round((inside * postX * postY) / 1e6), share: counts.slice(0, 3).map((n) => n / total), block: Math.round(Math.max(postX, postY) * factor), posts: total, dropped } };
}
