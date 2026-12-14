// Slide layout: COA + frame + marking + DTG + rendered symbols → a display list of plain drawing
// items in slide pixels. Pure (no DOM): the display list is the boundary to the painters (PNG now;
// SVG / .pptx later can reuse it).
//
//   ┌────────────────────── classification banner ──────────────────────┐
//   │ COA name                                                DTG …     │  ← metadata strip on top
//   ├───────────────────────────────────────────────────────┬──────────┤
//   │ map: full width, edge to edge; the frame fills it     │ Legend   │  ← legend box over the corner
//   │ exactly (grid, units)                                 │ ▭ A/1-5  │    that hides the fewest units
//   │                                                       └──────────┤
//   └────────────────────── classification banner ──────────────────────┘
import { coaFingerprint } from '../../domain/coa-changes.js';
import { textColorOn, withAlpha } from './colors.js';
import { graphicColor, graphicText, shapeOf, isDashed } from '../../domain/graphic.js';
import { isObstacle, obstacleSymbol } from '../../domain/obstacle.js';
import { sectorOutlineGeo, destination } from '../../domain/geodesy.js';
import { coverageGraphics } from '../../domain/weapon.js';
import { terrainLegend } from '../../domain/terrain.js';
import { tilesFor } from './basemaps.js';
import { mgrsGridLines, gridLineLabel, toMgrs } from '../../domain/mgrs.js';
import { avenueOutline, corridorSymbol } from '../../domain/mobility.js';
import { TASKS, isTask, taskSymbol, sizeTyped as sizeIsTyped } from '../../domain/tactical-task.js';

const HVT_COLOR = '#c8102e';
import { wrapLng } from '../../shared/values.js';

export const SLIDE_SIZES = Object.freeze({ '16:9': [1920, 1080], '2:1': [1920, 960], '4:3': [1600, 1200], '5:4': [1500, 1200] });

export const COLORS = Object.freeze({ background: '#ffffff', text: '#1c1f1a', muted: '#5b6157', map: '#e6e8e1', grid: '#c4c8bf', border: '#a9ada3' });
const GRID_STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30];
const GRID_SPACING_PX = 140;
/** The grids a map slide can carry (D116). */
export const SLIDE_GRIDS = Object.freeze({ latlng: 'Latitude and longitude', mgrs: 'MGRS', none: 'None' });
const MGRS_SPACINGS = [100, 1000, 10000, 100000];
const MGRS_MIN_PX = 45; // the closest MGRS lines are drawn, at 1080 high
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "230215ZNOV26": day, hour, minute, Z (UTC), month, two-digit year. */
export function formatDtg(iso) {
  const d = new Date(iso);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}Z${MONTHS[d.getUTCMonth()]}${two(d.getUTCFullYear() % 100)}`;
}

/** "coa-1-envelopment_230215ZNOV26.png" (or another extension, for data files) */
export function slideFileName(name, dtg, extension = 'png') {
  const slug = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug || 'coa'}_${dtg}.${extension}`;
}

// ---- Web Mercator in "world pixels" for a world `size` px wide ----
const mercX = (lng, size) => ((lng + 180) / 360) * size;
const mercY = (lat, size) => {
  const phi = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2) * size;
};
const lngAt = (x, size) => (x / size) * 360 - 180;
const latAt = (y, size) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;

const decimalsFor = (step) => (step >= 1 ? 0 : String(step).split('.')[1].length);
const degrees = (value, step, positive, negative) => {
  const text = Math.abs(value).toFixed(decimalsFor(step));
  return Number(text) === 0 ? `${text}°` : `${text}°${value > 0 ? positive : negative}`;
};
const linesBetween = (from, to, step) => {
  const out = [];
  for (let i = Math.ceil(from / step); i * step <= to; i++) out.push(Number((i * step).toFixed(6)));
  return out;
};

// ---- graphics ----
/** The point halfway along a polyline (by length). */
export function halfway(points) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const t = lengths[i] === 0 ? 0 : left / lengths[i];
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    }
    left -= lengths[i];
  }
  return points[0];
}

/**
 * Display items for one graphic: its path, an arrowhead for an axis of advance, its label, and a
 * line's annotation above the label.
 * @returns {{ shapes: object[], labels: object[] }}
 */
function graphicItems(graphic, toSlide, k, inMap, { weapon = false } = {}) {
  const shape = shapeOf(graphic.kind);
  const color = graphicColor(graphic);
  if (shape === 'point') { // a ring marker, its code and name to the right (CP 1)
    const c = toSlide(graphic.points[0].lat, graphic.points[0].lng);
    const r = 12 * k;
    const ring = Array.from({ length: 24 }, (_, i) => ({ x: c.x + r * Math.cos((i / 24) * 2 * Math.PI), y: c.y + r * Math.sin((i / 24) * 2 * Math.PI) }));
    const at = { x: c.x + r + 8 * k, y: c.y };
    return {
      shapes: [{ kind: 'path', role: 'graphic', id: graphic.id, points: ring, closed: true, color, width: 4 * k, dash: null, fill: graphic.kind === 'mine' ? color : withAlpha(color, 0.3) }],
      labels: inMap(c) ? [{ kind: 'text', role: 'graphic-label', id: graphic.id, x: at.x, y: at.y, text: graphicText(graphic), size: 20 * k, weight: 700, color: COLORS.text, align: 'left', halo: '#ffffff' }] : [],
    };
  }
  const geo = shape === 'circle' ? sectorOutlineGeo(graphic.center, { radius: graphic.radius, bearing: 0, arc: 360 }, 3.75) // a geodesic circle
    : shape === 'sector' ? sectorOutlineGeo(graphic.center, graphic)
      : graphic.points;
  const points = geo.map((p) => toSlide(p.lat, p.lng));
  const closed = shape !== 'line';
  const shapes = [{
    kind: 'path', role: weapon ? 'unit-coverage' : 'graphic', id: graphic.id, points, closed, color, width: (weapon ? 2.5 : 5) * k,
    dash: isDashed(graphic) ? [18 * k, 10 * k] : null,
    fill: shape === 'area' || shape === 'sector' ? withAlpha(color, shape === 'sector' ? 0.1 : 0.12) : shape === 'circle' ? withAlpha(color, 0.05) : null,
  }];
  // An avenue of approach is its hollow arrow, a mobility corridor its symbol over the dotted width (D87).
  const flat = (list) => list.map((p) => toSlide(p.lat, p.lng));
  if (graphic.kind === 'avenueOfApproach') {
    const arrow = avenueOutline(graphic.points);
    if (arrow) shapes.splice(0, 1, { kind: 'path', role: 'graphic-avenue', id: graphic.id, points: flat(arrow.outline), closed: false, color, width: 4 * k, dash: null, fill: null });
  }
  if (graphic.kind === 'mobilityCorridor') {
    const symbol = corridorSymbol(graphic.points, graphic.annotation);
    if (symbol) {
      shapes[0] = { ...shapes[0], width: 2 * k, dash: [3 * k, 7 * k], color: withAlpha(color, 0.6) };
      for (const line of symbol.lines) shapes.push({ kind: 'path', role: 'graphic-corridor', id: graphic.id, points: flat(line), closed: false, color, width: 4 * k, dash: null, fill: null });
      for (const dot of symbol.dots) {
        const c = toSlide(dot.lat, dot.lng);
        shapes.push({ kind: 'path', role: 'graphic-corridor', id: graphic.id, closed: true, color, width: 1, dash: null, fill: color,
          points: Array.from({ length: 12 }, (_, i) => ({ x: c.x + 4 * k * Math.cos((i / 12) * 2 * Math.PI), y: c.y + 4 * k * Math.sin((i / 12) * 2 * Math.PI) })) });
      }
    }
  }
  if (isObstacle(graphic.kind)) { // wire and mines (D112): crosses or loops along the line, three mines in a minefield
    const marks = obstacleSymbol(graphic.kind, graphic.points);
    for (const line of marks.lines) shapes.push({ kind: 'path', role: 'graphic-obstacle', id: graphic.id, points: flat(line), closed: false, color, width: 3 * k, dash: null, fill: null });
    for (const ring of marks.filled) shapes.push({ kind: 'path', role: 'graphic-obstacle', id: graphic.id, points: flat(ring), closed: true, color, width: 1, dash: null, fill: color });
  }
  // A tactical task is its symbol, not its points (D88).
  const task = isTask(graphic.kind) ? taskSymbol(graphic.kind, graphic.points, graphic.annotation) : null;
  if (task) {
    shapes.splice(0, 1, ...task.lines.map((line, i) => ({ kind: 'path', role: 'graphic-task', id: graphic.id, points: flat(line), closed: false, color, width: 4 * k,
      dash: task.dashed ? [18 * k, 10 * k] : null, fill: task.hollow && i === 0 ? 'rgba(255, 255, 255, 0.4)' : null })));
    for (const dot of task.dots) {
      const c = toSlide(dot.lat, dot.lng);
      shapes.push({ kind: 'path', role: 'graphic-task', id: graphic.id, closed: true, color, width: 1, dash: null, fill: color,
        points: Array.from({ length: 12 }, (_, i) => ({ x: c.x + 4 * k * Math.cos((i / 12) * 2 * Math.PI), y: c.y + 4 * k * Math.sin((i / 12) * 2 * Math.PI) })) });
    }
  }
  if (graphic.kind === 'axisOfAdvance') {
    const end = points.at(-1);
    const prev = points.at(-2);
    const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
    const u = { x: (end.x - prev.x) / len, y: (end.y - prev.y) / len };
    const length = 28 * k;
    const half = 12 * k;
    const base = { x: end.x - u.x * length, y: end.y - u.y * length };
    shapes.push({
      kind: 'path', role: 'graphic-arrow', id: graphic.id, closed: true, color, width: 1, dash: null, fill: color,
      points: [end, { x: base.x - u.y * half, y: base.y + u.x * half }, { x: base.x + u.y * half, y: base.y - u.x * half }],
    });
  }
  const labels = [];
  const faint = graphic.emphasis === 'faint';
  // A weapon range says what it is from and its reach, in its colour, subdued (D83).
  const said = weapon
    ? { role: 'range-label', text: graphic.caption ?? '', size: (faint ? 11 : 13) * k, weight: faint ? 400 : 600, color: withAlpha(color, faint ? 0.55 : 0.85), halo: 'rgba(255, 255, 255, 0.7)' }
    : { role: 'graphic-label', text: graphicText(graphic), size: 20 * k, weight: 700, color: COLORS.text, halo: '#ffffff' };
  if (said.text) {
    const at = task ? toSlide(task.textAt.lat, task.textAt.lng)
      : shape === 'line' ? (({ x, y }) => ({ x, y: y - 20 * k }))(halfway(points))
      : shape === 'circle' ? points.reduce((top, p) => (p.y < top.y ? p : top)) // the top edge: the centre is often a unit
        : shape === 'sector' ? (({ lat, lng }) => toSlide(lat, lng))(destination(graphic.center, graphic.bearing, graphic.radius * 0.66)) // along the centre line, clear of the weapon
        : { x: points.reduce((a, p) => a + p.x, 0) / points.length, y: points.reduce((a, p) => a + p.y, 0) / points.length };
    if (inMap(at)) labels.push({ kind: 'text', id: graphic.id, x: at.x, y: at.y, align: 'center', ...said });
    if (task?.alsoAt && !graphic.noLetter) { // a screen's letter on its other arm
      const other = toSlide(task.alsoAt.lat, task.alsoAt.lng);
      if (inMap(other)) labels.push({ kind: 'text', id: graphic.id, x: other.x, y: other.y, align: 'center', ...said, text: TASKS[graphic.kind].letter });
    }
  }
  const sizeTyped = sizeIsTyped(graphic); // drawn in the symbol, not written
  if (shape === 'line' && graphic.annotation && !sizeTyped) { // above the name (or where the name would be)
    const mid = halfway(points);
    const at = { x: mid.x, y: mid.y - (graphic.label ? 44 : 20) * k };
    if (inMap(at)) labels.push({ kind: 'text', role: 'graphic-annotation', id: graphic.id, x: at.x, y: at.y, text: graphic.annotation, size: 18 * k, weight: 500, color: COLORS.text, align: 'center', halo: '#ffffff' });
  }
  return { shapes, labels };
}

/** Vertical measurements for a slide `height` px high (type and spacing scale with height). */
export function bands(height) {
  const k = height / 1080;
  return { k, bannerH: Math.round(36 * k), headerH: Math.round(60 * k) };
}

/**
 * What every slide has (map slides and template slides): the background, the classification
 * banners top and bottom, and the metadata strip (title left, DTG right). @returns {object[]} items
 */
export function slideChrome({ W, H, marking, title, dtg, version = null }) {
  const { k, bannerH, headerH } = bands(H);
  const pad = 24 * k;
  const items = [{ kind: 'rect', role: 'background', x: 0, y: 0, w: W, h: H, fill: COLORS.background }];
  const bannerText = textColorOn(marking.color);
  const stamp = `DTG ${dtg}${version ? ` · Version ${version}` : ''}`;
  const stripY = bannerH + headerH / 2;
  if (W === 2 * H) {
    // 2:1 goes inside a unit's own PowerPoint header and footer (D144): no full-width banners.
    // A small marking top left and bottom right, the DTG top right; the bands keep their height.
    const size = 18 * k;
    const w = Math.round(marking.text.length * size * 0.66 + 20 * k);
    const h = bannerH - Math.round(8 * k);
    for (const [role, x, y] of [['banner-top', pad, (bannerH - h) / 2], ['banner-bottom', W - pad - w, H - bannerH + (bannerH - h) / 2]]) {
      items.push({ kind: 'rect', role, x, y, w, h, fill: marking.color });
      items.push({ kind: 'text', role: 'banner-text', x: x + w / 2, y: y + h / 2, text: marking.text, size, weight: 700, color: bannerText, align: 'center' });
    }
    items.push({ kind: 'text', role: 'title', x: pad, y: stripY, text: title, size: 34 * k, weight: 700, color: COLORS.text, align: 'left', maxWidth: W - 2 * pad });
    items.push({ kind: 'text', role: 'dtg', x: W - pad, y: bannerH / 2, text: stamp, size: 18 * k, weight: 400, color: COLORS.muted, align: 'right' });
    return items;
  }
  for (const [role, y] of [['banner-top', 0], ['banner-bottom', H - bannerH]]) {
    items.push({ kind: 'rect', role, x: 0, y, w: W, h: bannerH, fill: marking.color });
    items.push({ kind: 'text', role: 'banner-text', x: W / 2, y: y + bannerH / 2, text: marking.text, size: 22 * k, weight: 700, color: bannerText, align: 'center' });
  }
  items.push({ kind: 'text', role: 'title', x: pad, y: stripY, text: title, size: 34 * k, weight: 700, color: COLORS.text, align: 'left', maxWidth: W - 2 * pad - (version ? 560 : 360) * k }); // room for the DTG (and version) on the right
  // The version (E6-3): a printed slide names the exact version of the COA it shows.
  items.push({ kind: 'text', role: 'dtg', x: W - pad, y: stripY, text: stamp, size: 24 * k, weight: 400, color: COLORS.muted, align: 'right' });
  return items;
}

/** Width ÷ height of the map area for a slide shape. The on-screen frame uses this, so it matches exactly. */
export function mapAreaRatio(aspect) {
  const [W, H] = SLIDE_SIZES[aspect];
  const { bannerH, headerH } = bands(H);
  return W / (H - 2 * bannerH - headerH);
}

/**
 * The MGRS grid of a map slide (D116): grid zone boundaries, lines at the closest spacing that stays
 * readable, each numbered where it meets the bottom edge (eastings) or the left edge (northings),
 * and the 100 km squares named (or, further out, the grid zones). Each zone has its own grid, so
 * lines bend and meet at a zone boundary; they are drawn as sampled, not straight.
 */
function mgrsGridItems({ box, world, lat, center, toSlide, map, k, basemap }) {
  if (!(box.south < box.north)) return [];
  const metresPerPx = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / world;
  const spacing = MGRS_SPACINGS.find((s) => s / metresPerPx >= MGRS_MIN_PX * k) ?? null;
  const { zones, lines, squares } = mgrsGridLines(box, spacing);
  const color = basemap ? 'rgba(20, 24, 18, 0.6)' : '#9aa093';
  const at = (p) => toSlide(p.lat, p.lng);
  const items = [];
  const path = (points, width) => items.push({ kind: 'path', role: 'grid-mgrs', points, closed: false, color, width, dash: null, fill: null });
  for (const z of zones) {
    const s0 = Math.max(z.south, box.south);
    const n0 = Math.min(z.north, box.north);
    path([at({ lat: s0, lng: z.west }), at({ lat: n0, lng: z.west })], 2.5 * k);
    for (const edge of [z.south, z.north]) if (edge > box.south && edge < box.north) path([at({ lat: edge, lng: z.west }), at({ lat: edge, lng: z.east })], 2.5 * k);
  }
  const size = 16 * k;
  const said = { kind: 'text', size, weight: 600, color: COLORS.text, align: 'center', halo: '#ffffff' };
  const inMap = (p, pad) => p.x >= map.x + pad && p.x <= map.x + map.w - pad && p.y >= map.y + pad && p.y <= map.y + map.h - pad;
  const labels = [];
  const bottom = map.y + map.h - 14 * k;
  const left = map.x + 22 * k;
  for (const line of lines) {
    const pts = line.points.map(at);
    path(pts, (spacing < 100000 && line.value % (spacing * 10) === 0 ? 2 : 1) * k);
    if (spacing >= 100000) continue; // 100 km lines are the squares' edges: the squares are named instead
    const axis = line.axis === 'e' ? 'y' : 'x';
    const target = line.axis === 'e' ? bottom : left;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if ((a[axis] - target) * (b[axis] - target) > 0 || a[axis] === b[axis]) continue;
      const t = (target - a[axis]) / (b[axis] - a[axis]);
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (inMap(p, 8 * k)) labels.push({ ...said, role: 'grid-label', x: p.x, y: p.y, text: gridLineLabel(line.value, spacing) });
      break;
    }
  }
  const names = 100000 / metresPerPx >= 220 * k
    ? squares.map((sq) => ({ p: at(sq.center), text: `${sq.zone}${sq.band} ${sq.id}` }))
    : zones.map((z) => ({ p: at({ lat: (Math.max(z.south, box.south) + Math.min(z.north, box.north)) / 2, lng: (Math.max(z.west, box.west) + Math.min(z.east, box.east)) / 2 }), text: `${z.zone}${z.band}` }));
  const named = names.filter(({ p }) => inMap(p, 60 * k));
  for (const { p, text } of named) labels.push({ ...said, role: 'grid-square', x: p.x, y: p.y, text, size: 26 * k, weight: 700, color: withAlpha(COLORS.text, 0.55) });
  // Closer in than a square's middle: the square the slide's centre is in, said at the top, in the middle (the north arrow has the corner).
  const here = named.length ? null : toMgrs(center, 1)?.split(' ').slice(0, 2).join(' ');
  if (here) labels.unshift({ ...said, role: 'grid-square', x: map.x + map.w / 2, y: map.y + 26 * k, text: here, size: 22 * k, weight: 700 });
  // A label that would sit on one already placed is left out.
  const placed = [];
  for (const label of labels) {
    const w = label.text.length * label.size * 0.62 + 6 * k;
    if (placed.some((q) => Math.abs(q.x - label.x) < (q.w + w) / 2 && Math.abs(q.y - label.y) < (q.size + label.size) / 2)) continue;
    placed.push({ x: label.x, y: label.y, w, size: label.size });
    items.push(label);
  }
  return items;
}

/**
 * @param {{ coa: { name: string, symbols: object[], graphics: object[] }, frame: object, marking: { text: string, color: string },
 *           dtg: string, symbols: { svg: string, width: number, height: number, anchor: {x:number, y:number} }[],
 *           legendSymbols?: object[] }} input
 *   symbols: the rendered symbol for each of coa.symbols, in the same order (drawn on the map).
 *   legendSymbols: the same without label/modifier text, for the legend (defaults to symbols).
 *   legend: false leaves the legend box off the slide (D108).
 *   legendOptions: { hidden, added } from the settings (D113): row texts to leave out, and rows of your own.
 *   northArrow: false leaves the north arrow off (D110). frame.rotation turns the map so that bearing is up.
 *   grid: 'latlng' (lines of latitude and longitude, the default), 'mgrs' (the MGRS grid at the closest spacing that stays readable,
 *     its lines numbered along the bottom and left edges, D116) or 'none'.
 *   basemap: { template, maxZoom, credit, opacity?, under? } (opacity 0–1: how solid; under: { template, maxZoom } drawn beneath it, D117)
 *   basemap: { template, maxZoom, credit } draws that map's tiles under everything, in place of the grid lines (D109).
 * `view` ({ unitLabels, rangeShown(role) }) and a graphic's `noLabel` leave out names and weapon ranges the map is not showing;
 * `versionOf` is the COA whose version is printed when `coa` has been cut down for the picture.
 * @returns {{ width: number, height: number, frameBox: object, items: object[] }}
 */
export function layoutSlide({ coa, frame, marking, dtg, symbols, legendSymbols = symbols, view = {}, versionOf = coa, legend: withLegend = true, legendOptions = null, basemap = null, northArrow = true, grid = 'latlng' }) {
  const { unitLabels = true, rangeShown = () => true } = view; // the map's choices, when the slide follows them (D93)
  const [W, H] = SLIDE_SIZES[frame.aspect];
  const { k, bannerH, headerH } = bands(H);
  const items = slideChrome({ W, H, marking, title: coa.name, dtg, version: coaFingerprint(versionOf) });

  // ---- map: edge to edge between the strip and the bottom banner; the frame fills it exactly ----
  const map = { x: 0, y: bannerH + headerH, w: W, h: H - 2 * bannerH - headerH };
  const world = (map.w * 360) / frame.width;
  const cx = mercX(frame.center.lng, world);
  const cy = mercY(frame.center.lat, world);
  const mapCx = map.x + map.w / 2;
  const mapCy = map.y + map.h / 2;
  // D110: the frame turned so that its bearing is up; everything on the map turns about the centre, text and symbols stay upright.
  const turn = ((frame.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const toSlide = (lat, lng) => {
    let dx = mercX(lng, world) - cx;
    if (dx > world / 2) dx -= world; else if (dx < -world / 2) dx += world; // across the date line
    const dy = mercY(lat, world) - cy;
    return turn ? { x: mapCx + dx * cos + dy * sin, y: mapCy - dx * sin + dy * cos } : { x: mapCx + dx, y: mapCy + dy };
  };
  const reach = turn ? Math.hypot(map.w, map.h) / 2 : 0; // a turned map shows ground out to its corners

  items.push({ kind: 'rect', role: 'map-area', x: map.x, y: map.y, w: map.w, h: map.h, fill: COLORS.map });
  items.push({ kind: 'clip-start', x: map.x, y: map.y, w: map.w, h: map.h });
  if (basemap) { // D109: the topographic map or imagery, as tiles; the painter leaves out any that do not load
    const box = turn ? { x: mapCx - reach, y: mapCy - reach, w: 2 * reach, h: 2 * reach } : map;
    // Turned tiles overlap by a pixel, or their slanted edges would show as hairlines.
    const turned = (tile) => (turn ? { w: tile.w + 1, h: tile.h + 1, rotate: -turn, about: { x: mapCx, y: mapCy } } : {});
    // D117: shaded relief underneath, the map over it part see-through.
    if (basemap.under) for (const tile of tilesFor({ world, cx, cy, box, template: basemap.under.template, maxZoom: basemap.under.maxZoom })) items.push({ kind: 'image', role: 'basemap-relief', ...tile, ...turned(tile) });
    for (const tile of tilesFor({ world, cx, cy, box, template: basemap.template, maxZoom: basemap.maxZoom })) items.push({ kind: 'image', role: 'basemap', ...tile, ...(basemap.opacity < 1 ? { alpha: basemap.opacity } : {}), ...(turn ? { w: tile.w + 1, h: tile.h + 1, rotate: -turn, about: { x: mapCx, y: mapCy } } : {}) });
  }

  // Grid: lines and edge labels (only labels that fit inside the map: no half-cut "117.10°V").
  const step = GRID_STEPS.find((g) => g >= (360 / world) * GRID_SPACING_PX) ?? 30;
  const west = lngAt(cx - (reach || map.w / 2), world);
  const east = lngAt(cx + (reach || map.w / 2), world);
  const north = latAt(cy - (reach || map.h / 2), world);
  const south = latAt(cy + (reach || map.h / 2), world);
  const labelSize = 16 * k;
  const fits = (x, y, text) => x + text.length * labelSize * 0.62 <= map.x + map.w && y - labelSize / 2 >= map.y;
  const latLngGrid = grid === 'latlng';
  if (grid === 'mgrs') items.push(...mgrsGridItems({ box: { south: Math.max(-80, south), north: Math.min(84, north), west, east }, world, lat: frame.center.lat, center: frame.center, toSlide, map, k, basemap }));
  if (latLngGrid && turn && !basemap) { // slanted lines, no edge labels: the north arrow says which way they run
    for (const lng of linesBetween(west, east, step)) { const a = toSlide(north, lng); const b = toSlide(south, lng); items.push({ kind: 'line', role: 'grid', x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: COLORS.grid, width: 1 }); }
    for (const lat of linesBetween(south, north, step)) { const a = toSlide(lat, west); const b = toSlide(lat, east); items.push({ kind: 'line', role: 'grid', x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: COLORS.grid, width: 1 }); }
  }
  for (const lng of turn || !latLngGrid ? [] : linesBetween(west, east, step)) {
    const { x } = toSlide(frame.center.lat, lng);
    if (!basemap) items.push({ kind: 'line', role: 'grid', x1: x, y1: map.y, x2: x, y2: map.y + map.h, color: COLORS.grid, width: 1 });
    const label = { x: x + 4 * k, y: map.y + map.h - 10 * k, text: degrees(wrapLng(lng), step, 'E', 'W') };
    if (fits(label.x, label.y, label.text)) items.push({ kind: 'text', role: 'grid-label', ...label, size: labelSize, weight: 400, color: basemap ? COLORS.text : COLORS.muted, align: 'left', ...(basemap ? { halo: '#ffffff' } : {}) });
  }
  for (const lat of turn || !latLngGrid ? [] : linesBetween(south, north, step)) {
    const { y } = toSlide(lat, frame.center.lng);
    if (!basemap) items.push({ kind: 'line', role: 'grid', x1: map.x, y1: y, x2: map.x + map.w, y2: y, color: COLORS.grid, width: 1 });
    const label = { x: map.x + 6 * k, y: y - 10 * k, text: degrees(lat, step, 'N', 'S') };
    if (fits(label.x, label.y, label.text)) items.push({ kind: 'text', role: 'grid-label', ...label, size: labelSize, weight: 400, color: basemap ? COLORS.text : COLORS.muted, align: 'left', ...(basemap ? { halo: '#ffffff' } : {}) });
  }

  // Lines, areas and range rings: over the grid, under the units (the clip trims what sticks out).
  const inMap = (p) => p.x >= map.x && p.x <= map.x + map.w && p.y >= map.y && p.y <= map.y + map.h;
  // A unit's weapon ranges come first, thinner, so drawn lines and areas stay on top (D28).
  const silent = ({ shapes }) => ({ shapes, labels: [] });
  const ranges = coa.symbols.flatMap((u) => coverageGraphics(u)).filter((g) => rangeShown(g.role)).map((g) => graphicItems(g, toSlide, k, inMap, { weapon: true })).map(unitLabels ? (d) => d : silent);
  const drawn = [...ranges, ...coa.graphics.map((g) => (g.noLabel ? silent(graphicItems(g, toSlide, k, inMap)) : graphicItems(g, toSlide, k, inMap)))];
  drawn.forEach(({ shapes }) => items.push(...shapes));
  drawn.forEach(({ labels }) => items.push(...labels));

  // Units, pinned at the renderer's anchor; those whose position is outside the map are left out.
  coa.symbols.forEach((unit, i) => {
    const p = toSlide(unit.position.lat, unit.position.lng);
    if (p.x < map.x || p.x > map.x + map.w || p.y < map.y || p.y > map.y + map.h) return;
    const sym = symbols[i];
    items.push({ kind: 'image', role: 'unit', id: unit.id, x: p.x - sym.anchor.x, y: p.y - sym.anchor.y, w: sym.width, h: sym.height, svg: sym.svg });
    if (unit.hvt) { // the HVT tag (D23) as a red badge under the symbol
      const bw = 50 * k; const bh = 22 * k; const by = p.y - sym.anchor.y + sym.height + 4 * k;
      items.push({ kind: 'rect', role: 'hvt-badge', id: unit.id, x: p.x - bw / 2, y: by, w: bw, h: bh, fill: HVT_COLOR });
      items.push({ kind: 'text', role: 'hvt-text', id: unit.id, x: p.x, y: by + bh / 2, text: 'HVT', size: 16 * k, weight: 700, color: '#ffffff', align: 'center' });
    }
  });
  if (basemap?.credit) items.push({ kind: 'text', role: 'basemap-credit', x: map.x + map.w - 8 * k, y: map.y + map.h - 12 * k, text: basemap.credit, size: 14 * k, weight: 400, color: COLORS.text, align: 'right', halo: '#ffffff' });
  items.push({ kind: 'clip-end' });

  /** D110: an arrow to true north in a top corner of the map (the left one, unless the legend is there). */
  const addNorthArrow = (legendBox) => {
    if (!northArrow) return;
    const r = 44 * k;
    const pad = 16 * k;
    const leftTaken = legendBox && legendBox.x < map.x + map.w / 2 && legendBox.y < map.y + map.h / 2;
    const c = { x: leftTaken ? map.x + map.w - pad - r : map.x + pad + r, y: map.y + pad + r };
    const n = { x: -sin, y: -cos }; // north on the slide
    const side = { x: -n.y, y: n.x };
    const at = (along, across = 0) => ({ x: c.x + n.x * along + side.x * across, y: c.y + n.y * along + side.y * across });
    items.push({ kind: 'path', role: 'north-arrow-area', closed: true, color: COLORS.border, width: 1, dash: null, fill: 'rgba(255, 255, 255, 0.88)',
      points: Array.from({ length: 36 }, (_, i) => ({ x: c.x + r * Math.cos((i / 36) * 2 * Math.PI), y: c.y + r * Math.sin((i / 36) * 2 * Math.PI) })) });
    items.push({ kind: 'path', role: 'north-arrow', closed: true, color: COLORS.text, width: 1, dash: null, fill: COLORS.text,
      points: [at(r * 0.45), at(-r * 0.75, r * 0.32), at(-r * 0.5), at(-r * 0.75, -r * 0.32)], bearing: frame.rotation ?? 0 });
    const label = at(r * 0.7);
    items.push({ kind: 'text', role: 'north-label', x: label.x, y: label.y, text: 'N', size: 20 * k, weight: 700, color: COLORS.text, align: 'center' });
  };
  const done = () => ({ width: W, height: H, frameBox: { x: map.x, y: map.y, w: map.w, h: map.h }, items });
  if (!withLegend) { addNorthArrow(null); return done(); } // D108: the export can leave the legend off

  // ---- legend: a see-through box over a corner of the map ----
  const rowH = 46 * k;
  const head = 52 * k;
  const inset = 16 * k;
  const box = { w: 64 * k, h: 36 * k };
  const legendW = Math.round(W * 0.2);
  const maxRows = Math.max(1, Math.floor((map.h * 0.7 - head - inset) / rowH));
  const left = new Set(legendOptions?.hidden ?? []); // rows taken out in the Export section (D113)
  const added = legendOptions?.added ?? [];
  const listed = coa.symbols.map((unit, i) => ({ unit, sym: legendSymbols[i] })).filter(({ unit }) => !left.has(unit.label || unit.sidc));
  const shown = listed.length > maxRows ? maxRows - 1 : listed.length;
  const terrain = terrainLegend(coa.graphics).filter((t) => !left.has(t.text)); // drafted MCOO areas carry no label: the legend says what their colours are (D71)
  const rows = shown + (shown < listed.length ? 1 : 0) + terrain.length + added.length;
  if (rows === 0) { addNorthArrow(null); return done(); } // everything taken out: no empty box
  const legendH = head + rows * rowH + inset / 2;
  // Use the corner that hides the fewest units (top-right preferred when it is free).
  const right = map.x + map.w - legendW - inset;
  const bottom = map.y + map.h - legendH - inset;
  const corners = [[right, map.y + inset], [map.x + inset, map.y + inset], [right, bottom], [map.x + inset, bottom]];
  const unitBoxes = items.filter((i) => i.role === 'unit');
  const hidden = ([x, y]) => unitBoxes.filter((u) => u.x < x + legendW && u.x + u.w > x && u.y < y + legendH && u.y + u.h > y).length;
  const [lx, ly] = corners.reduce((best, c) => (hidden(c) < hidden(best) ? c : best));
  const legend = { x: lx, y: ly, w: legendW, h: legendH };
  items.push({ kind: 'rect', role: 'legend-area', x: legend.x, y: legend.y, w: legend.w, h: legend.h, fill: 'rgba(255, 255, 255, 0.88)', stroke: COLORS.border });
  items.push({ kind: 'text', role: 'legend-title', x: legend.x + inset, y: legend.y + head / 2, text: 'Legend', size: 24 * k, weight: 700, color: COLORS.text, align: 'left' });
  listed.slice(0, shown).forEach(({ unit, sym }, i) => {
    const y = legend.y + head + i * rowH;
    const scale = Math.min(box.w / sym.width, box.h / sym.height);
    const w = sym.width * scale;
    const h = sym.height * scale;
    items.push({ kind: 'image', role: 'legend-symbol', id: unit.id, x: legend.x + inset + (box.w - w) / 2, y: y + (box.h - h) / 2, w, h, svg: sym.svg });
    items.push({ kind: 'text', role: 'legend-label', x: legend.x + inset + box.w + 12 * k, y: y + box.h / 2, text: `${unit.label || unit.sidc}${unit.hvt ? ' (HVT)' : ''}`, size: 19 * k, weight: 400, color: COLORS.text, align: 'left', maxWidth: legend.w - 2 * inset - box.w - 12 * k });
  });
  if (shown < listed.length) {
    items.push({ kind: 'text', role: 'legend-more', x: legend.x + inset, y: legend.y + head + shown * rowH + box.h / 2, text: `+${listed.length - shown} more`, size: 19 * k, weight: 400, color: COLORS.muted, align: 'left' });
  }

  terrain.forEach((t, i) => {
    const y = legend.y + head + (rows - added.length - terrain.length + i) * rowH;
    items.push({ kind: 'rect', role: 'legend-terrain', x: legend.x + inset + (box.w - box.h) / 2, y, w: box.h, h: box.h, fill: `${t.color}99`, stroke: t.color });
    items.push({ kind: 'text', role: 'legend-label', x: legend.x + inset + box.w + 12 * k, y: y + box.h / 2, text: t.text, size: 19 * k, weight: 400, color: COLORS.text, align: 'left', maxWidth: legendW - box.w - inset * 2 - 12 * k });
  });

  // Rows of your own (D113): a line, a dashed line, an area or a point in its colour.
  added.forEach((row, i) => {
    const y = legend.y + head + (rows - added.length + i) * rowH;
    const x0 = legend.x + inset;
    const mid = y + box.h / 2;
    if (row.mark === 'area') items.push({ kind: 'rect', role: 'legend-added', x: x0 + (box.w - box.h) / 2, y, w: box.h, h: box.h, fill: `${row.color}55`, stroke: row.color });
    else if (row.mark === 'point') items.push({ kind: 'path', role: 'legend-added', closed: true, color: row.color, width: 3 * k, dash: null, fill: `${row.color}55`, points: Array.from({ length: 20 }, (_, n) => ({ x: x0 + box.w / 2 + 10 * k * Math.cos((n / 20) * 2 * Math.PI), y: mid + 10 * k * Math.sin((n / 20) * 2 * Math.PI) })) });
    else items.push({ kind: 'path', role: 'legend-added', closed: false, color: row.color, width: 4 * k, dash: row.mark === 'dashed' ? [12 * k, 7 * k] : null, fill: null, points: [{ x: x0, y: mid }, { x: x0 + box.w, y: mid }] });
    items.push({ kind: 'text', role: 'legend-label', x: x0 + box.w + 12 * k, y: mid, text: row.text, size: 19 * k, weight: 400, color: COLORS.text, align: 'left', maxWidth: legendW - box.w - inset * 2 - 12 * k });
  });

  addNorthArrow(legend);
  return done();
}

/** The rows the legend would have for a COA, by their text: its units (each name once), then its terrain classes. For the Export section's list (D113). */
export function legendRowTexts(coa) {
  return [...new Set([...coa.symbols.map((u) => u.label || u.sidc), ...terrainLegend(coa.graphics).map((t) => t.text)])];
}
