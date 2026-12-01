// Epic 8 (D52): orders of battle, units with no position, built once and placed on COAs.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';

const APC = '10061000001211020000';
const INF = '10031000001211000000';

describe('orders of battle', () => {
  it('created with units (ids given), listed, renamed, units replaced, deleted', async () => {
    const h = createHarness();
    const o = okValue(await h.dispatch('orbat.create', { name: '21 APC', units: [
      { sidc: APC, label: '1/21', modifiers: { higherFormation: '21 APC', quantity: '10' }, hvt: true },
      { sidc: APC, label: '2/21', template: 'BMP-2 Coy', weapons: [{ name: '30 mm', role: 'direct', maxRange: 2000 }] },
    ] }));
    assert.deepEqual(o.units.map((u) => [u.label, u.modifiers.higherFormation ?? '', Boolean(u.id), u.hvt ?? false, u.template ?? '']), [['1/21', '21 APC', true, true, ''], ['2/21', '', true, false, 'BMP-2 Coy']]);
    assert.equal(o.units[1].weapons[0].maxRange, 2000);
    assert.deepEqual(okValue(await h.query('orbat.list')).map((x) => x.name), ['21 APC']);
    const renamed = okValue(await h.dispatch('orbat.update', { orbatId: o.id, expectedRevision: 1, name: '21 Mech Bde', units: [...o.units, { sidc: INF, label: 'Recce' }] }));
    assert.deepEqual([renamed.name, renamed.units.length, renamed.units[0].id], ['21 Mech Bde', 3, o.units[0].id], 'ids kept');
    errorOf(await h.dispatch('orbat.update', { orbatId: o.id, expectedRevision: 1, name: 'x' }), 'CONFLICT');
    okValue(await h.dispatch('orbat.delete', { orbatId: o.id, expectedRevision: 2 }));
    assert.deepEqual(okValue(await h.query('orbat.list')), []);
  });

  it('names every problem: symbol, blank name, two units with the same name', async () => {
    const h = createHarness();
    const e = errorOf(await h.dispatch('orbat.create', { name: ' ', units: [{ sidc: 'nope', label: 'A' }, { sidc: APC, label: 'B' }, { sidc: APC, label: 'b' }, { label: 'C' }] }), 'VALIDATION_FAILED');
    assert.deepEqual(e.details.problems.map((p) => p.field), ['name', 'units[0].sidc', 'units[3].sidc', 'units[2].label']);
  });

  it('travels in the project file', async () => {
    const h = createHarness();
    const o = okValue(await h.dispatch('orbat.create', { name: '21 APC', units: [{ sidc: APC, label: '1/21' }] }));
    const file = okValue(await h.query('project.export'));
    assert.deepEqual(file.orbats.map((x) => [x.id, x.name, x.units.length]), [[o.id, '21 APC', 1]]);
    const other = createHarness();
    const p = okValue(await other.dispatch('project.import', { document: file }));
    const inP = createHarness({ documentRepository: other.ports.documentRepository, projectId: p.id });
    assert.deepEqual(okValue(await inP.query('orbat.get', { orbatId: o.id })).units[0].label, '1/21');
    errorOf(await other.dispatch('project.import', { document: { ...file, orbats: [{ id: 'x' }] } }), 'IMPORT_INVALID');
  });
});

describe('orbat.strength (D55)', () => {
  it('totals each placed unit with its units not on the COA', async () => {
    const h = createHarness();
    const IFV = (n) => ({ equipment: [{ name: 'ZBL-08 IFV', count: n }] });
    okValue(await h.dispatch('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '2-21', details: { equipment: [{ name: 'ZBL-08C ACV', count: 2 }] } },
      { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' }, details: IFV(14) },
      { sidc: APC, label: '2/2-21', modifiers: { higherFormation: '2-21' }, details: IFV(14) },
    ] }));
    const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    const bn = okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: APC, label: '2-21', position: { lat: 1, lng: 1 }, details: { equipment: [{ name: 'ZBL-08C ACV', count: 2 }] } })).symbol;
    let s = okValue(await h.query('orbat.strength', { coaId: coa.id }));
    assert.deepEqual(s.units[0].total, [{ name: 'ZBL-08C ACV', count: 2 }, { name: 'ZBL-08 IFV', count: 28 }]);
    okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 2, sidc: APC, label: '1/2-21', position: { lat: 1, lng: 2 }, details: IFV(14) }));
    s = okValue(await h.query('orbat.strength', { coaId: coa.id }));
    const byLabel = Object.fromEntries(s.units.map((u) => [u.label, u]));
    assert.deepEqual(byLabel['2-21'].total, [{ name: 'ZBL-08C ACV', count: 2 }, { name: 'ZBL-08 IFV', count: 14 }], 'the company on the map is taken off');
    assert.deepEqual(byLabel['2-21'].includes, ['2/2-21']);
    assert.equal(byLabel['2-21'].symbolId, bn.id);
    assert.equal(byLabel['1/2-21'].orbat, '21 BDE');
  });
});
