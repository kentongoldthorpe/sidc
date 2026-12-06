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
  // More effects and tasks (D115). Drawn to the standard's form in fixed proportions between two
  // points; not checked against the manual or a renderer.
  turn: Object.freeze({ code: 'TRN', letter: 'T', name: 'Turn', points: 'where the enemy comes from, then where he is turned to' }),
  canalize: Object.freeze({ code: 'CNZ', letter: 'C', name: 'Canalize', points: 'the closed end, then the open end the enemy is led through' }),
  contain: Object.freeze({ code: 'CNT', letter: 'C', name: 'Contain', points: 'the unit, then the enemy contained' }),
  breach: Object.freeze({ code: 'BRH', letter: 'B', name: 'Breach', points: 'the near side, then the far side of the obstacle' }),
  bypass: Object.freeze({ code: 'BYP', letter: 'B', name: 'Bypass', points: 'the near side, then the far side of what is bypassed' }),
  clear: Object.freeze({ code: 'CLR', letter: 'C', name: 'Clear', points: 'the unit, then the line it clears to' }),
  penetrate: Object.freeze({ code: 'PEN', letter: 'P', name: 'Penetrate', points: 'the unit, then the line it breaks through' }),
  isolate: Object.freeze({ code: 'ISO', letter: 'I', name: 'Isolate', points: 'one side of the place, then the opposite side' }),
  secure: Object.freeze({ code: 'SEC', letter: 'S', name: 'Secure', points: 'one side of the place, then the opposite side' }),
  occupy: Object.freeze({ code: 'OCC', letter: 'O', name: 'Occupy', points: 'one side of the place, then the opposite side' }),
  retain: Object.freeze({ code: 'RTN', letter: 'R', name: 'Retain', points: 'one side of the place, then the opposite side' }),
  seize: Object.freeze({ code: 'SZE', letter: 'S', name: 'Seize', points: 'the unit, then what it seizes' }),
  // A position, not a task: an elongated oval, the unit's size marked on its front edge (D91).
  battlePosition: Object.freeze({ code: 'BP', letter: 'BP', name: 'Battle position', points: 'its left flank, then its right flank, as the defender faces his front' }),
});
export const TASK_KINDS = Object.freeze(Object.keys(TASKS));
/** The size typed on a battle position (its annotation), when it reads as one: drawn, not written. */
export const sizeTyped = (graphic) => (graphic.kind === 'battlePosition' || graphic.kind === 'mobilityCorridor') && Boolean(readCorridorSize(graphic.annotation));
/** Tasks whose letter and name can be turned off together in Layers (D115): all but the battle position, which is a place. */
export const hasTaskLabel = (kind) => isTask(kind) && kind !== 'battlePosition';
export const isTask = (kind) => typeof kind === 'string' && Object.hasOwn(TASKS, kind);

/** What is written on a task: its letter, then the name typed ("S 9-21", "CATK 4-21"). */
export function taskText(graphic) {
  const { letter } = TASKS[graphic.kind];
  const label = graphic.label ?? '';
  if (!letter || graphic.noLetter) return label; // noLetter: a way of looking (D115), never stored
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

/** An open arrowhead whose tip is at `tip`, pointing along the direction (du, dv). */
const headAt = ([u, v], [du, dv], size = HEAD) => {
  const n = Math.hypot(du, dv) || 1;
  const [a, b] = [du / n, dv / n];
  return [[u - a * size + b * size * 0.6, v - b * size - a * size * 0.6], [u, v], [u - a * size - b * size * 0.6, v - b * size + a * size * 0.6]];
};
const deg = (d) => (d * Math.PI) / 180;
/** An arc about (cu, cv) from one angle to another (degrees, anticlockwise positive), as a line. */
const arc = (cu, cv, r, from, to, steps = 32) => Array.from({ length: steps + 1 }, (_, i) => { const t = deg(from + ((to - from) * i) / steps); return [cu + r * Math.cos(t), cv + r * Math.sin(t)]; });
/** Short strokes across an arc at each angle: from the arc inwards (`way` −1) or outwards (1). */
const teeth = (cu, cv, r, angles, way, size = 0.08) => angles.map((d) => [[cu + r * Math.cos(deg(d)), cv + r * Math.sin(deg(d))], [cu + (r + way * size) * Math.cos(deg(d)), cv + (r + way * size) * Math.sin(deg(d))]]);
/** Three sides of a box, closed at the first point and open at the last; `ends` draws what is at each open end. */
const bracket = (ends) => {
  const h = 0.3;
  return { lines: [[[1, h], [0, h], [0, -h], [1, -h]], ...ends(h)], text: [0.14, 0] };
};
/** A ring round a place whose opposite sides are the first and last point: it starts just past the last point and ends short of it. */
const RING = Object.freeze({ c: [0.5, 0], r: 0.5, from: 20, to: 340 });
const ringEnd = () => [RING.c[0] + RING.r * Math.cos(deg(RING.to)), RING.c[1] + RING.r * Math.sin(deg(RING.to))];
const ringWay = () => [-Math.sin(deg(RING.to)), Math.cos(deg(RING.to))]; // the way the ring is going at its end
const ring = (...more) => ({ lines: [arc(...RING.c, RING.r, RING.from, RING.to, 48), ...more], text: [0.5, 0.5] });

const SHAPES = Object.freeze({
  // A quarter turn: the enemy comes in at the first point and is turned towards the last; a bar across where he comes in.
  turn: () => {
    const r = Math.SQRT1_2;
    return { lines: [arc(0.5, -0.5, r, 135, 45, 24), headAt([1, 0], [1, -1]), [[-0.09, 0.09], [0.09, -0.09]]], text: [0.5, r - 0.5] };
  },
  // The ends turn outwards and back: the enemy is led in between the sides.
  canalize: () => bracket((h) => [[[1, h], [0.9, h + 0.1]], [[1, -h], [0.9, -h - 0.1]]]),
  // The ends turn outwards and on: a gap opened through an obstacle.
  breach: () => bracket((h) => [[[1, h], [1.1, h + 0.1]], [[1, -h], [1.1, -h - 0.1]]]),
  // The ends are arrows: round it and on.
  bypass: () => bracket((h) => [headAt([1, h], [1, 0]), headAt([1, -h], [1, 0])]),
  // Three arrows to a bar: everything up to the line.
  clear: () => ({ lines: [[[1, -0.3], [1, 0.3]], ...arrow(0, 0.2, 1, 0.2), ...arrow(0, 0, 1, 0), ...arrow(0, -0.2, 1, -0.2)], text: [0.45, 0] }),
  // An arrow through to a bar.
  penetrate: () => ({ lines: [...arrow(0, 0, 1, 0), [[1, -0.3], [1, 0.3]]], text: [0.45, 0] }),
  // A stem to a half ring that cups the enemy, teeth pointing in at him.
  contain: () => ({ lines: [[[0, 0], [0.4, 0]], arc(0.7, 0, 0.3, 90, 270, 24), ...teeth(0.7, 0, 0.3, [110, 145, 180, 215, 250], -1)], text: [0.2, 0] }),
  // A ring with teeth pointing in, ending in an arrow.
  isolate: () => ring(headAt(ringEnd(), ringWay()), ...teeth(...RING.c, RING.r, [60, 100, 140, 180, 220, 260, 300], -1)),
  // A ring ending in an arrow.
  secure: () => ring(headAt(ringEnd(), ringWay())),
  // A ring ending in a cross.
  occupy: () => {
    const [u, v] = ringEnd(); const s = 0.06;
    return ring([[u - s, v - s], [u + s, v + s]], [[u - s, v + s], [u + s, v - s]]);
  },
  // A ring with strokes pointing out.
  retain: () => ring(...teeth(...RING.c, RING.r, [20, 60, 100, 140, 180, 220, 260, 300, 340], 1)),
  // A small ring where the unit is, and an arc from it over to what is seized, ending in an arrow.
  seize: () => {
    const r = Math.SQRT1_2;
    return { lines: [arc(0, 0, 0.08, 0, 360, 16), arc(0.5, -0.5, r, 135, 45, 24), headAt([1, 0], [1, -1])], text: [0.5, r - 0.5] };
  },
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
const SHAPE_OF = Object.freeze({ screen: 'security', guard: 'security', cover: 'security', block: 'block', fix: 'fix', disrupt: 'disrupt', delay: 'rearward', withdraw: 'rearward', attackByFire: 'attackByFire', supportByFire: 'supportByFire', ambush: 'ambush', ...Object.fromEntries(['turn', 'canalize', 'contain', 'breach', 'bypass', 'clear', 'penetrate', 'isolate', 'secure', 'occupy', 'retain', 'seize'].map((k) => [k, k])) });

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
