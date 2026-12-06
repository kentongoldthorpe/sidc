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
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const r = Math.min((Math.max(...xs) - Math.min(...xs)) / 12, (Math.max(...ys) - Math.min(...ys)) / 7);
    if (!(r > 0)) return none;
    const c = { x: xs.reduce((a, b) => a + b, 0) / xs.length, y: ys.reduce((a, b) => a + b, 0) / ys.length };
    return { lines: [], filled: [-1, 0, 1].map((i) => circle({ x: c.x + i * r * 2.8, y: c.y - r * 1.8 }, r)) }; // below the middle: the name sits there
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
