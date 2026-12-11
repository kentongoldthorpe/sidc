// D130: the tutorial as data: read, checked, and each step known to be done from the sheets.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readTutorial, stepDone, placeIn, stepAfter, stepBefore, stepCount } from '../../../src/adapters/files/tutorial.js';

const good = () => ({ format: 'coa-builder/tutorial', title: 'Practice', order: 'practice-order.html', lessons: [
  { title: 'The screen', minutes: 2, steps: [{ say: 'Look at the four panes.' }, { say: 'Go to Systems.', type: 'go systems', done: { shown: 'Systems' } }] },
  { title: 'Systems', steps: [{ say: 'Add the tank gun.', type: 'add name=Tank gun role=direct maxRange=2.5 km', done: { sheet: 'Systems', row: { name: 'Tank gun' } } }] },
] });

describe('the tutorial file', () => {
  it('is read into lessons and steps', () => {
    const r = readTutorial(good());
    assert.equal(r.ok, true);
    assert.equal(r.tutorial.title, 'Practice');
    assert.equal(r.tutorial.order, 'practice-order.html');
    assert.deepEqual(r.tutorial.lessons.map((l) => [l.title, l.minutes, l.steps.length]), [['The screen', 2, 2], ['Systems', null, 1]]);
    assert.deepEqual(r.tutorial.lessons[0].steps[0], { say: 'Look at the four panes.', type: null, done: null });
  });

  it('says where a file is wrong, in words for the person who wrote it', () => {
    const bad = (change) => { const d = good(); change(d); return readTutorial(d).reason; };
    assert.match(readTutorial(null).reason, /holds no tutorial/);
    assert.match(bad((d) => { d.format = 'x'; }), /format is not "coa-builder\/tutorial"/);
    assert.match(bad((d) => { d.lessons = []; }), /no lessons/);
    assert.match(bad((d) => { d.lessons[1].steps = []; }), /lesson 2 \(Systems\) has no steps/);
    assert.match(bad((d) => { delete d.lessons[0].steps[1].say; }), /lesson 1, step 2 does not say what to do/);
    assert.match(bad((d) => { d.lessons[0].steps[1].done = { showing: 'Systems' }; }), /lesson 1, step 2: done has "showing"/);
    assert.match(bad((d) => { d.lessons[1].steps[0].done = { row: { name: 'x' } }; }), /names a sheet/);
    assert.match(bad((d) => { d.lessons[1].steps[0].done = { sheet: 'Systems', rows: 0 }; }), /whole number of rows/);
    assert.match(bad((d) => { d.lessons[1].steps[0].done = { all: [] }; }), /done.all is a list/);
  });
});

describe('whether a step has been done', () => {
  const systems = (rows) => ({ name: 'Systems', rows: [['name', 'role', 'maxRange'], ...rows] });
  const state = { shown: 'Systems', ran: ['go Systems', 'help'], sheets: [systems([['Tank gun', 'direct', '2.5 km'], ['', '', '']])], applied: [systems([])] };

  it('by the sheet shown, a command run, a row, a count of rows, a sheet being there', () => {
    assert.equal(stepDone(null, state), false, 'a step to read is never done by itself');
    assert.equal(stepDone({ shown: 'systems' }, state), true);
    assert.equal(stepDone({ shown: 'Types' }, state), false);
    assert.equal(stepDone({ ran: 'help' }, state), true);
    assert.equal(stepDone({ ran: 'vim on' }, state), false);
    assert.equal(stepDone({ sheet: 'Systems', row: { name: 'tank gun', role: 'direct' } }, state), true);
    assert.equal(stepDone({ sheet: 'Systems', row: { name: 'Tank gun', role: 'indirect' } }, state), false);
    assert.equal(stepDone({ sheet: 'Systems', row: { calibre: '125' } }, state), false, 'a column that is not there');
    assert.equal(stepDone({ sheet: 'Systems', rows: 1 }, state), true);
    assert.equal(stepDone({ sheet: 'Systems', rows: 2 }, state), false, 'an empty row is not counted');
    assert.equal(stepDone({ sheet: 'COA_1_units' }, state), false);
    assert.equal(stepDone({ sheet: 'coa 1 units' }, { ...state, sheets: [{ name: 'COA_1_units', rows: [['label']] }] }), true);
  });

  it('applied: in the workbook itself, not only as an edit; all: every one', () => {
    assert.equal(stepDone({ sheet: 'Systems', rows: 1, applied: true }, state), false);
    assert.equal(stepDone({ sheet: 'Systems', rows: 1, applied: true }, { ...state, applied: state.sheets }), true);
    assert.equal(stepDone({ all: [{ shown: 'Systems' }, { ran: 'help' }] }, state), true);
    assert.equal(stepDone({ all: [{ shown: 'Systems' }, { ran: 'apply' }] }, state), false);
  });
});

describe('going through the steps', () => {
  const t = readTutorial(good()).tutorial;
  it('goes on to the next lesson, stops at the ends, and keeps a place that is no longer there inside', () => {
    assert.deepEqual(stepAfter(t, { lesson: 0, step: 0 }), { lesson: 0, step: 1 });
    assert.deepEqual(stepAfter(t, { lesson: 0, step: 1 }), { lesson: 1, step: 0 });
    assert.equal(stepAfter(t, { lesson: 1, step: 0 }), null);
    assert.deepEqual(stepBefore(t, { lesson: 1, step: 0 }), { lesson: 0, step: 1 });
    assert.equal(stepBefore(t, { lesson: 0, step: 0 }), null);
    assert.deepEqual(placeIn(t, { lesson: 9, step: 9 }), { lesson: 1, step: 0 });
    assert.deepEqual(placeIn(t, null), { lesson: 0, step: 0 });
    assert.deepEqual(stepCount(t, { lesson: 1, step: 0 }), { lesson: 2, lessons: 2, step: 1, steps: 1, done: 2, total: 3 });
  });
});
