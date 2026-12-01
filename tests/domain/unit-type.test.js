// Unit types (D66): an order-of-battle unit of a type has the type's equipment, looked up, not copied.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveUnit, withTypes, typeUse, typesByName } from '../../src/domain/unit-type.js';
import { coaStrength } from '../../src/domain/equipment.js';

const COY = { id: 't1', name: 'Mech company', sidc: '10061000151211005851', details: { equipment: [{ name: 'IFV, ZBL-08', count: 14 }], strength: '120 pers' }, weapons: [{ name: 'ZBL-08', role: 'direct', maxRange: 2000, arc: 360 }] };
const types = [COY];
const unit = (label, extra = {}) => ({ id: label, sidc: COY.sidc, label, modifiers: {}, ...extra });

describe('a unit of a type', () => {
  it('has the type’s equipment, details and weapons when it gives none itself', () => {
    const u = resolveUnit(unit('1/2-21', { template: 'mech COMPANY' }), typesByName(types));
    assert.deepEqual(u.details, COY.details);
    assert.deepEqual(u.weapons, COY.weapons);
  });
  it('keeps what it gives itself (an override), and takes the rest', () => {
    const own = [{ name: 'IFV, ZBL-08', count: 9 }];
    const u = resolveUnit(unit('2/2-21', { template: 'Mech company', details: { equipment: own } }), typesByName(types));
    assert.deepEqual(u.details, { equipment: own, strength: '120 pers' });
  });
  it('is left as it is with no type, or a type that is not there', () => {
    const a = unit('HQ'); const b = unit('X', { template: 'Gone' });
    assert.equal(resolveUnit(a, typesByName(types)), a);
    assert.equal(resolveUnit(b, typesByName(types)), b);
  });
});

describe('orders of battle with types', () => {
  const orbats = [{ id: 'o', name: '21', units: [
    unit('2-21'), unit('1/2-21', { template: 'Mech company', modifiers: { higherFormation: '2-21' } }),
    unit('2/2-21', { template: 'Mech company', modifiers: { higherFormation: '2-21' }, details: { equipment: [{ name: 'IFV, ZBL-08', count: 9 }] } }),
    unit('3/2-21', { template: 'Tank company', modifiers: { higherFormation: '2-21' } }),
  ] }];
  it('resolves every unit; changing the type changes them all', () => {
    assert.equal(withTypes(orbats, types)[0].units[1].details.equipment[0].count, 14);
    const changed = [{ ...COY, details: { equipment: [{ name: 'IFV, ZBL-08', count: 10 }] } }];
    assert.equal(withTypes(orbats, changed)[0].units[1].details.equipment[0].count, 10);
    assert.equal(withTypes(orbats, changed)[0].units[2].details.equipment[0].count, 9, 'the override stays');
    assert.equal(withTypes(orbats, [])[0], orbats[0]);
  });
  it('counts the units of each type, the overrides, and names types that are not there', () => {
    const { use, unknown } = typeUse(orbats, types);
    assert.deepEqual(use.get('mech company'), { units: 2, overrides: 1 });
    assert.deepEqual(unknown, ['Tank company']);
  });
  it('a unit placed on a COA with no equipment of its own counts its order-of-battle unit’s (from its type)', () => {
    const coa = { symbols: [{ id: 's1', label: '2-21', sidc: COY.sidc, orbatRef: '2-21' }, { id: 's2', label: '1/2-21', sidc: COY.sidc, orbatRef: '1/2-21' }] };
    const s = coaStrength(coa, withTypes(orbats, types));
    assert.equal(s.get('s2').own[0].count, 14);
    assert.equal(s.get('s1').total[0].count, 9, 'the battalion stands for the company not placed (2/2-21: 9)');
  });
});
