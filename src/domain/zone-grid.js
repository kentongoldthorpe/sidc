// The zone grid of a threat template (D59): zones front to back (ATP 7-100.3's defensive zones by
// default) crossed by lanes, each with a name and a size in metres, each splittable into parts. A
// leaf zone × a leaf lane is a cell; units put in a cell are laid out on the cell's own small grid
// (auto, or rows × columns), in slot order, and keep that layout when the grid changes.
//
//   Grid     { facing, zones: Band[], lanes: Band[], cells?: { "<zone>|<lane>": { rows, cols } } }
//   Band     { id, name, size, parts?: Band[] }   (a band with parts is as big as they are together)
//   unit.cell { zone, lane, slot }                (leaf band ids; slot: its order in the cell)
//
// Geometry: the grid is centred on the template's reference point, so placing the template puts its
// centre there. `facing` is the way its front faces in the template (degrees clockwise from up, the
// template's +y): 0 front up, 90 front to the right… so it is built facing the way it will lie on
// the map, and placed at bearing 0 it lands as drawn. Lanes run left to right as seen facing the front.
import { isObject } from '../shared/values.js';

export const MAX_BANDS = 12;
export const MAX_PARTS = 8;
export const MIN_SIZE = 10;
export const MAX_SIZE = 100_000;
export const MAX_ARRANGE = 12;
export const BAND_NAME_MAX = 40;
export const ATP_ZONES = Object.freeze(['Deep area', 'Frontal blocking zone', 'Frontier defense zone', 'Depth defense zone', 'Rear defense zone']);
export const AXES = Object.freeze(['zones', 'lanes']);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const norm = (deg) => ((deg % 360) + 360) % 360;

/** A band's size: its own, or its parts' together. */
export const bandSize = (b) => (b.parts?.length ? b.parts.reduce((n, p) => n + p.size, 0) : b.size);
/** The leaf bands of an axis, in order: [{ id, name, size, parent: Band|null }]. */
export const leaves = (bands) => bands.flatMap((b) => (b.parts?.length ? b.parts.map((p) => ({ ...p, parent: b })) : [{ ...b, parent: null }]));
export const cellKey = (zone, lane) => `${zone}|${lane}`;
/** A leaf's name as shown: "Frontier defense zone" or "Frontier defense zone / forward". */
export const leafName = (leaf) => (leaf.parent ? `${leaf.parent.name} / ${leaf.name}` : leaf.name);

// ---- reading ----

function parseBand(raw, at, ids, problems, depth) {
  if (!isObject(raw)) { problems.push({ field: at, reason: 'must be an object { id, name, size, parts? }' }); return null; }
  for (const k of Object.keys(raw)) if (!['id', 'name', 'size', 'parts'].includes(k)) problems.push({ field: `${at}.${k}`, reason: 'unknown field' });
  if (typeof raw.id !== 'string' || !raw.id.trim() || raw.id.length > 64 || raw.id.includes('|')) problems.push({ field: `${at}.id`, reason: 'must be a short id without |' });
  else if (ids.has(raw.id)) problems.push({ field: `${at}.id`, reason: 'is used twice' });
  else ids.add(raw.id);
  if (typeof raw.name !== 'string' || raw.name.trim().length > BAND_NAME_MAX) problems.push({ field: `${at}.name`, reason: `must be text of at most ${BAND_NAME_MAX} characters` });
  const parts = raw.parts ?? [];
  if (depth > 0 && parts.length) problems.push({ field: `${at}.parts`, reason: 'a part cannot be split again' });
  if (!Array.isArray(parts) || parts.length > MAX_PARTS) { problems.push({ field: `${at}.parts`, reason: `must be a list of at most ${MAX_PARTS}` }); return null; }
  const read = parts.map((p, i) => parseBand(p, `${at}.parts[${i}]`, ids, problems, depth + 1));
  if (!read.length && !(isNumber(raw.size) && raw.size >= MIN_SIZE && raw.size <= MAX_SIZE)) problems.push({ field: `${at}.size`, reason: `must be metres from ${MIN_SIZE} to ${MAX_SIZE}` });
  if (read.some((p) => !p)) return null;
  const band = { id: raw.id, name: (raw.name ?? '').trim() };
  return read.length ? { ...band, size: read.reduce((n, p) => n + p.size, 0), parts: read } : { ...band, size: Math.round(raw.size) };
}

/** @returns {{ problems: object[], value?: object }} */
export function parseGrid(raw, field = 'grid') {
  if (!isObject(raw)) return { problems: [{ field, reason: 'must be an object { facing, zones, lanes, cells? }' }] };
  const problems = [];
  for (const k of Object.keys(raw)) if (!['facing', 'zones', 'lanes', 'cells'].includes(k)) problems.push({ field: `${field}.${k}`, reason: 'unknown field' });
  if (!(isNumber(raw.facing) && raw.facing >= 0 && raw.facing < 360)) problems.push({ field: `${field}.facing`, reason: 'must be degrees from 0 to less than 360 (0: the front faces up)' });
  const ids = new Set();
  const axis = {};
  for (const name of AXES) {
    const list = raw[name];
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_BANDS) { problems.push({ field: `${field}.${name}`, reason: `must be a list of 1 to ${MAX_BANDS}` }); continue; }
    axis[name] = list.map((b, i) => parseBand(b, `${field}.${name}[${i}]`, ids, problems, 0));
  }
  const cells = raw.cells ?? {};
  const value = {};
  if (!isObject(cells)) problems.push({ field: `${field}.cells`, reason: 'must be an object of cell arrangements' });
  else if (axis.zones && axis.lanes && !problems.length) {
    const keys = new Set(leaves(axis.zones).flatMap((z) => leaves(axis.lanes).map((l) => cellKey(z.id, l.id))));
    for (const [k, a] of Object.entries(cells)) {
      const at = `${field}.cells.${k}`;
      if (!keys.has(k)) { problems.push({ field: at, reason: 'is not a cell of this grid' }); continue; }
      if (!isObject(a) || !Number.isInteger(a.rows) || !Number.isInteger(a.cols) || a.rows < 1 || a.cols < 1 || a.rows > MAX_ARRANGE || a.cols > MAX_ARRANGE) { problems.push({ field: at, reason: `must be { rows, cols }, each 1 to ${MAX_ARRANGE}` }); continue; }
      value[k] = { rows: a.rows, cols: a.cols };
    }
  }
  if (problems.length) return { problems };
  return { problems: [], value: { facing: raw.facing, zones: axis.zones, lanes: axis.lanes, ...(Object.keys(value).length ? { cells: value } : {}) } };
}

/** A unit's cell: problems, or { zone, lane, slot }. */
export function parseCell(raw, grid, field) {
  if (!grid) return { problems: [{ field, reason: 'needs a zone grid' }] };
  if (!isObject(raw)) return { problems: [{ field, reason: 'must be { zone, lane, slot }' }] };
  const problems = [];
  if (!leaves(grid.zones).some((z) => z.id === raw.zone)) problems.push({ field: `${field}.zone`, reason: 'is not a zone of the grid (or has parts: name one of them)' });
  if (!leaves(grid.lanes).some((l) => l.id === raw.lane)) problems.push({ field: `${field}.lane`, reason: 'is not a lane of the grid (or has parts: name one of them)' });
  if (!(Number.isInteger(raw.slot ?? 0) && (raw.slot ?? 0) >= 0)) problems.push({ field: `${field}.slot`, reason: 'must be a whole number from 0' });
  for (const k of Object.keys(raw)) if (!['zone', 'lane', 'slot'].includes(k)) problems.push({ field: `${field}.${k}`, reason: 'unknown field' });
  return problems.length ? { problems } : { problems: [], value: { zone: raw.zone, lane: raw.lane, slot: raw.slot ?? 0 } };
}

// ---- making and changing ----

/**
 * A new grid: `zones` and `lanes` are counts or names. Default: ATP 7-100.3's five zones by three lanes.
 * @param {{ zones?: number|string[], lanes?: number|string[], zoneSize?: number, laneSize?: number, facing?: number }} spec
 */
export function createGrid({ zones = ATP_ZONES, lanes = 3, zoneSize = 3000, laneSize = 3000, facing = 0 } = {}, newId) {
  const names = (spec, word) => (Array.isArray(spec) ? spec : Array.from({ length: spec }, (_, i) => (word === 'Zone' && spec === ATP_ZONES.length ? ATP_ZONES[i] : `${word} ${i + 1}`)));
  return {
    facing: norm(facing),
    zones: names(zones, 'Zone').map((name) => ({ id: newId('z'), name, size: zoneSize })),
    lanes: names(lanes, 'Lane').map((name) => ({ id: newId('l'), name, size: laneSize })),
  };
}

const mapBands = (grid, axis, fn) => ({ ...grid, [axis]: fn(grid[axis]) });
const findBand = (bands, id) => bands.find((b) => b.id === id) ?? bands.flatMap((b) => b.parts ?? []).find((p) => p.id === id) ?? null;
const parentOf = (bands, id) => bands.find((b) => b.parts?.some((p) => p.id === id)) ?? null;

/** The template with its grid changed by `change(grid)`; units in cells that no longer exist leave the grid (keeping their place). */
export function withGrid(template, change) {
  const grid = change(template.grid);
  if (!grid) { // the grid removed: units keep their positions
    const { grid: _g, ...rest } = template;
    return { ...rest, units: template.units.map(({ cell: _c, ...u }) => u) };
  }
  const zoneIds = new Set(leaves(grid.zones).map((b) => b.id));
  const laneIds = new Set(leaves(grid.lanes).map((b) => b.id));
  const keys = new Set([...zoneIds].flatMap((z) => [...laneIds].map((l) => cellKey(z, l))));
  const cells = Object.fromEntries(Object.entries(grid.cells ?? {}).filter(([k]) => keys.has(k)));
  const units = template.units.map((u) => (u.cell && !(zoneIds.has(u.cell.zone) && laneIds.has(u.cell.lane)) ? (({ cell: _c, ...rest }) => rest)(u) : u));
  return layout({ ...template, grid: { facing: grid.facing, zones: grid.zones, lanes: grid.lanes, ...(Object.keys(cells).length ? { cells } : {}) }, units });
}

export const setFacing = (template, facing) => withGrid(template, (g) => ({ ...g, facing: norm(facing) }));
/** Flip front and rear (the facing turned half round). */
export const reverse = (template) => setFacing(template, template.grid.facing + 180);

export function renameBand(template, axis, id, name) {
  return withGrid(template, (g) => mapBands(g, axis, (bands) => bands.map((b) => (b.id === id ? { ...b, name } : { ...b, ...(b.parts ? { parts: b.parts.map((p) => (p.id === id ? { ...p, name } : p)) } : {}) }))));
}
export function resizeBand(template, axis, id, size) {
  const s = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(size)));
  return withGrid(template, (g) => mapBands(g, axis, (bands) => bands.map((b) => {
    if (b.id === id && !b.parts?.length) return { ...b, size: s };
    if (b.id === id) { const k = s / bandSize(b); const parts = b.parts.map((p) => ({ ...p, size: Math.max(MIN_SIZE, Math.round(p.size * k)) })); return { ...b, parts, size: parts.reduce((n, p) => n + p.size, 0) }; }
    if (b.parts?.some((p) => p.id === id)) { const parts = b.parts.map((p) => (p.id === id ? { ...p, size: s } : p)); return { ...b, parts, size: parts.reduce((n, p) => n + p.size, 0) }; }
    return b;
  })));
}
/** A new band after `afterId` (or at the end); a part when `afterId` is a part. */
export function addBand(template, axis, { afterId = null, name, size = 3000 } = {}, newId) {
  return withGrid(template, (g) => mapBands(g, axis, (bands) => {
    const fresh = { id: newId(axis === 'zones' ? 'z' : 'l'), name: name ?? `${axis === 'zones' ? 'Zone' : 'Lane'} ${leaves(bands).length + 1}`, size };
    const parent = afterId ? parentOf(bands, afterId) : null;
    if (parent) {
      if (parent.parts.length >= MAX_PARTS) return bands;
      return bands.map((b) => (b === parent ? (() => { const parts = [...b.parts]; parts.splice(parts.findIndex((p) => p.id === afterId) + 1, 0, { ...fresh, size: parts.find((p) => p.id === afterId).size }); return { ...b, parts, size: parts.reduce((n, p) => n + p.size, 0) }; })() : b));
    }
    if (bands.length >= MAX_BANDS) return bands;
    const at = afterId ? bands.findIndex((b) => b.id === afterId) + 1 : bands.length;
    return [...bands.slice(0, at), fresh, ...bands.slice(at)];
  }));
}
/** Remove a band or a part (not the last band; a band's last part takes the band back to whole). */
export function removeBand(template, axis, id) {
  return withGrid(template, (g) => mapBands(g, axis, (bands) => {
    const parent = parentOf(bands, id);
    if (parent) return bands.map((b) => (b === parent ? (() => { const parts = b.parts.filter((p) => p.id !== id); return parts.length ? { ...b, parts, size: parts.reduce((n, p) => n + p.size, 0) } : { id: b.id, name: b.name, size: b.size }; })() : b));
    return bands.length > 1 ? bands.filter((b) => b.id !== id) : bands;
  }));
}
/** Move a band (or a part, within its band) one place towards the front/left (-1) or rear/right (+1). */
export function moveBand(template, axis, id, by) {
  const swap = (list) => { const i = list.findIndex((x) => x.id === id); const j = i + by; if (i < 0 || j < 0 || j >= list.length) return list; const out = [...list]; [out[i], out[j]] = [out[j], out[i]]; return out; };
  return withGrid(template, (g) => mapBands(g, axis, (bands) => {
    const parent = parentOf(bands, id);
    return parent ? bands.map((b) => (b === parent ? { ...b, parts: swap(b.parts) } : b)) : swap(bands);
  }));
}
/** Split a whole band into `count` equal parts; its units go into the first part. */
export function splitBand(template, axis, id, count = 2, newId) {
  const band = template.grid[axis].find((b) => b.id === id);
  if (!band || band.parts?.length || count < 2) return template;
  const n = Math.min(count, MAX_PARTS);
  const size = Math.max(MIN_SIZE, Math.round(band.size / n));
  const parts = Array.from({ length: n }, (_, i) => ({ id: newId(axis === 'zones' ? 'z' : 'l'), name: `${band.name} ${i + 1}`, size }));
  const key = axis === 'zones' ? 'zone' : 'lane';
  const moved = { ...template, units: template.units.map((u) => (u.cell?.[key] === id ? { ...u, cell: { ...u.cell, [key]: parts[0].id } } : u)) };
  return withGrid(moved, (g) => mapBands(g, axis, (bands) => bands.map((b) => (b.id === id ? { ...b, size: size * n, parts } : b))));
}
/** Join a band's parts back into one; their units go into it. */
export function joinBand(template, axis, id) {
  const band = template.grid[axis].find((b) => b.id === id);
  if (!band?.parts?.length) return template;
  const key = axis === 'zones' ? 'zone' : 'lane';
  const partIds = new Set(band.parts.map((p) => p.id));
  const moved = { ...template, units: template.units.map((u) => (partIds.has(u.cell?.[key]) ? { ...u, cell: { ...u.cell, [key]: id, slot: 1000 + u.cell.slot } } : u)) };
  return withGrid(moved, (g) => mapBands(g, axis, (bands) => bands.map((b) => (b.id === id ? { id: b.id, name: b.name, size: bandSize(b) } : b))));
}
/** A cell's arrangement: { rows, cols }, or null for auto. */
export function arrange(template, key, arrangement) {
  return withGrid(template, (g) => {
    const cells = { ...(g.cells ?? {}) };
    if (arrangement) cells[key] = { rows: Math.max(1, Math.min(MAX_ARRANGE, arrangement.rows)), cols: Math.max(1, Math.min(MAX_ARRANGE, arrangement.cols)) };
    else delete cells[key];
    return { ...g, cells };
  });
}
/** Put units (by id) in a cell, after those already there. */
export function assign(template, unitIds, { zone, lane }) {
  const last = Math.max(-1, ...template.units.filter((u) => u.cell?.zone === zone && u.cell?.lane === lane).map((u) => u.cell.slot));
  let next = last + 1;
  const ids = new Set(unitIds);
  return withGrid({ ...template, units: template.units.map((u) => (ids.has(u.id) ? { ...u, cell: { zone, lane, slot: next++ } } : u)) }, (g) => g);
}
/** Take a unit out of the grid: it stays where it is, to be moved freely. */
export const unassign = (template, unitId) => withGrid({ ...template, units: template.units.map((u) => (u.id === unitId ? (({ cell: _c, ...rest }) => rest)(u) : u)) }, (g) => g);
/** Move a unit one slot earlier (-1) or later (+1) in its cell. */
export function moveInCell(template, unitId, by) {
  const unit = template.units.find((u) => u.id === unitId);
  if (!unit?.cell) return template;
  const inCell = cellUnits(template, unit.cell.zone, unit.cell.lane);
  const i = inCell.findIndex((u) => u.id === unitId);
  const j = i + by;
  if (j < 0 || j >= inCell.length) return template;
  const order = [...inCell];
  [order[i], order[j]] = [order[j], order[i]];
  const slot = new Map(order.map((u, k) => [u.id, k]));
  return withGrid({ ...template, units: template.units.map((u) => (slot.has(u.id) ? { ...u, cell: { ...u.cell, slot: slot.get(u.id) } } : u)) }, (g) => g);
}

// ---- geometry ----

/** The units of a cell, in slot order. */
export const cellUnits = (template, zone, lane) => template.units.filter((u) => u.cell?.zone === zone && u.cell?.lane === lane)
  .sort((a, b) => a.cell.slot - b.cell.slot || String(a.id).localeCompare(String(b.id)));

/** Grid-local (u across, left to right; v along, front positive) to template metres, by the facing. */
export function toTemplate(grid, u, v) {
  const t = (grid.facing * Math.PI) / 180;
  return { x: u * Math.cos(t) + v * Math.sin(t), y: -u * Math.sin(t) + v * Math.cos(t) };
}

/** Each leaf band's place along its axis: [{ leaf, from, to }] from the front (zones) or left (lanes), centred. */
function spans(bands) {
  const total = bands.reduce((n, b) => n + bandSize(b), 0);
  let at = -total / 2;
  return leaves(bands).map((leaf) => { const s = { leaf, from: at, to: at + leaf.size }; at += leaf.size; return s; });
}

/** Every cell: { key, zone, lane, corners (template metres, front-left first), centre, width, depth }. */
export function cells(grid) {
  const zs = spans(grid.zones);
  const ls = spans(grid.lanes);
  return zs.flatMap((z) => ls.map((l) => {
    // Zone 0 is the front: v from +depth/2 downwards.
    const v0 = -z.from; const v1 = -z.to; const u0 = l.from; const u1 = l.to;
    const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => toTemplate(grid, u, v));
    return { key: cellKey(z.leaf.id, l.leaf.id), zone: z.leaf, lane: l.leaf, u0, u1, v0, v1, corners, centre: toTemplate(grid, (u0 + u1) / 2, (v0 + v1) / 2), width: u1 - u0, depth: v0 - v1 };
  }));
}

/** The cell a point (template metres) is in, or null outside the grid. A point on a shared edge is in the cell nearer the front and left. */
export function cellAt(grid, point) {
  const t = (grid.facing * Math.PI) / 180;
  const u = point.x * Math.cos(t) - point.y * Math.sin(t);
  const v = point.x * Math.sin(t) + point.y * Math.cos(t);
  return cells(grid).find((c) => u >= c.u0 && u <= c.u1 && v <= c.v0 && v >= c.v1) ?? null;
}

/** How a cell lays out n units: its arrangement, or auto (columns to suit its shape); rows grow to fit. */
export function arrangementOf(grid, key, n, width, depth) {
  const set = grid.cells?.[key];
  if (set) return { rows: Math.max(set.rows, Math.ceil(n / set.cols)), cols: set.cols, auto: false };
  const cols = Math.max(1, Math.min(n || 1, Math.round(Math.sqrt(((n || 1) * width) / depth)) || 1));
  return { rows: Math.max(1, Math.ceil((n || 1) / cols)), cols, auto: true };
}

/** The template with every unit in a cell placed on its cell's grid (slots renumbered 0…), facing the front. */
export function layout(template) {
  const grid = template.grid;
  if (!grid) return template;
  const at = new Map();
  for (const c of cells(grid)) {
    const list = cellUnits(template, c.zone.id, c.lane.id);
    if (!list.length) continue;
    const { rows, cols } = arrangementOf(grid, c.key, list.length, c.width, c.depth);
    list.forEach((u, i) => {
      const r = Math.floor(i / cols); const k = i % cols;
      const p = toTemplate(grid, c.u0 + ((k + 0.5) * c.width) / cols, c.v0 - ((r + 0.5) * c.depth) / rows);
      at.set(u.id, { x: Math.round(p.x), y: Math.round(p.y), slot: i });
    });
  }
  return { ...template, units: template.units.map((u) => (at.has(u.id) ? { ...u, x: at.get(u.id).x, y: at.get(u.id).y, facing: grid.facing, cell: { ...u.cell, slot: at.get(u.id).slot } } : u)) };
}

/** A placed graphic that is part of a zone grid: a zone's area or a line between lanes (D89). */
export const isGridGraphic = (graphic) => typeof graphic?.link?.key === 'string' && graphic.link.key.startsWith('grid:');

/**
 * The grid as template graphics, for the map (linked by key so a placed SITTEMP follows the model):
 * each leaf zone an area with its name; each line between lanes a boundary named by the lanes beside it.
 */
export function gridGraphics(grid) {
  const zs = spans(grid.zones);
  const ls = spans(grid.lanes);
  const left = ls[0].from; const right = ls.at(-1).to;
  const clip = (s) => s.slice(0, 40);
  const zoneAreas = zs.map((z) => ({
    kind: 'area', side: 'hostile', label: clip(leafName(z.leaf)), key: `grid:zone:${z.leaf.id}`,
    points: [[left, -z.from], [right, -z.from], [right, -z.to], [left, -z.to]].map(([u, v]) => toTemplate(grid, u, v)),
  }));
  const top = -zs[0].from; const bottom = -zs.at(-1).to;
  const laneLines = ls.slice(1).map((l, i) => ({
    kind: 'boundary', side: 'hostile', label: clip(`${leafName(ls[i].leaf)} | ${leafName(l.leaf)}`), key: `grid:lane:${l.leaf.id}`,
    points: [toTemplate(grid, l.from, top), toTemplate(grid, l.from, bottom)],
  }));
  return [...zoneAreas, ...laneLines];
}
