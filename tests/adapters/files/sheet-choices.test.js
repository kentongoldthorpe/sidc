import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { columnChoices } from '../../../src/adapters/files/sheet-choices.js';

const SHEETS = [
  { name: 'COAs', rows: [['name', 'sheet', 'type', 'slides', 'threat model']] },
  { name: 'Types', rows: [['name', 'sidc'], ['MECH PLT', 'x'], ['TANK PLT', 'y'], ['MECH PLT', 'x']] },
  { name: 'Threats', rows: [['name'], ['MIBN DEFENSE']] },
  { name: 'ORBAT_21_BDE', rows: [['label', 'sidc', 'higherFormation', 'hvt', 'type'], ['1 BN', 'x', '', '', ''], ['A/1', 'x', '1 BN', '', '']] },
  { name: 'COA_1_units', rows: [['label', 'sidc', 'higherFormation', 'hvt', 'type', 'mgrs'], ['RECON', 'x', '', '', '', '']] },
  { name: 'COA_1_line', rows: [['label', 'kind', 'side', 'points']] },
  { name: 'COA_1_polygon', rows: [['label', 'kind', 'side', 'points']] },
  { name: 'COA_1_ring', rows: [['label', 'kind', 'side']] },
  { name: 'Gaps', rows: [['gap', 'status']] },
  { name: 'Phases', rows: [['model', 'coa']] },
];
const of = (sheet, column) => columnChoices(sheet, column, SHEETS);

describe('what a sheet column takes (D118)', () => {
  it('offers unit types, the units a unit can be under, and order-of-battle names for a COA unit', () => {
    assert.deepEqual(of('COA_1_units', 'type'), ['MECH PLT', 'TANK PLT']);
    assert.deepEqual(of('COA_1_units', 'higherFormation'), ['RECON', '1 BN', 'A/1']);
    assert.deepEqual(of('COA_1_units', 'label'), ['1 BN', 'A/1']);
    assert.deepEqual(of('ORBAT_21_BDE', 'higherFormation'), ['1 BN', 'A/1']);
    assert.equal(of('ORBAT_21_BDE', 'label'), null);
    assert.deepEqual(of('COA_1_units', 'hvt'), ['X']);
    assert.equal(of('COA_1_units', 'mgrs'), null);
  });

  it('offers the kinds that belong on each shape sheet, by their codes, and the sides', () => {
    const line = of('COA_1_line', 'kind');
    assert.ok(line.includes('PL') && line.includes('BLK') && line.includes('TRN') && line.includes('WIRE'));
    assert.ok(!line.includes('OBJ') && !line.includes('RING'));
    assert.ok(of('COA_1_polygon', 'kind').includes('OBJ') && of('COA_1_polygon', 'kind').includes('MF'));
    assert.deepEqual(of('COA_1_ring', 'kind'), ['RING', 'SECT']);
    assert.deepEqual(of('coa_1_LINE', 'Side'), ['F', 'H', 'N', 'U']);
  });

  it('offers the index columns and model names; nothing where anything goes or nothing is there to offer', () => {
    assert.deepEqual(of('COAs', 'type'), ['COA', 'layer']);
    assert.deepEqual(of('COAs', 'slides'), ['yes', 'no']);
    assert.deepEqual(of('COAs', 'threat model'), ['MIBN DEFENSE']);
    assert.deepEqual(of('Phases', 'model'), ['MIBN DEFENSE']);
    assert.ok(of('Gaps', 'status').includes('open'));
    assert.deepEqual(columnChoices('Systems', 'role', [{ name: 'Systems', rows: [['name', 'role']] }]), ['direct', 'indirect', 'airDefence', 'sensor', 'other']);
    assert.equal(of('COAs', 'name'), null);
    assert.equal(columnChoices('COA_1_units', 'type', []), null);
  });

  it('offers symbols in words for a symbol column (D125)', () => {
    const list = columnChoices('Types', 'sidc', []);
    assert.ok(list.includes('hostile armor platoon') && list.includes('friendly mech infantry company'));
  });
});
