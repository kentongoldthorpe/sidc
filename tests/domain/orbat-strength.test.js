// D81: an order of battle at a strength: every unit's own equipment reduced, rounded, never below 1.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reducedCount, atStrength, strengthReached, coaStrength } from '../../src/domain/equipment.js';
import { createOrbat, updateOrbat, readOrbat } from '../../src/domain/orbat.js';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';

const SIDC = '10061000001211000000';
const unit = (label, equipment, higherFormation) => ({ sidc: SIDC, label, modifiers: higherFormation ? { higherFormation } : {}, details: { equipment } });
const UNITS = [unit('4 TANK BN', [{ name: 'MBT', count: 2 }]), unit('1 COY', [{ name: 'MBT', count: 14 }], '4 TANK BN'), unit('2 COY', [{ name: 'MBT', count: 14 }, { name: 'MANPAD', count: 3 }], '4 TANK BN')];

describe('strength of an order of battle', () => {
  it('rounds to the nearest whole number and never below 1', () => {
    assert.deepEqual([3, 14, 2, 1, 10, 0].map((n) => reducedCount(n, 45)), [1, 6, 1, 1, 5, 0]);
    assert.equal(reducedCount(3, 50), 2, 'a half rounds up');
    assert.equal(reducedCount(40, 1), 1);
  });
  it('reduces each unit\'s own equipment, line by line; full strength is the units as they are', () => {
    assert.equal(atStrength(UNITS, 100), UNITS);
    assert.equal(atStrength(UNITS, undefined), UNITS);
    assert.deepEqual(atStrength(UNITS, 45).map((u) => u.details.equipment.map((e) => e.count)), [[1], [6], [6, 1]]);
    assert.deepEqual(strengthReached(UNITS, 45), { full: 33, reduced: 14, percent: 42 });
  });
  it('is kept on the order of battle: 1–100, none or 100 for full', () => {
    const made = (strength) => createOrbat({ id: 'ob-1', name: '21', units: [], strength }, { now: 't', newId: () => 'x' });
    assert.equal(made(45).value.orbat.strength, 45);
    assert.equal('strength' in made(100).value.orbat, false);
    assert.equal(made(0).ok, false);
    assert.equal(made(45.5).ok, false);
    const o = made(45).value.orbat;
    const same = updateOrbat(o, { strength: 45 }, { now: 't2', newId: () => 'x' });
    assert.deepEqual(same.value.events, []);
    const fullAgain = updateOrbat(o, { strength: null }, { now: 't2', newId: () => 'x' }).value.orbat;
    assert.equal('strength' in fullAgain, false);
    assert.equal(fullAgain.revision, 2);
    assert.equal(updateOrbat(o, { name: 'renamed' }, { now: 't2', newId: () => 'x' }).value.orbat.strength, 45, 'other changes leave it');
    assert.equal(readOrbat({ ...o }).strength, 45);
    assert.equal('strength' in readOrbat({ ...o, strength: 'half' }), false);
  });
  it('a unit on a COA holds full numbers and is reduced with its order of battle', () => {
    const orbat = { id: 'ob-1', name: '21', strength: 45, units: atStrength(UNITS.map((u, i) => ({ ...u, id: `u${i}` })), 45) };
    const coa = { symbols: [{ id: 's1', label: '4 TANK BN', orbatRef: 'u0', details: { equipment: [{ name: 'MBT', count: 2 }] } }] };
    const s = coaStrength(coa, [orbat]).get('s1');
    assert.deepEqual(s.own, [{ name: 'MBT', count: 1 }]);
    assert.deepEqual(s.total, [{ name: 'MBT', count: 13 }, { name: 'MANPAD', count: 1 }]);
  });
});

describe('orbat messages carry the strength', () => {
  it('orbat.update sets it; the resolved list is the force as it stands, the plain list as kept', async () => {
    const h = createHarness();
    const o = okValue(await h.dispatch('orbat.create', { name: '21 MECH', units: UNITS }));
    const set = okValue(await h.dispatch('orbat.update', { orbatId: o.id, expectedRevision: o.revision, strength: 45 }));
    assert.equal(set.strength, 45);
    const kept = okValue(await h.query('orbat.list', {}))[0];
    assert.deepEqual(kept.units.map((u) => u.details.equipment[0].count), [2, 14, 14]);
    const shown = okValue(await h.query('orbat.list', { resolved: true }))[0];
    assert.equal(shown.strength, 45);
    assert.deepEqual(shown.units.map((u) => u.details.equipment[0].count), [1, 6, 6]);
    errorOf(await h.dispatch('orbat.update', { orbatId: o.id, expectedRevision: set.revision, strength: 140 }), 'VALIDATION_FAILED');
    const exported = okValue(await h.query('project.export', {}));
    assert.equal(exported.orbats[0].strength, 45);
  });
});
