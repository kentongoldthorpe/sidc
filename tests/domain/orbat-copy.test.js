// D101: copying a unit, or a unit and everything under it, within an order of battle.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { copyOrbatUnits, unitWithSubordinates, copyFindGuess } from '../../src/domain/orbat-copy.js';

const S = '10061000001211000000';
const u = (id, label, higher, extra = {}) => ({ id, sidc: S, label, modifiers: higher ? { higherFormation: higher } : {}, ...extra });
const UNITS = [
  u('b', '21 BDE'),
  u('n', '2-21 CA BN', '21 BDE', { details: { equipment: [{ name: 'ACV', count: 2 }] } }),
  u('c1', '1/2-21', '2-21 CA BN'),
  u('p1', '1/1/2-21', '1/2-21', { hvt: true }),
  u('p2', '2/1/2-21', '1/2-21'),
  u('m', '3-21 CA BN', '21 BDE'),
  u('c2', '1/3-21', '3-21 CA BN'),
];
const labels = (list) => list.map((x) => x.label);

describe('copying units in an order of battle (D101)', () => {
  it('finds a unit and everything under it, whatever the order of the list', () => {
    assert.deepEqual(labels(unitWithSubordinates(UNITS, 'n')), ['2-21 CA BN', '1/2-21', '1/1/2-21', '2/1/2-21']);
    assert.deepEqual(labels(unitWithSubordinates([...UNITS].reverse(), 'n')).sort(), ['1/1/2-21', '1/2-21', '2-21 CA BN', '2/1/2-21']);
    assert.deepEqual(labels(unitWithSubordinates(UNITS, 'p1')), ['1/1/2-21']);
    assert.deepEqual(unitWithSubordinates(UNITS, 'nope'), []);
  });

  it('guesses the piece of the name to replace', () => {
    assert.equal(copyFindGuess('2-21 CA BN'), '2-21');
    assert.equal(copyFindGuess('1/2-21'), '1/2-21');
    assert.equal(copyFindGuess(''), '');
  });

  it('copies a battalion with its companies and platoons, renamed, after the last unit copied', () => {
    const r = copyOrbatUnits(UNITS, 'n', { find: '2-21', replace: '6-21' });
    assert.equal(r.ok, true);
    assert.deepEqual(labels(r.units), ['21 BDE', '2-21 CA BN', '1/2-21', '1/1/2-21', '2/1/2-21', '6-21 CA BN', '1/6-21', '1/1/6-21', '2/1/6-21', '3-21 CA BN', '1/3-21']);
    assert.deepEqual(r.copies.map((c) => c.modifiers.higherFormation), ['21 BDE', '6-21 CA BN', '1/6-21', '1/6-21']);
    assert.ok(r.copies.every((c) => !('id' in c)), 'a copy is a new unit');
    assert.deepEqual(r.copies[0].details, { equipment: [{ name: 'ACV', count: 2 }] });
    assert.equal(r.copies[2].hvt, true);
    assert.deepEqual(labels(UNITS).length, 7, 'the list given is not changed');
  });

  it('copies one unit alone when asked, under the same higher formation', () => {
    const r = copyOrbatUnits(UNITS, 'c1', { find: '1/2-21', replace: '4/2-21', withSubordinates: false });
    assert.deepEqual(labels(r.copies), ['4/2-21']);
    assert.equal(r.copies[0].modifiers.higherFormation, '2-21 CA BN');
    assert.deepEqual(labels(r.units).slice(2, 4), ['1/2-21', '4/2-21']);
  });

  it('refuses a copy that would share a name: nothing to replace, a name taken, or text missing', () => {
    assert.match(copyOrbatUnits(UNITS, 'n', { find: '2-21', replace: '3-21' }).problems.join(' '), /Already in the order of battle: 3-21 CA BN, 1\/3-21/);
    assert.match(copyOrbatUnits(UNITS, 'n', { find: '2-21 CA', replace: '6-21 CA' }).problems.join(' '), /not in the name of: 1\/2-21, 1\/1\/2-21, 2\/1\/2-21/);
    assert.match(copyOrbatUnits(UNITS, 'n', { find: '', replace: 'x' }).problems[0], /Say what to replace/);
    assert.match(copyOrbatUnits(UNITS, 'n', { find: '2-21', replace: ' ' }).problems[0], /Say what to replace/);
    assert.match(copyOrbatUnits(UNITS, 'gone', { find: 'a', replace: 'b' }).problems[0], /no longer/);
  });
});
