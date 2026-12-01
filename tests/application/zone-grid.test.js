// The zone grid through the app (D59): set with the template, laid out, kept by export and import,
// and placed on the map as zone areas and lane boundaries around the units in their cells.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';
import { createGrid, assign, setFacing } from '../../src/domain/zone-grid.js';

const SIDC = '10061000151211005851';
let n = 0;
const newId = (p) => `${p}${++n}`;

async function withGrid() {
  const h = createHarness();
  let m = okValue(await h.dispatch('threat-model.create', { name: '21 BDE defense' }));
  let t = { units: [{ id: 'u1', sidc: SIDC, label: '1/2-21', x: 0, y: 0 }, { id: 'u2', sidc: SIDC, label: '2/2-21', x: 0, y: 0 }], graphics: [], grid: createGrid({ zoneSize: 2000, laneSize: 3000 }, newId) };
  t = assign(t, ['u1', 'u2'], { zone: t.grid.zones[2].id, lane: t.grid.lanes[1].id });
  m = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: t }));
  return { h, m, t };
}

describe('the zone grid in a threat model (D59)', () => {
  it('is kept with the formation; units in cells are where the grid puts them, whatever was sent', async () => {
    const { h, m, t } = await withGrid();
    assert.deepEqual(m.formation.grid, t.grid);
    assert.deepEqual(m.formation.units.map((u) => [u.x, u.y, u.cell.slot]), [[-750, 0, 0], [750, 0, 1]]);
    const moved = { ...m.formation, units: m.formation.units.map((u) => ({ ...u, x: 99999, y: 99999 })) };
    const again = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: m.revision, target: 'formation', template: moved }));
    assert.equal(again.revision, m.revision, 'nothing changed: the grid puts them back');
  });
  it('refuses a cell the grid does not have, naming it', async () => {
    const { h, m } = await withGrid();
    const bad = { ...m.formation, units: [{ ...m.formation.units[0], cell: { zone: 'nope', lane: m.formation.grid.lanes[0].id } }] };
    const e = errorOf(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: m.revision, target: 'formation', template: bad }), 'VALIDATION_FAILED');
    assert.deepEqual(e.details.problems.map((p) => p.field), ['template.units[0].cell.zone']);
  });
  it('travels in the threat model file', async () => {
    const { h, m } = await withGrid();
    const doc = okValue(await h.query('threat-model.export', { modelId: m.id }));
    const copy = okValue(await h.dispatch('threat-model.import', { document: doc }));
    assert.deepEqual(copy.formation, m.formation);
  });
  it('is placed with the units: its centre at the anchor, each zone an area and each lane line a boundary', async () => {
    const { h, m } = await withGrid();
    const turned = setFacing(m.formation, 90);
    const m2 = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: m.revision, target: 'formation', template: turned }));
    const coa = okValue(await h.dispatch('threat-coa.place', { modelId: m2.id, play: 'formation', anchor: { lat: 34, lng: -118 }, bearing: 0, positions: 'start' }));
    const zones = coa.graphics.filter((g) => g.kind === 'area');
    const lanes = coa.graphics.filter((g) => g.kind === 'boundary');
    assert.deepEqual(zones.map((g) => g.label), ['Deep area', 'Frontal blocking zone', 'Frontier defense zone', 'Depth defense zone', 'Rear defense zone']);
    assert.deepEqual(lanes.map((g) => g.label), ['Lane 1 | Lane 2', 'Lane 2 | Lane 3']);
    // Facing 90 at bearing 0: the front (the deep area) is east of the centre, the rear west.
    const midLng = (g) => g.points.reduce((s, p) => s + p.lng, 0) / g.points.length;
    assert.ok(midLng(zones[0]) > -118 && midLng(zones[4]) < -118);
    assert.ok(zones.every((g) => g.link.key.startsWith('grid:zone:')));
    assert.deepEqual(coa.symbols.map((s) => s.facing), [90, 90], 'units face the front');
  });
});
