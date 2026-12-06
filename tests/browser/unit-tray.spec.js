// D106: Units to place. An order of battle's units listed beside the threat model canvas: click one,
// then click its spot; it goes into the cell clicked (or at the point, with no grid), and the next
// unit not yet placed is ready.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, texts, press } from './app-fixture.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createThreatModelStore } from '../../src/adapters/ui/threat-model-store.js';
import { mountTemplateCanvas } from '../../src/adapters/ui/views/template-canvas.js';
import { mountUnitTrayView } from '../../src/adapters/ui/views/unit-tray-view.js';
import { createGrid, cells, leafName } from '../../src/domain/zone-grid.js';

const L = window.L;
const APC = '10061000151211005851';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

async function setup({ grid = true } = {}) {
  const fixture = createTestApp();
  await fixture.client.send('orbat.create', { name: '21 BDE', units: [
    { sidc: APC, label: '2-21', details: { equipment: [{ name: 'ACV', count: 2 }] } },
    { sidc: APC, label: '1/2-21', hvt: true, modifiers: { higherFormation: '2-21' } },
    { sidc: APC, label: '2/2-21', modifiers: { higherFormation: '2-21' } },
    { sidc: APC, label: '3-21' },
  ] });
  let model = (await fixture.client.send('threat-model.create', { name: '21 BDE defense' })).value;
  let n = 0;
  const g = grid ? createGrid({ zones: ['Front', 'Rear'], lanes: 2, zoneSize: 2000, laneSize: 2000 }, (p) => `${p}${++n}`) : null;
  if (g) model = (await fixture.client.send('threat-model.set-template', { modelId: model.id, expectedRevision: model.revision, target: 'formation', template: { units: [], graphics: [], grid: g } })).value;
  const store = createThreatModelStore({ client: fixture.client, modelSelection: createSelection(model.id) });
  const host = sandbox();
  const panel = document.createElement('div');
  const canvasEl = document.createElement('div');
  canvasEl.style.cssText = 'width: 800px; height: 600px;';
  host.append(panel, canvasEl);
  const canvas = mountTemplateCanvas({ client: fixture.client, L, container: canvasEl, store, unitSelection: createSelection(), cellSelection: createSelection() });
  const view = mountUnitTrayView({ client: fixture.client, root: panel, store, canvas });
  cleanups.push(() => { view.destroy(); canvas.destroy(); store.destroy(); host.remove(); });
  await Promise.all([store.ready, canvas.ready, view.ready]);
  const formation = async () => (await fixture.client.ask('threat-model.get', { modelId: model.id })).value.formation;
  /** A click on the canvas at a point in template metres. */
  const clickAt = (p) => canvas.map.fire('click', { latlng: L.latLng(p.y, p.x), originalEvent: new MouseEvent('click') });
  const row = (label) => panel.querySelector(`[data-tray-unit="${label}"] button`);
  const status = () => panel.querySelector('[data-tray-status]').textContent;
  return { ...fixture, panel, canvas, formation, clickAt, row, status, grid: g };
}

describe('units to place', () => {
  it('lists the order of battle; click a unit, then a cell: it is placed there and the next is ready', async () => {
    const t = await setup();
    assert.deepEqual(texts(t.panel, '[data-tray-unit] .system-name'), ['2-21', '1/2-21', '2/2-21', '3-21']);
    const [front, , rearLeft] = cells(t.grid);
    t.row('2-21').click();
    assert.match(t.status(), /Click the spot for 2-21/);
    assert.equal(t.row('2-21').getAttribute('aria-pressed'), 'true');
    assert.ok(t.canvas.picker.isActive());
    t.clickAt(front.centre);
    await waitFor(async () => (await t.formation()).units.length === 1);
    let units = (await t.formation()).units;
    assert.deepEqual([units[0].label, units[0].cell.zone, units[0].cell.lane], ['2-21', front.zone.id, front.lane.id]);
    assert.deepEqual(units[0].details.equipment, [{ name: 'ACV', count: 2 }], 'its equipment comes with it');
    await waitFor(() => /Placed 2-21 in Front · .*Now click the spot for 1\/2-21/.test(t.status()));
    assert.equal(t.row('2-21').disabled, true);
    assert.equal(t.row('1/2-21').getAttribute('aria-pressed'), 'true', 'the next unit is ready');
    t.clickAt(rearLeft.centre);
    await waitFor(async () => (await t.formation()).units.length === 2);
    units = (await t.formation()).units;
    assert.deepEqual([units[1].label, units[1].hvt, units[1].cell.zone, units[1].modifiers.higherFormation], ['1/2-21', true, rearLeft.zone.id, '2-21']);
    assert.match(leafName(rearLeft.zone), /Rear/);
  });

  it('Escape stops; a unit and its units can be shown alone; all placed is said', async () => {
    const t = await setup();
    t.row('3-21').click();
    press(document, 'Escape');
    assert.equal(t.canvas.picker.isActive(), false);
    assert.match(t.status(), /Stopped/);
    const under = t.panel.querySelector('[name="tray-under"]');
    assert.deepEqual([...under.options].map((o) => o.textContent), ['All units', '2-21 and its units']);
    under.value = '2-21'; under.dispatchEvent(new Event('change', { bubbles: true }));
    assert.deepEqual(texts(t.panel, '[data-tray-unit] .system-name'), ['2-21', '1/2-21', '2/2-21']);
    const [front] = cells(t.grid);
    t.row('2-21').click();
    for (const n of [1, 2, 3]) { t.clickAt(front.centre); await waitFor(async () => (await t.formation()).units.length === n); await waitFor(() => new RegExp(n === 3 ? 'Every unit listed is placed' : 'Now click').test(t.status())); }
    assert.equal(t.canvas.picker.isActive(), false);
    assert.deepEqual((await t.formation()).units.map((u) => u.cell.slot).sort(), [0, 1, 2]);
  });

  it('with no zone grid, the unit goes at the point clicked', async () => {
    const t = await setup({ grid: false });
    t.row('3-21').click();
    t.clickAt({ x: 1500, y: -800 });
    await waitFor(async () => (await t.formation()).units.length === 1);
    const [u] = (await t.formation()).units;
    assert.deepEqual([u.label, u.x, u.y, u.cell], ['3-21', 1500, -800, undefined]);
  });
});
