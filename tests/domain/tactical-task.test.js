import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { destination, distance } from '../../src/domain/geodesy.js';
import { TASKS, TASK_KINDS, isTask, hasTaskLabel, taskText, taskSymbol } from '../../src/domain/tactical-task.js';
import { GRAPHIC_KINDS, graphicText, parseNewGraphic } from '../../src/domain/graphic.js';

const A = { lat: 35, lng: -116 };
const B = destination(A, 0, 2000); // 2 km due north
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const east = (p) => distance({ lat: p.lat, lng: A.lng }, p) * Math.sign(p.lng - A.lng);
const north = (p) => distance({ lat: A.lat, lng: p.lng }, p) * Math.sign(p.lat - A.lat);

describe('tactical tasks (D88)', () => {
  it('are line kinds, each with a workbook code of its own', () => {
    assert.deepEqual(TASK_KINDS, ['screen', 'guard', 'cover', 'block', 'fix', 'disrupt', 'delay', 'withdraw', 'counterattack', 'attackByFire', 'supportByFire', 'ambush', 'turn', 'canalize', 'contain', 'breach', 'bypass', 'clear', 'penetrate', 'isolate', 'secure', 'occupy', 'retain', 'seize', 'battlePosition']);
    for (const kind of TASK_KINDS) assert.equal(GRAPHIC_KINDS[kind], 'line');
    assert.equal(new Set(TASK_KINDS.map((k) => TASKS[k].code)).size, TASK_KINDS.length);
    assert.equal(isTask('block'), true);
    assert.equal(isTask('route'), false);
    assert.equal(isTask('toString'), false);
    assert.equal(parseNewGraphic({ kind: 'screen', side: 'hostile', label: '9-21', points: [A, B] }).problems.length, 0);
  });

  it('write their letter before the name, once', () => {
    assert.equal(taskText({ kind: 'screen', label: '' }), 'S');
    assert.equal(taskText({ kind: 'screen', label: '9-21 RECON' }), 'S 9-21 RECON');
    assert.equal(taskText({ kind: 'screen', label: 'SOUTH' }), 'S SOUTH', 'a name that only starts with the letter');
    assert.equal(taskText({ kind: 'counterattack', label: 'CATK 4-21' }), 'CATK 4-21');
    assert.equal(taskText({ kind: 'counterattack', label: 'catk' }), 'catk');
    assert.equal(taskText({ kind: 'attackByFire', label: 'ABF 1' }), 'ABF 1', 'no letter of its own');
    assert.equal(taskText({ kind: 'ambush' }), '');
    assert.equal(graphicText({ kind: 'block', label: '3-21' }), 'B 3-21');
  });

  it('draw every task between its first and last point', () => {
    for (const kind of TASK_KINDS) {
      const s = taskSymbol(kind, [A, B]);
      assert.ok(s.lines.length >= 1, kind);
      for (const p of s.lines.flat()) {
        assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), kind);
        assert.ok(north(p) > -400 && north(p) < 2400 && Math.abs(east(p)) < 1600, `${kind} stays about its points`);
      }
      assert.ok(north(s.textAt) > 0 && north(s.textAt) < 2000, `${kind}: its text is on it`);
    }
  });

  it('a block is a T: a stem to a bar across the last point', () => {
    const [stem, bar] = taskSymbol('block', [A, B]).lines;
    assert.ok(near(north(stem[0]), 0, 1) && near(north(stem[1]), 2000, 2));
    assert.ok(near(north(bar[0]), 2000, 2) && near(north(bar[1]), 2000, 2), 'the bar is at the far end');
    assert.ok(near(Math.abs(east(bar[0]) - east(bar[1])), 1400, 5), 'across the stem');
  });

  it('a screen has an arrow out to each flank, and its letter in the middle', () => {
    const s = taskSymbol('screen', [A, B]);
    const ends = s.lines.map((l) => l.map(north));
    assert.ok(ends.some((l) => l.some((n) => near(n, 0, 2))) && ends.some((l) => l.some((n) => near(n, 2000, 2))));
    assert.ok(near(north(s.textAt), 720, 2) && near(north(s.alsoAt), 1280, 2), 'the letter on each arm, the middle left for the unit');
    assert.equal(taskSymbol('block', [A, B]).alsoAt, null);
    assert.deepEqual(taskSymbol('guard', [A, B]).lines, s.lines, 'guard and cover differ by the letter only');
  });

  it('a counterattack is a dashed hollow arrow along all its points', () => {
    const s = taskSymbol('counterattack', [A, B, destination(B, 90, 2000)]);
    assert.equal(s.dashed, true);
    assert.equal(s.hollow, true);
    assert.equal(s.lines.length, 1);
    assert.ok(s.lines[0].some((p) => east(p) > 1900), 'it follows the bend to the tip');
    assert.equal(taskSymbol('block', [A, B]).dashed, false);
  });

  it('a battle position is an oval between its flanks, its size marked on the front edge (D91)', () => {
    // Flanks west to east... first is the left flank: a defender facing south has his left to the east.
    const left = destination(A, 90, 1000); const right = destination(A, 270, 1000);
    const plain = taskSymbol('battlePosition', [left, right]);
    assert.equal(plain.lines.length, 1, 'no size typed: the oval alone');
    const oval = plain.lines[0];
    assert.ok(near(Math.max(...oval.map(east)), 1000, 3) && near(Math.min(...oval.map(east)), -1000, 3), 'flank to flank');
    assert.ok(near(Math.min(...oval.map(north)), -400, 3) && near(Math.max(...oval.map(north)), 400, 3), 'a fifth of its width deep each way');
    const coy = taskSymbol('battlePosition', [left, right], 'I');
    assert.equal(coy.lines.length, 2);
    assert.ok(coy.lines[1].every((p) => north(p) < -200 && Math.abs(east(p)) < 5), 'the stroke crosses the front edge: south, the way he faces');
    assert.equal(taskSymbol('battlePosition', [left, right], 'II').lines.length, 3);
    assert.equal(taskSymbol('battlePosition', [left, right], 'X').lines.length, 3);
    assert.equal(taskSymbol('battlePosition', [left, right], 'plt').dots.length, 3);
    assert.equal(taskSymbol('battlePosition', [left, right], 'On order').lines.length, 1, 'other text is not a size');
    assert.equal(taskText({ kind: 'battlePosition', label: 'BP 1/3-21' }), 'BP 1/3-21');
    assert.equal(taskText({ kind: 'battlePosition', label: '1/3-21' }), 'BP 1/3-21');
  });

  it('a disrupt has three arrows: the longest from one end of the bar, shorter from the middle, shortest from the other end', () => {
    const s = taskSymbol('disrupt', [A, B]);
    const tips = s.lines.filter((l) => l.length === 3).map((l) => north(l[1])).sort((a, b) => b - a);
    assert.ok(near(tips[0], 2000, 3) && near(tips[1], 2000 / 6 + (2000 * 5 / 6) * 0.8, 3) && near(tips[2], 2000 / 6 + (2000 * 5 / 6) * 0.6, 3), JSON.stringify(tips));
  });

  it('uses the first and last point of a longer line, and needs two different points', () => {
    assert.deepEqual(taskSymbol('fix', [A, destination(A, 90, 500), B]).lines, taskSymbol('fix', [A, B]).lines);
    assert.equal(taskSymbol('fix', [A]), null);
    assert.equal(taskSymbol('fix', [A, A]), null);
    assert.equal(taskSymbol('route', [A, B]), null);
  });

  it('draw turn and the other effects and tasks of D115', () => {
    const turn = taskSymbol('turn', [A, B]);
    assert.equal(turn.lines.length, 3, 'an arc, its arrowhead, a bar where the enemy comes in');
    assert.ok(Math.abs(north(turn.lines[0].at(-1)) - 2000) < 1 && Math.abs(east(turn.lines[0].at(-1))) < 1, 'the arc ends at the last point');
    assert.ok(Math.abs(north(turn.lines[0][0])) < 1, 'and starts at the first');
    const side = Math.sign(east(turn.textAt));
    assert.ok(side !== 0 && turn.lines[0].slice(1, -1).every((p) => Math.sign(east(p)) === side), 'bowing to one side');
    assert.equal(taskText({ kind: 'turn', label: '' }), 'T');
    assert.equal(taskText({ kind: 'turn', label: '1', noLetter: true }), '1');
    assert.equal(taskText({ kind: 'canalize', label: '1' }), 'C 1');
    assert.notDeepEqual(taskSymbol('breach', [A, B]).lines, taskSymbol('canalize', [A, B]).lines);
    assert.notDeepEqual(taskSymbol('secure', [A, B]).lines, taskSymbol('occupy', [A, B]).lines);
    assert.ok(taskSymbol('isolate', [A, B]).lines.length > taskSymbol('secure', [A, B]).lines.length, 'isolate has teeth');
    assert.equal(taskSymbol('clear', [A, B]).lines.length, 7, 'a bar and three arrows');
    const ring = taskSymbol('retain', [A, B]).lines[0];
    for (const p of ring) assert.ok(Math.abs(Math.hypot(north(p) - 1000, east(p)) - 1000) < 2, 'a ring whose opposite sides are the two points');
  });

  it('say whose letter can be turned off: every task but a battle position', () => {
    assert.equal(hasTaskLabel('block'), true);
    assert.equal(hasTaskLabel('turn'), true);
    assert.equal(hasTaskLabel('battlePosition'), false);
    assert.equal(hasTaskLabel('route'), false);
  });
});
