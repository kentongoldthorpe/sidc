// Tactical task graphics (D88): what a unit is to do, drawn the way an overlay draws it.
//   Each is a line kind. Its first point is where the unit is (or one flank), its last point where
//   the task takes effect (or the other flank); the symbol is worked out between those two and
//   grows with the distance between them. A counterattack follows all its points.
// The shapes follow the Army's tactical mission task symbols (FM 1-02.2, MIL-STD-2525), which
// ATP 7-100.3 also uses in its figures. They were checked (D91) against two open-source renderers of
// the standard (milgraphics, mil-sym-ts): block, fix, disrupt, delay and withdraw, ambush, attack and
// support by fire, the screen family and the counterattack. Not checked against the manual itself.
import { plane, avenueOutline, readCorridorSize } from './mobility.js';

/**
 * The tasks: the letter written on the symbol ('' for none), and where the first and last point go.
 * `code` is the kind's code in a workbook.
 */
export const TASKS = Object.freeze({
  screen: Object.freeze({ code: 'SCR', letter: 'S', name: 'Screen', points: 'one flank, then the other' }),
  guard: Object.freeze({ code: 'GRD', letter: 'G', name: 'Guard', points: 'one flank, then the other' }),
  cover: Object.freeze({ code: 'COV', letter: 'C', name: 'Cover', points: 'one flank, then the other' }),
  block: Object.freeze({ code: 'BLK', letter: 'B', name: 'Block', points: 'the unit, then where the enemy is stopped' }),
  fix: Object.freeze({ code: 'FIX', letter: 'F', name: 'Fix', points: 'the unit, then the enemy fixed' }),
  disrupt: Object.freeze({ code: 'DSR', letter: 'D', name: 'Disrupt', points: 'the unit, then how far it reaches' }),
  delay: Object.freeze({ code: 'DLY', letter: 'D', name: 'Delay', points: 'the forward position, then where it falls back to' }),
  withdraw: Object.freeze({ code: 'WDR', letter: 'W', name: 'Withdraw', points: 'the forward position, then where it falls back to' }),
  counterattack: Object.freeze({ code: 'CATK', letter: 'CATK', name: 'Counterattack', points: 'the path, ending at the objective' }),
  attackByFire: Object.freeze({ code: 'ABF', letter: '', name: 'Attack by fire', points: 'the firing position, then the target' }),
  supportByFire: Object.freeze({ code: 'SBF', letter: '', name: 'Support by fire', points: 'the firing position, then the target' }),
  ambush: Object.freeze({ code: 'AMB', letter: '', name: 'Ambush', points: 'the ambush position, then the kill zone' }),
  // A position, not a task: an elongated oval, the unit's size marked on its front edge (D91).
  battlePosition: Object.freeze({ code: 'BP', letter: 'BP', name: 'Battle position', points: 'its left flank, then its right flank, as the defender faces his front' }),
});
export const TASK_KINDS = Object.freeze(Object.keys(TASKS));
/** The size typed on a battle position (its annotation), when it reads as one: drawn, not written. */
export const sizeTyped = (graphic) => (graphic.kind === 'battlePosition' || graphic.kind === 'mobilityCorridor') && Boolean(readCorridorSize(graphic.annotation));
export const isTask = (kind) => typeof kind === 'string' && Object.hasOwn(TASKS, kind);

/** What is written on a task: its letter, then the name typed ("S 9-21", "CATK 4-21"). */
export function taskText(graphic) {
  const { letter } = TASKS[graphic.kind];
  const label = graphic.label ?? '';
  if (!letter) return label;
  const upper = label.toUpperCase();
  return upper === letter || upper.startsWith(`${letter} `) ? label : [letter, label].filter(Boolean).join(' ');
}

// Shapes in a frame along the first-to-last line: u runs 0 (first point) to 1 (last point), v is to
// the left of that direction, both in units of the line's length.
const HEAD = 0.07;
/** An open arrowhead whose tip is at (u, v), pointing along +u (`way` 1) or −u (−1). */
const head = (u, v, way = 1, size = HEAD) => [[u - way * size, v + size * 0.6], [u, v], [u - way * size, v - size * 0.6]];
const arrow = (u0, v0, u1, v1) => [[[u0, v0], [u1, v1]], head(u1, v1, Math.sign(u1 - u0) || 1)];
/** The foot of a firing position at u = 0, `half` wide each way: a bar whose ends turn back. */
const foot = (half) => [[-0.1, -half - 0.1], [0, -half], [0, half], [-0.1, half + 0.1]];

const SHAPES = Object.freeze({
  // A line between the flanks; towards each flank a lightning bolt ending in an arrow.
  security: () => {
    const bolt = [[0.5, 0], [0.8, -0.04], [0.7, 0.04], [1, 0]];
    const mirror = (line) => line.map(([u, v]) => [1 - u, -v]);
    const tip = [[0.93, 0.05], [1, 0], [0.94, -0.045]];
    // The unit sits in the middle; the letter is written on each arm.
    return { lines: [bolt, tip, mirror(bolt), mirror(tip)], text: [0.36, 0], also: [0.64, 0] };
  },
  // A stem to a bar across the enemy's way: a T.
  block: () => ({ lines: [[[0, 0], [1, 0]], [[1, -0.35], [1, 0.35]]], text: [0.45, 0] }),
  // An arrow whose middle is a zigzag.
  fix: () => ({ lines: [[[0, 0], [0.25, 0], ...Array.from({ length: 10 }, (_, i) => [0.275 + i * 0.05, i % 2 ? -0.06 : 0.06]), [0.75, 0], [1, 0]], head(1, 0)], text: [0.12, 0] }),
  // A short stem to a bar; from the bar three arrows: the longest from one end, four fifths of it
  // from the middle, three fifths from the other end (the proportions MIL-STD-2525 renderers use).
  disrupt: () => {
    const bar = 1 / 6; const reach = 5 / 6;
    return { lines: [[[0, 0], [bar, 0]], [[bar, -0.25], [bar, 0.25]], ...arrow(bar, 0.25, bar + reach * 0.6, 0.25), ...arrow(bar, 0, bar + reach * 0.8, 0), ...arrow(bar, -0.25, 1, -0.25)], text: [0.08, 0] };
  },
  // An arrow to the rear; at the forward end the line hooks round and back.
  rearward: () => {
    const r = 0.1;
    const hook = Array.from({ length: 9 }, (_, i) => { const t = (-90 - i * 22.5) * (Math.PI / 180); return [0.15 + r * Math.cos(t), r + r * Math.sin(t)]; });
    return { lines: [[[1, 0], ...hook], head(1, 0)], text: [0.6, 0] }; // the hook is a half circle and ends there
  },
  attackByFire: () => ({ lines: [...arrow(0, 0, 1, 0), foot(0.15)], text: [0.5, 0] }),
  supportByFire: () => ({ lines: [foot(0.2), ...arrow(0, 0.2, 1, 0.2), ...arrow(0, -0.2, 1, -0.2)], text: [0.5, 0] }),
  // A bow and its arrow: the arc faces the kill zone, short strokes behind it.
  ambush: () => {
    const bow = (t) => [0.3 - 0.2 * t * t, 0.3 * t];
    const arc = Array.from({ length: 13 }, (_, i) => bow(-1 + i / 6));
    const strokes = [-0.8, -0.5, -0.2, 0.2, 0.5, 0.8].map((t) => { const [u, v] = bow(t); return [[u, v], [u - 0.12, v]]; });
    return { lines: [arc, ...arrow(0.3, 0, 1, 0), ...strokes], text: [0.65, 0] };
  },
});
/** The strokes, crosses or dots of a unit's size, centred at (u, v) on a line running along u. */
function sizeMarks(marks, u, v) {
  const t = 0.07; // half the height of a stroke
  if (marks === 'I') return { lines: [[[u, v - t], [u, v + t]]], dots: [] };
  if (marks === 'II') return { lines: [-0.028, 0.028].map((d) => [[u + d, v - t], [u + d, v + t]]), dots: [] };
  if (marks === 'X' || marks === 'XX') {
    const s = 0.045;
    return { lines: (marks === 'X' ? [0] : [-0.06, 0.06]).flatMap((d) => [[[u + d - s, v - t], [u + d + s, v + t]], [[u + d - s, v + t], [u + d + s, v - t]]]), dots: [] };
  }
  return { lines: [], dots: [-0.06, 0, 0.06].map((d) => [u + d, v]) };
}
/** A battle position: an oval between its flanks, a fifth as deep each way as it is wide, its front to the left of first-to-last. */
function battlePosition(size) {
  const depth = 0.2;
  const oval = Array.from({ length: 49 }, (_, i) => { const t = (i / 48) * 2 * Math.PI; return [0.5 + 0.5 * Math.cos(t), depth * Math.sin(t)]; });
  const marks = size ? sizeMarks(size.marks, 0.5, depth) : { lines: [], dots: [] };
  return { lines: [oval, ...marks.lines], dots: marks.dots, text: [0.5, 0] };
}
const SHAPE_OF = Object.freeze({ screen: 'security', guard: 'security', cover: 'security', block: 'block', fix: 'fix', disrupt: 'disrupt', delay: 'rearward', withdraw: 'rearward', attackByFire: 'attackByFire', supportByFire: 'supportByFire', ambush: 'ambush' });

/** The point a `share` of the way along a path (by its length on a flat plane through its first point). */
function partWay(points, share) {
  const pl = plane(points[0]);
  const flat = points.map(pl.to);
  const legs = flat.slice(1).map((p, i) => Math.hypot(p.x - flat[i].x, p.y - flat[i].y));
  let left = legs.reduce((a, b) => a + b, 0) * share;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i] || i === legs.length - 1) {
      const t = legs[i] ? Math.min(1, left / legs[i]) : 0;
      return pl.from({ x: flat[i].x + (flat[i + 1].x - flat[i].x) * t, y: flat[i].y + (flat[i + 1].y - flat[i].y) * t });
    }
    left -= legs[i];
  }
  return points[0];
}

/**
 * A task's symbol from its points.
 * @param {string} kind
 * @param {{ lat: number, lng: number }[]} points
 * @param {string} [annotation]  a battle position: the size of its unit typed by hand (I, II, X…)
 * @returns {{ lines: { lat, lng }[][], dots: { lat, lng }[], dashed: boolean, hollow: boolean, textAt: { lat, lng }, alsoAt: { lat, lng } | null } | null}
 *   lines: what to draw; dots: filled dots (a platoon's size); dashed: drawn dashed (a counterattack);
 *   hollow: the first line is an outline to fill lightly; textAt: where the letter and name go;
 *   alsoAt: where the letter is written a second time (a screen's other arm)
 */
export function taskSymbol(kind, points, annotation = '') {
  if (!isTask(kind) || !Array.isArray(points) || points.length < 2) return null;
  if (kind === 'counterattack') {
    const outline = avenueOutline(points);
    if (!outline) return null;
    return { lines: [outline.outline], dots: [], dashed: true, hollow: true, textAt: partWay(points, 0.4), alsoAt: null };
  }
  const pl = plane(points[0]);
  const end = pl.to(points.at(-1));
  const length = Math.hypot(end.x, end.y);
  if (!(length > 0)) return null;
  const along = { x: end.x / length, y: end.y / length };
  const side = { x: -along.y, y: along.x };
  const at = ([u, v]) => pl.from({ x: (along.x * u + side.x * v) * length, y: (along.y * u + side.y * v) * length });
  const shape = kind === 'battlePosition' ? battlePosition(readCorridorSize(annotation)) : SHAPES[SHAPE_OF[kind]]();
  return { lines: shape.lines.map((line) => line.map(at)), dots: (shape.dots ?? []).map(at), dashed: false, hollow: false, textAt: at(shape.text), alsoAt: shape.also ? at(shape.also) : null };
}
