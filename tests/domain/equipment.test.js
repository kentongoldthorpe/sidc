// Equipment and the order-of-battle roll-up (D55).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { equipmentText, readEquipmentText, mergeEquipment, moveEquipment, orbatTree, rollUp, coaStrength } from '../../src/domain/equipment.js';

const eq = (text) => readEquipmentText(text);
const unit = (label, higher, text) => ({ label, modifiers: higher ? { higherFormation: higher } : {}, details: text ? { equipment: eq(text) } : {} });
// A battalion: its HQ holds 2 ACV; three rifle companies of 14 IFV; a recon platoon of 3 REC.
const BN = [
  unit('2-21', '21 BDE', 'ZBL-08C ACV x2'),
  unit('1/2-21', '2-21', 'ZBL-08 IFV x14'),
  unit('2/2-21', '2-21', 'ZBL-08 IFV x14'),
  unit('3/2-21', '2-21', 'ZBL-08 IFV x14; QW-18 x1'),
  unit('REC/2-21', '2-21', 'ZBL-08R REC x3'),
];
const BDE = [unit('21 BDE', '', ''), ...BN];

describe('equipment text', () => {
  it('a comma after a count separates items too; a comma inside a name does not', () => {
    assert.deepEqual(eq('ZSL-08 x6, QW-18 x6, QLZ-04 x6, PF-98 x6'), [{ name: 'ZSL-08', count: 6 }, { name: 'QW-18', count: 6 }, { name: 'QLZ-04', count: 6 }, { name: 'PF-98', count: 6 }]);
    assert.deepEqual(eq('MTR, PLL-05 (120mm) x3; APC, ZSL-08 x2'), [{ name: 'MTR, PLL-05 (120mm)', count: 3 }, { name: 'APC, ZSL-08', count: 2 }]);
    assert.deepEqual(eq('MTR, PLL-05 x3, APC, ZSL-08'), [{ name: 'MTR, PLL-05', count: 3 }, { name: 'APC, ZSL-08', count: 1 }]);
  });
  it('reads and writes "NAME xN; …"', () => {
    assert.deepEqual(eq('ZBL-08 IFV x14; QW-18 ×6;  Hunter SHH100 ;'), [{ name: 'ZBL-08 IFV', count: 14 }, { name: 'QW-18', count: 6 }, { name: 'Hunter SHH100', count: 1 }]);
    assert.equal(equipmentText(eq('ZBL-08 IFV x14; QW-18 x6')), 'ZBL-08 IFV x14; QW-18 x6');
    assert.deepEqual(eq(''), []);
  });
  it('adds lists item by item, names without case', () => {
    assert.deepEqual(mergeEquipment(eq('ZBL-08 IFV x14; QW-18 x1'), eq('zbl-08 ifv x14'), []), [{ name: 'ZBL-08 IFV', count: 28 }, { name: 'QW-18', count: 1 }]);
  });
});

describe('the roll-up', () => {
  it('finds parents by higherFormation (names without case)', () => {
    const t = orbatTree(BDE);
    assert.equal(t.parent.get('1/2-21'), '2-21');
    assert.equal(t.parent.get('2-21'), '21 bde');
    assert.deepEqual(t.children.get('2-21').map((u) => u.label), ['1/2-21', '2/2-21', '3/2-21', 'REC/2-21']);
  });
  it('a battalion alone counts every unit under it', () => {
    const t = rollUp(BN).get('2-21');
    assert.deepEqual(t.equipment, eq('ZBL-08C ACV x2; ZBL-08 IFV x42; QW-18 x1; ZBL-08R REC x3'));
    assert.deepEqual(t.includes, ['1/2-21', '2/2-21', '3/2-21', 'REC/2-21']);
  });
  it('a company placed on its own is taken off its battalion, and off the brigade', () => {
    const totals = rollUp(BDE, { placed: new Set(['2-21', '3/2-21']) });
    assert.deepEqual(totals.get('2-21').equipment, eq('ZBL-08C ACV x2; ZBL-08 IFV x28; ZBL-08R REC x3'));
    assert.deepEqual(totals.get('3/2-21').equipment, eq('ZBL-08 IFV x14; QW-18 x1'));
    assert.deepEqual(totals.get('21 bde').equipment, [], 'the brigade does not count a battalion placed on its own');
  });
  it('a loop in higherFormation does not hang', () => {
    const t = rollUp([unit('A', 'B', 'X x1'), unit('B', 'A', 'Y x1')]);
    assert.ok(t.get('a').equipment.length >= 1);
  });
});

describe('a COA’s strength', () => {
  const orbat = { name: '21 BDE', units: BDE };
  const sym = (id, label, text) => ({ id, label, details: text ? { equipment: eq(text) } : {} });
  it('each placed unit totals itself and its units not on the COA; its own as the COA has it', () => {
    const coa = { symbols: [sym('s1', '2-21', 'ZBL-08C ACV x1'), sym('s2', '1/2-21', 'ZBL-08 IFV x10'), sym('s3', 'OTHER', 'T-72 x3')] };
    const s = coaStrength(coa, [orbat]);
    assert.deepEqual(s.get('s1').total, eq('ZBL-08C ACV x1; ZBL-08 IFV x28; QW-18 x1; ZBL-08R REC x3'));
    assert.deepEqual(s.get('s1').includes, ['2/2-21', '3/2-21', 'REC/2-21']);
    assert.deepEqual(s.get('s2').total, eq('ZBL-08 IFV x10'), 'a company counts as the COA has it (10 left of 14)');
    assert.deepEqual(s.get('s3'), { own: eq('T-72 x3'), total: eq('T-72 x3'), includes: [], orbat: null });
  });
});

describe('a COA for other systems', async () => {
  const { coaWithTotals } = await import('../../src/domain/equipment.js');
  it('gives each unit its total, leaving units with nothing under them as they are', () => {
    const coa = { symbols: [{ id: 's1', label: '2-21', details: { strength: 'x', equipment: eq('ZBL-08C ACV x2') } }, { id: 's2', label: 'OTHER' }] };
    const out = coaWithTotals(coa, [{ name: '21 BDE', units: BDE }]);
    assert.deepEqual(out.symbols[0].details, { strength: 'x', equipment: eq('ZBL-08C ACV x2; ZBL-08 IFV x42; QW-18 x1; ZBL-08R REC x3') });
    assert.equal(out.symbols[1], coa.symbols[1]);
    assert.deepEqual(coa.symbols[0].details.equipment, eq('ZBL-08C ACV x2'), 'the COA itself is not changed');
  });
});

describe('matching COA units to their order of battle (D62)', async () => {
  const { matchOrbatUnits, coaStrength } = await import('../../src/domain/equipment.js');
  const orbat = { name: '21 BDE', units: BDE.map((x, i) => ({ ...x, id: `ob${i}` })) };
  it('by orbatRef, so a renamed unit is still that unit, and its totals follow', () => {
    const coa = { symbols: [{ id: 's1', label: 'Task Force Iron', orbatRef: 'ob1', details: { equipment: eq('ZBL-08C ACV x2') } }] };
    const m = matchOrbatUnits(coa.symbols, [orbat]);
    assert.equal(m.matched.get('s1').unit.label, '2-21');
    assert.equal(m.units[0].label, '2-21');
    assert.equal(coaStrength(coa, [orbat]).get('s1').includes.length, 4, 'still counts its four units');
  });
  it('by label without one; a label in two orders of battle is ambiguous (the first is used)', () => {
    const other = { name: '22 BDE', units: [{ id: 'x1', label: '2-21', modifiers: {} }] };
    const m = matchOrbatUnits([{ id: 's1', label: '2-21' }, { id: 's2', label: 'nobody' }], [orbat, other]);
    assert.deepEqual(m.ambiguous, ['2-21']);
    assert.equal(m.matched.get('s1').orbat.name, '21 BDE');
    assert.equal(m.matched.has('s2'), false);
    assert.equal(matchOrbatUnits([{ id: 's1', label: '2-21', orbatRef: 'x1' }], [orbat, other]).ambiguous.length, 0, 'a ref settles it');
  });
});

describe('attaching equipment to another unit (D105)', () => {
  const units = [
    { id: 'a', label: '5/3 WPN', details: { equipment: [{ name: 'ZSL-08', count: 6 }, { name: 'QW-18', count: 6 }], note: 'kept' } },
    { id: 'b', label: '1', details: { equipment: [{ name: 'qw-18', count: 2 }] } },
    { id: 'c', label: '2' },
  ];
  it('moves some of an item: the count leaves one unit and joins the other (added to what it has)', () => {
    const r = moveEquipment(units, 'a', 'b', 'QW-18', 2);
    assert.equal(r.ok, true);
    assert.deepEqual(r.moved, { name: 'QW-18', count: 2 });
    assert.deepEqual(r.units[0].details.equipment, [{ name: 'ZSL-08', count: 6 }, { name: 'QW-18', count: 4 }]);
    assert.deepEqual(r.units[1].details.equipment, [{ name: 'qw-18', count: 4 }]);
    assert.equal(r.units[2], units[2]);
    assert.deepEqual(units[0].details.equipment[1], { name: 'QW-18', count: 6 }, 'the units given are not changed');
  });
  it('moves all of it: the item is gone from the first unit; a unit with none gets its first', () => {
    const r = moveEquipment(units, 'a', 'c', 'qw-18', 6);
    assert.deepEqual(r.units[0].details, { note: 'kept', equipment: [{ name: 'ZSL-08', count: 6 }] });
    assert.deepEqual(r.units[2].details, { equipment: [{ name: 'QW-18', count: 6 }] });
    const all = moveEquipment(units, 'b', 'c', 'QW-18', 2);
    assert.equal('details' in all.units[1], false, 'nothing left: no empty list');
  });
  it('refuses what cannot be done, saying why', () => {
    assert.match(moveEquipment(units, 'a', 'a', 'QW-18', 1).reason, /another unit/);
    assert.match(moveEquipment(units, 'a', 'b', 'PF-98', 1).reason, /has no PF-98/);
    assert.match(moveEquipment(units, 'a', 'b', 'QW-18', 7).reason, /from 1 to 6/);
    assert.match(moveEquipment(units, 'a', 'b', 'QW-18', 0).reason, /from 1 to 6/);
    assert.match(moveEquipment(units, 'a', 'x', 'QW-18', 1).reason, /no longer there/);
  });
});
