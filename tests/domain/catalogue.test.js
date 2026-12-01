// The equipment catalogue (D63): units' weapons from their equipment, by the systems list.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { systemKey, matchSystem, weaponsFromEquipment, withEquipmentWeapons, readCatalogueRows } from '../../src/domain/catalogue.js';
import { coaAsShown, templateAsShown } from '../../src/domain/task-org.js';
import { readEquipmentText } from '../../src/domain/equipment.js';

const SYSTEMS = [
  { id: 'a', name: 'SHORAD, HQ-17A', role: 'airDefence', maxRange: 12000, arc: 360 },
  { id: 'b', name: 'AA, ZBL-08AA', role: 'airDefence', maxRange: 4000, arc: 360 },
  { id: 'c', name: 'SPG, PLL-09 (122mm)', role: 'indirect', maxRange: 18000, arc: 360 },
  { id: 'd', name: 'IFV, ZBL-08', role: 'direct', maxRange: 4000, arc: 360 },
];

describe('matching equipment to the catalogue', () => {
  it('ignores case, punctuation and calibres in brackets', () => {
    assert.equal(systemKey('AA, ZBL-08AA (35mm)'), 'aazbl08aa');
    assert.equal(matchSystem('AA, ZBL-08AA (35mm)', SYSTEMS).id, 'b');
    assert.equal(matchSystem('spg pll-09', SYSTEMS).id, 'c');
    assert.equal(matchSystem('HQ-17A', SYSTEMS).id, 'a', 'one name holding the other');
    assert.equal(matchSystem('T-72', SYSTEMS), null);
  });
  it('gives one weapon per system, not per item, and keeps the unit’s own weapons first', () => {
    const w = weaponsFromEquipment(readEquipmentText('SHORAD, HQ-17A x6; T-72 x3; SHORAD, HQ-17A x2'), SYSTEMS);
    assert.deepEqual(w, [{ name: 'SHORAD, HQ-17A', role: 'airDefence', maxRange: 12000, arc: 360 }]);
    const mine = [{ name: 'SHORAD, HQ-17A', role: 'airDefence', maxRange: 15000, arc: 360 }];
    assert.deepEqual(withEquipmentWeapons(mine, readEquipmentText('SHORAD, HQ-17A x6; IFV, ZBL-08 x2'), SYSTEMS).map((x) => [x.name, x.maxRange]),
      [['SHORAD, HQ-17A', 15000], ['IFV, ZBL-08', 4000]]);
  });
});

describe('rings on the COA and the template', () => {
  const ORBAT = { name: '21', units: [
    { label: 'AD BN', modifiers: {} },
    { label: '1/AD', modifiers: { higherFormation: 'AD BN' }, details: { equipment: readEquipmentText('AA, ZBL-08AA (35mm) x6') } },
    { label: '4/AD', modifiers: { higherFormation: 'AD BN' }, details: { equipment: readEquipmentText('SHORAD, HQ-17A x6') } },
  ] };
  it('a battalion standing for its batteries gets their systems’ rings; one placed on its own takes its own away', () => {
    const one = coaAsShown({ symbols: [{ id: 's1', label: 'AD BN', modifiers: {} }] }, [ORBAT], { systems: SYSTEMS });
    assert.deepEqual(one.symbols[0].weapons.map((w) => w.name), ['AA, ZBL-08AA', 'SHORAD, HQ-17A']);
    const two = coaAsShown({ symbols: [{ id: 's1', label: 'AD BN', modifiers: {} }, { id: 's2', label: '4/AD', modifiers: {}, details: { equipment: readEquipmentText('SHORAD, HQ-17A x6') } }] }, [ORBAT], { systems: SYSTEMS });
    assert.deepEqual(two.symbols.map((s) => s.weapons.map((w) => w.name)), [['AA, ZBL-08AA'], ['SHORAD, HQ-17A']]);
  });
  it('works for a threat template’s units', () => {
    const t = templateAsShown({ units: [{ id: 'a', label: '4/AD', x: 0, y: 0, weapons: [], details: { equipment: readEquipmentText('SHORAD, HQ-17A x6') } }], graphics: [] }, [ORBAT], { systems: SYSTEMS });
    assert.equal(t.units[0].weapons[0].maxRange, 12000);
  });
});

describe('a catalogue CSV', () => {
  it('reads metres or km, defaults an all-round arc, and names bad rows', () => {
    const rows = [{ line: 2, cells: { name: 'SPG', role: 'indirect', maxRange: '18 km' } }, { line: 3, cells: { name: 'X', role: 'direct', maxRange: 'far' } }, { line: 4, cells: { name: 'Gun', role: 'direct', maxRange: '2,000', arc: '60' } }];
    const r = readCatalogueRows(rows);
    assert.deepEqual(r.systems, [{ name: 'SPG', role: 'indirect', maxRange: 18000, arc: 360 }, { name: 'Gun', role: 'direct', maxRange: 2000, arc: 60 }]);
    assert.deepEqual(r.problems, [{ row: 3, column: 'maxRange', reason: '"far" is not a range (metres, or 18 km)' }]);
  });
});
