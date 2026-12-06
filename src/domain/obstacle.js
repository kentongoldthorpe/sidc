// Obstacles drawn on a COA or a threat model (D112): wire and mines.
//   wireObstacle  a line with crosses along it (wire, unspecified)
//   concertina    a line with loops along it (concertina wire)
//   minefield     an area with three mines in its middle
//   mine          a point: one filled mark
// Obstacles are green whichever side laid them, and never dashed: a dashed obstacle would read as
// planned, not as the enemy's. Their marks are worked out in flat metres, so the same function
// serves a threat model (already metres) and, through a plane at the first point, the map.
import { plane } from './mobility.js';

export const OBSTACLES = Object.freeze({
  wireObstacle: Object.freeze({ shape: 'line', name: 'Wire obstacle', code: 'WIRE' }),
  concertina: Object.freeze({ shape: 'line', name: 'Concertina wire', code: 'CW' }),
  minefield: Object.freeze({ shape: 'area', name: 'Minefield', code: 'MF' }),
  mine: Object.freeze({ shape: 'point', name: 'Mine', code: 'MN' }),
});
export const OBSTACLE_KINDS = Object.freeze(Object.keys(OBSTACLES));
export const OBSTACLE_COLOR = '#00882e';
export const isObstacle = (kind) => Object.hasOwn(OBSTACLES, kind);

const CROSSES = 8; // along a wire obstacle, whatever its length: it reads the same at any scale
const LOOPS = 12;
const circle = (c, r, steps = 16) => Array.from({ length: steps + 1 }, (_, i) => ({ x: c.x + r * Math.cos(((i % steps) / steps) * 2 * Math.PI), y: c.y + r * Math.sin(((i % steps) / steps) * 2 * Math.PI) })); // closed: the last point is the first

/** `count` evenly spaced stations along a line: each a point and the line's direction there. */
function stations(points, count) {
  const legs = points.slice(1).map((p, i) => ({ from: points[i], to: p, length: Math.hypot(p.x - points[i].x, p.y - points[i].y) })).filter((l) => l.length > 0);
  const total = legs.reduce((a, l) => a + l.length, 0);
  if (!total) return { total: 0, at: [] };
  const at = [];
  for (let i = 0; i < count; i++) {
    let left = ((i + 0.5) * total) / count;
    const leg = legs.find((l) => { if (left <= l.length) return true; left -= l.length; return false; }) ?? legs.at(-1);
    const u = { x: (leg.to.x - leg.from.x) / leg.length, y: (leg.to.y - leg.from.y) / leg.length };
    at.push({ p: { x: leg.from.x + u.x * Math.min(left, leg.length), y: leg.from.y + u.y * Math.min(left, leg.length) }, u });
  }
  return { total, at };
}

/**
 * The marks of an obstacle whose points are flat metres.
 * @param {string} kind
 * @param {{ x: number, y: number }[]} points
 * @returns {{ lines: { x, y }[][], filled: { x, y }[][] }}  lines to stroke; closed shapes to fill
 */
export function obstacleMarks(kind, points) {
  const none = { lines: [], filled: [] };
  if (!isObstacle(kind) || !points?.length) return none;
  if (kind === 'wireObstacle') {
    const { total, at } = stations(points, CROSSES);
    const h = total / 48; // half a cross
    return { filled: [], lines: at.flatMap(({ p, u }) => {
      const n = { x: -u.y, y: u.x };
      const corner = (a, b) => ({ x: p.x + (u.x * a + n.x * b) * h, y: p.y + (u.y * a + n.y * b) * h });
      return [[corner(-1, -1), corner(1, 1)], [corner(-1, 1), corner(1, -1)]];
    }) };
  }
  if (kind === 'concertina') {
    const { total, at } = stations(points, LOOPS);
    const r = total / (LOOPS * 2.6);
    return { filled: [], lines: at.map(({ p, u }) => circle({ x: p.x - u.y * r, y: p.y + u.x * r }, r)) }; // each loop sits on the line
  }
  if (kind === 'minefield') {
    if (points.length < 3) return none;
    // The mines lie along the field's long axis (the main direction its corners spread in), so a
    // field drawn at an angle has its row at that angle; a square or round one has it level.
    const n = points.length;
    const mean = { x: points.reduce((a, p) => a + p.x, 0) / n, y: points.reduce((a, p) => a + p.y, 0) / n };
    let sxx = 0; let syy = 0; let sxy = 0;
    for (const p of points) { const dx = p.x - mean.x; const dy = p.y - mean.y; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const level = Math.abs(sxx - syy) < 1e-9 * (sxx + syy) && Math.abs(sxy) < 1e-9 * (sxx + syy);
    const angle = level ? 0 : Math.atan2(2 * sxy, sxx - syy) / 2;
    const u = { x: Math.cos(angle), y: Math.sin(angle) }; // along
    const v = { x: -u.y, y: u.x }; // across
    const along = points.map((p) => (p.x - mean.x) * u.x + (p.y - mean.y) * u.y);
    const across = points.map((p) => (p.x - mean.x) * v.x + (p.y - mean.y) * v.y);
    const length = Math.max(...along) - Math.min(...along);
    const width = Math.max(...across) - Math.min(...across);
    if (!(length > 0 && width > 0)) return none;
    const a0 = (Math.max(...along) + Math.min(...along)) / 2;
    const c0 = (Math.max(...across) + Math.min(...across)) / 2;
    const at = (a, c) => ({ x: mean.x + u.x * a + v.x * c, y: mean.y + u.y * a + v.y * c });
    // The name sits in the middle. A wide field has its row beside the name, on the lower side of the
    // axis; a narrow one has no room there, so its row is centred across and moved along, past the name.
    const wide = width / 7 >= length / 12;
    const r = wide ? length / 12 : Math.min(length / 17, width / 3.6);
    const side = v.y > 0 ? -1 : 1;
    return { lines: [], filled: [-1, 0, 1].map((i) => circle(wide ? at(a0 + i * r * 2.8, c0 + side * r * 1.8) : at(a0 + r * 4.2 + i * r * 2.8, c0), r)) };
  }
  return none;
}

/** The same marks for an obstacle on the ground: `points` and the result are { lat, lng }. */
export function obstacleSymbol(kind, points) {
  if (!points?.length) return { lines: [], filled: [] };
  const flat = plane(points[0]);
  const marks = obstacleMarks(kind, points.map(flat.to));
  return { lines: marks.lines.map((l) => l.map(flat.from)), filled: marks.filled.map((l) => l.map(flat.from)) };
}
