// A zone grid drawn to be read rather than to scale (D100): every zone and lane keeps its place and
// its name, and is made as big as the units in its cells need. Like units in a cell are drawn as one
// stack with their number. Pure: sizes in, places out.
//
//   stacksOf(template)  → which units are drawn together
//   fitGrid({ … })      → where each cell and each stack goes, and a way to draw anything else
//                         (lines, units in no cell) so that it stays in the zone and lane it is in
import { cells as gridCells, cellKey, leaves, leafName, bandSize } from '../../domain/zone-grid.js';

const amplifierOf = (u) => u.modifiers?.reinforcedReduced ?? '';
/** Units are alike when they are drawn the same: symbol, (+)/(-) and HVT. */
const likeness = (u) => `${u.sidc}|${amplifierOf(u)}|${u.hvt ? 1 : 0}`;

/**
 * The template's units as they are drawn: alone, or stacked with the like units of their cell.
 * A unit in no cell, or one that moves (a play's `end`), is always drawn alone.
 * @returns {{ id: string, cell: string|null, units: object[], indexes: number[] }[]} `indexes` into template.units;
 *   the stacks of a cell come in slot order (by their first unit)
 */
export function stacksOf(template, { stack = true } = {}) {
  const out = [];
  const byKey = new Map();
  const order = template.units.map((u, i) => ({ u, i }))
    .sort((a, b) => (a.u.cell?.slot ?? 0) - (b.u.cell?.slot ?? 0) || a.i - b.i);
  for (const { u, i } of order) {
    const cell = template.grid && u.cell ? cellKey(u.cell.zone, u.cell.lane) : null;
    const key = stack && cell && !u.end ? `${cell}|${likeness(u)}` : null;
    const found = key ? byKey.get(key) : null;
    if (found) { found.units.push(u); found.indexes.push(i); continue; }
    const made = { id: String(u.id ?? i), cell, units: [u], indexes: [i] };
    if (key) byKey.set(key, made);
    out.push(made);
  }
  return out;
}

const rad = (deg) => (deg * Math.PI) / 180;

/**
 * @param {{ grid: object, boxes: { cell: string|null, w: number, h: number }[], area: { x, y, w, h },
 *           pad?: number, minLane?: (leaf) => number, minZone?: (leaf) => number, maxGrow?: number }} input
 *   boxes: the room each stack needs upright on the slide (pixels), with its cell's key.
 *   area: where the grid may be drawn. minLane/minZone: the least a band may be (room for its name).
 * @returns {{ fit: number, scale: number, cells: object[], places: ({ x, y }|null)[], toSlide(p): { x, y },
 *             zones: object[], lanes: object[], out: { left, front } }}
 *   fit: how many times over the boxes fit the area (below 1: they do not). scale: what the grid is drawn at, `fit` up to
 *   `maxGrow`; at 1 the room left over goes to the bands. places: each box's centre (null: in no cell).
 *   toSlide: a template point in metres to the slide, keeping it in its zone and lane.
 */
export function fitGrid({ grid, boxes, area, pad = 10, minLane = () => 40, minZone = () => 40, maxGrow = 1 }) {
  const t = rad(grid.facing);
  const [cos, sin] = [Math.abs(Math.cos(t)), Math.abs(Math.sin(t))];
  const upright = Math.abs(Math.cos(2 * t)) > 0.999; // the front faces up, down, left or right
  const laneLeaves = leaves(grid.lanes);
  const zoneLeaves = leaves(grid.zones);
  const all = gridCells(grid);
  const inCell = new Map(all.map((c) => [c.key, []]));
  boxes.forEach((b, i) => { if (b.cell && inCell.has(b.cell)) inCell.get(b.cell).push(i); });

  // One slot per cell, big enough for its largest stack; across the lanes and along the zones.
  const slots = new Map(all.filter((c) => inCell.get(c.key).length).map((c) => {
    const list = inCell.get(c.key);
    const w = Math.max(...list.map((i) => boxes[i].w)); const h = Math.max(...list.map((i) => boxes[i].h));
    return [c.key, { across: w * cos + h * sin, along: w * sin + h * cos }];
  }));
  const laneNeed = laneLeaves.map((l) => minLane(l));
  const zoneNeed = zoneLeaves.map((z) => minZone(z));
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const boxOf = (across, along) => ({ w: across * cos + along * sin, h: across * sin + along * cos });

  // Every cell of a zone is given the same number of rows at most (`rowsOf` the zone); a cell with its own
  // arrangement keeps its columns. More rows make the zone deeper and its lanes narrower.
  const attempt = (rowsOf) => {
    const lanes = [...laneNeed]; const zones = [...zoneNeed];
    const arrangements = new Map();
    all.forEach((c, n) => {
      const count = inCell.get(c.key).length;
      if (!count) return;
      const slot = slots.get(c.key);
      const li = n % laneLeaves.length; const zi = Math.floor(n / laneLeaves.length);
      const set = grid.cells?.[c.key];
      const cols = Math.max(1, Math.min(count, set ? set.cols : Math.ceil(count / rowsOf[zi])));
      const rows = Math.ceil(count / cols);
      arrangements.set(c.key, { cols, rows });
      lanes[li] = Math.max(lanes[li], cols * slot.across + 2 * pad);
      zones[zi] = Math.max(zones[zi], rows * slot.along + 2 * pad);
    });
    const need = boxOf(sum(lanes), sum(zones));
    return { rowsOf, lanes, zones, arrangements, fit: Math.min(area.w / need.w, area.h / need.h) };
  };
  // From a few starts, a zone at a time is given a row more or a row fewer for as long as that fits better.
  const most = zoneLeaves.map((_, zi) => Math.max(1, ...all.filter((_c, n) => Math.floor(n / laneLeaves.length) === zi).map((c) => inCell.get(c.key).length)));
  const climb = (start) => {
    let at = attempt(start);
    for (let turn = 0; turn < 200; turn++) {
      let better = null;
      at.rowsOf.forEach((r, zi) => {
        for (const next of [r + 1, r - 1]) {
          if (next < 1 || next > most[zi]) continue;
          const tried = attempt(at.rowsOf.map((v, i) => (i === zi ? next : v)));
          if (tried.fit > (better ?? at).fit + 1e-9) better = tried;
        }
      });
      if (!better) break;
      at = better;
    }
    return at;
  };
  const best = [1, 2, 3, 5].map((r) => climb(most.map((m) => Math.min(r, m)))).reduce((a, b) => (b.fit > a.fit + 1e-9 ? b : a));
  const scale = Math.min(best.fit, maxGrow);

  // Bands at the scale that fits; room left over goes to the bands by their real size.
  let lanes = best.lanes.map((v) => v * scale);
  let zones = best.zones.map((v) => v * scale);
  if (upright) {
    const sideways = sin > 0.5; // the lanes run up the slide
    const grow = (sizes, leafs, room) => {
      const spare = room - sum(sizes); const metres = sum(leafs.map((l) => l.size));
      return spare > 0 ? sizes.map((v, i) => v + (spare * leafs[i].size) / metres) : sizes;
    };
    lanes = grow(lanes, laneLeaves, sideways ? area.h : area.w);
    zones = grow(zones, zoneLeaves, sideways ? area.w : area.h);
  }
  const across = sum(lanes); const along = sum(zones);
  const cx = area.x + area.w / 2; const cy = area.y + area.h / 2;
  /** Grid pixels (a from the left edge, d back from the front edge) to the slide. */
  const local = (a, d) => {
    const u = a - across / 2; const v = along / 2 - d;
    return { x: cx + u * Math.cos(t) + v * Math.sin(t), y: cy - (-u * Math.sin(t) + v * Math.cos(t)) };
  };
  const starts = (sizes) => sizes.reduce((list, v) => [...list, list.at(-1) + v], [0]);
  const laneAt = starts(lanes); const zoneAt = starts(zones);

  const places = boxes.map(() => null);
  const cells = all.map((c, n) => {
    const li = n % laneLeaves.length; const zi = Math.floor(n / laneLeaves.length);
    const [a0, a1, d0, d1] = [laneAt[li], laneAt[li + 1], zoneAt[zi], zoneAt[zi + 1]];
    const arrangement = best.arrangements.get(c.key);
    if (arrangement) inCell.get(c.key).forEach((box, i) => {
      const r = Math.floor(i / arrangement.cols); const col = i % arrangement.cols;
      places[box] = local(a0 + ((col + 0.5) * (a1 - a0)) / arrangement.cols, d0 + ((r + 0.5) * (d1 - d0)) / arrangement.rows);
    });
    return { key: c.key, zone: c.zone, lane: c.lane, corners: [local(a0, d0), local(a1, d0), local(a1, d1), local(a0, d1)], centre: local((a0 + a1) / 2, (d0 + d1) / 2) };
  });
  // The grid's lines, each once: its outline, then the edges between zones and between lanes.
  const outline = [local(0, 0), local(across, 0), local(across, along), local(0, along)];
  const edges = [...zoneAt.slice(1, -1).map((d) => [local(0, d), local(across, d)]), ...laneAt.slice(1, -1).map((a) => [local(a, 0), local(a, along)])];

  // Anything else: a point keeps its place within its lane and its zone (beyond the grid, at the grid's average scale).
  const warp = (metres, leafs, at) => {
    const total = sum(leafs.map((l) => l.size));
    let from = 0;
    if (metres < 0 || metres > total) return (metres * at.at(-1)) / total;
    for (let i = 0; i < leafs.length; i++) {
      if (metres <= from + leafs[i].size) return at[i] + ((metres - from) / leafs[i].size) * (at[i + 1] - at[i]);
      from += leafs[i].size;
    }
    return at.at(-1);
  };
  const width = sum(grid.lanes.map(bandSize)); const depth = sum(grid.zones.map(bandSize));
  const toSlide = (p) => {
    const u = p.x * Math.cos(t) - p.y * Math.sin(t); const v = p.x * Math.sin(t) + p.y * Math.cos(t);
    return local(warp(u + width / 2, laneLeaves, laneAt), warp(depth / 2 - v, zoneLeaves, zoneAt));
  };

  return {
    fit: best.fit, scale, cells, places, toSlide, outline, edges,
    zones: zoneLeaves.map((leaf, i) => ({ leaf, name: leafName(leaf), size: zones[i], left: local(0, (zoneAt[i] + zoneAt[i + 1]) / 2) })),
    lanes: laneLeaves.map((leaf, i) => ({ leaf, name: leafName(leaf), size: lanes[i], front: local((laneAt[i] + laneAt[i + 1]) / 2, 0) })),
    // Which way is out of the grid from its left edge and from its front (unit vectors on the slide, y down).
    out: { left: { x: -Math.cos(t), y: -Math.sin(t) }, front: { x: Math.sin(t), y: -Math.cos(t) } },
  };
}

/** A segment cut into pieces, so a straight line in the template bends where the zones change size. */
export function densify(points, closed = false, pieces = 12) {
  const list = closed ? [...points, points[0]] : points;
  const out = [];
  for (let i = 0; i + 1 < list.length; i++) {
    for (let n = 0; n < pieces; n++) out.push({ x: list[i].x + ((list[i + 1].x - list[i].x) * n) / pieces, y: list[i].y + ((list[i + 1].y - list[i].y) * n) / pieces });
  }
  if (!closed && list.length) out.push(list.at(-1));
  return out;
}

/** Text cut into at most `lines` lines of `chars` characters, at spaces; what does not fit ends in "…". */
export function clipLines(text, chars, lines = 2) {
  const out = [];
  let line = '';
  // A word too long for a line may also break after a slash (Reconnaissance/Cavalry/Scout).
  const words = String(text).split(/\s+/).filter(Boolean).flatMap((w) => (w.length > chars ? w.split(/(?<=\/)/) : [w]));
  for (const word of words) {
    if (!line) line = word;
    else if (line.endsWith('/') && line.length + word.length <= chars) line += word;
    else if (!line.endsWith('/') && line.length + 1 + word.length <= chars) line += ` ${word}`;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  const cut = (s) => (s.length > chars ? `${s.slice(0, Math.max(1, chars - 1))}…` : s);
  if (out.length <= lines) return out.map(cut);
  const last = out[lines - 1];
  return [...out.slice(0, lines - 1).map(cut), last.length + 1 > chars ? `${last.slice(0, Math.max(1, chars - 1))}…` : `${last}…`];
}
