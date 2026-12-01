// The zone grid (D59): made from the panel, its zones and lanes renamed, resized, split and turned;
// units added to a cell from an order of battle (with the units under them) and arranged; the
// canvas outlines the cells, names zones and lanes, and a click on a cell selects it.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createThreatModelStore } from '../../src/adapters/ui/threat-model-store.js';
import { mountTemplateCanvas } from '../../src/adapters/ui/views/template-canvas.js';
import { mountZoneGridView } from '../../src/adapters/ui/views/zone-grid-view.js';

const L = window.L;
const APC = '10061000151211005851';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

async function setup() {
  const fixture = createTestApp();
  await fixture.client.send('orbat.create', { name: '21 BDE', units: [
    { sidc: APC, label: '2-21', details: { equipment: [{ name: 'ACV', count: 2 }] } },
    { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' } },
    { sidc: APC, label: '2/2-21', modifiers: { higherFormation: '2-21' } },
  ] });
  const model = (await fixture.client.send('threat-model.create', { name: '21 BDE defense' })).value;
  const modelSelection = createSelection(model.id);
  const cellSelection = createSelection();
  const store = createThreatModelStore({ client: fixture.client, modelSelection });
  const host = sandbox();
  const panel = document.createElement('div');
  const canvasEl = document.createElement('div');
  canvasEl.style.cssText = 'width: 800px; height: 600px;';
  host.append(panel, canvasEl);
  const canvas = mountTemplateCanvas({ client: fixture.client, L, container: canvasEl, store, unitSelection: createSelection(), cellSelection });
  const view = mountZoneGridView({ client: fixture.client, root: panel, store, cellSelection });
  cleanups.push(() => { view.destroy(); canvas.destroy(); store.destroy(); host.remove(); });
  await Promise.all([store.ready, canvas.ready, view.ready]);
  const formation = async () => (await fixture.client.ask('threat-model.get', { modelId: model.id })).value.formation;
  return { ...fixture, panel, canvasEl, cellSelection, formation };
}
const field = (root, name) => root.querySelector(`[name="${name}"]`);
const button = (root, label) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
const setValue = (input, value) => { input.value = value; input.dispatchEvent(new Event('change', { bubbles: true })); };

describe('zone grid', () => {
  it('makes ATP 7-100.3’s five zones by three lanes, outlined and named on the canvas', async () => {
    const { panel, canvasEl, formation } = await setup();
    panel.querySelector('[data-make-grid]').click();
    await waitFor(() => panel.querySelector('[data-grid-axis="zones"]'));
    const t = await formation();
    assert.deepEqual(t.grid.zones.map((z) => z.name), ['Deep area', 'Frontal blocking zone', 'Frontier defense zone', 'Depth defense zone', 'Rear defense zone']);
    await waitFor(() => canvasEl.querySelectorAll('.zone-cell').length === 15);
    const labels = [...canvasEl.querySelectorAll('.zone-label')].map((x) => x.textContent);
    assert.ok(labels.includes('Deep area') && labels.includes('Lane 2') && labels.includes('▲ FRONT'), labels.join());
    assert.match(panel.querySelector('[data-grid-size]').textContent, /9 km wide × 15 km deep · 15 cells/);
  });

  it('renames, resizes, splits and turns; units added from an order of battle are laid out in the cell', async () => {
    const { panel, canvasEl, cellSelection, formation } = await setup();
    panel.querySelector('[data-make-grid]').click();
    await waitFor(() => panel.querySelector('[data-grid-axis="lanes"]'), { message: 'step 1' });
    let t = await formation();
    const lane1 = t.grid.lanes[0];
    setValue(panel.querySelector(`[data-band="${lane1.id}"]`), 'North');
    await waitFor(async () => (await formation()).grid.lanes[0].name === 'North', { message: 'step 2' });
    setValue(panel.querySelector(`[data-band-row="${lane1.id}"] [name="lanes-size"]`), '2000');
    await waitFor(async () => (await formation()).grid.lanes[0].size === 2000, { message: 'step 3' });
    const frontier = t.grid.zones[2];
    choose(panel.querySelector(`[data-band-actions="${frontier.id}"]`), 'split');
    await waitFor(async () => (await formation()).grid.zones[2].parts?.length === 2, { message: 'step 4' });
    await waitFor(() => canvasEl.querySelectorAll('.zone-cell').length === 18, { message: 'step 5' });

    // Pick a cell by clicking it on the canvas: the frontier zone's first part, middle lane.
    t = await formation();
    const key = `${t.grid.zones[2].parts[0].id}|${t.grid.lanes[1].id}`;
    canvasEl.querySelector(`.zone-cell[data-cell="${key}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitFor(() => cellSelection.get() === key && panel.querySelector(`[data-grid-cell="${key}"]`), { message: 'step 6' });
    choose(field(panel, 'grid-orbat-unit'), '0'); // 2-21, with its two companies
    button(panel, 'Add with its units').click();
    await waitFor(() => panel.querySelectorAll('[data-cell-unit]').length === 3, { message: 'step 7' });
    t = await formation();
    assert.deepEqual(t.units.map((u) => [u.label, u.cell.slot, u.details?.equipment?.[0]?.count ?? 0]), [['2-21', 0, 2], ['1/2-21', 1, 0], ['2/2-21', 2, 0]]);
    // Rows × columns: one row of three across the lane.
    const auto = field(panel, 'grid-auto');
    auto.checked = false; auto.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(async () => (await formation()).grid.cells?.[key], { message: 'step 8' });
    const before = field(panel, 'grid-cols');
    setValue(field(panel, 'grid-rows'), '1');
    await waitFor(async () => (await formation()).grid.cells?.[key]?.rows === 1, { message: 'rows set' });
    await waitFor(() => field(panel, 'grid-cols') !== before, { message: 'the panel redrawn' });
    assert.match(panel.querySelector('[data-cell-shape]').textContent, /laid out 2 × 2 \(more rows to fit them all\)/);
    setValue(field(panel, 'grid-cols'), '3');
    await waitFor(async () => { const c = (await formation()).grid.cells?.[key]; return c?.rows === 1 && c?.cols === 3; }, { message: 'one row of three' });
    t = await formation();
    assert.equal(new Set(t.units.map((u) => u.y)).size, 1, 'one row');
    // Turn: the front faces right; units follow and face it.
    choose(field(panel, 'grid-facing'), '90');
    await waitFor(async () => (await formation()).grid.facing === 90, { message: 'step 9' });
    t = await formation();
    assert.equal(new Set(t.units.map((u) => u.x)).size, 1, 'the row now runs up and down');
    assert.ok(t.units.every((u) => u.facing === 90));
    button(panel, 'Reverse front and rear').click();
    await waitFor(async () => (await formation()).grid.facing === 270, { message: 'step 10' });
    // Order in the cell, and taking a unit out.
    button(panel.querySelector('[data-cell-unit]'), '↓').click();
    await waitFor(async () => (await formation()).units.find((u) => u.label === '2-21').cell.slot === 1, { message: 'step 11' });
    choose([...panel.querySelectorAll('[data-cell-unit]')].find((li) => li.textContent.startsWith('2/2-21')).querySelector('[data-unit-actions]'), 'out');
    await waitFor(async () => !(await formation()).units.find((u) => u.label === '2/2-21').cell, { message: 'step 12' });
  });
});

describe('zone grid coverage (D65)', () => {
  it('names units outside air defence, and places air defence where it covers them', async () => {
    const { panel, client, cellSelection, formation } = await setup();
    await client.send('system.create', { name: 'SAM', role: 'airDefence', maxRange: 4000, arc: 360 });
    const ad = (await client.send('orbat.create', { name: 'AD', units: [
      { sidc: '10061000151301020000', label: 'SHORAD', details: { equipment: [{ name: 'SAM', count: 4 }] } },
      { sidc: APC, label: 'FWD 1' }, { sidc: APC, label: 'FWD 2' },
    ] })).value;
    panel.querySelector('[data-make-grid]').click();
    await waitFor(() => panel.querySelector('[data-grid-axis="zones"]'));
    const t = await formation();
    const put = async (index, zone, n) => {
      cellSelection.set(`${t.grid.zones[zone].id}|${t.grid.lanes[1].id}`);
      await waitFor(() => panel.querySelector(`[data-grid-cell="${t.grid.zones[zone].id}|${t.grid.lanes[1].id}"]`));
      choose(field(panel, 'grid-orbat'), ad.id);
      choose(field(panel, 'grid-orbat-unit'), String(index));
      button(panel, 'Add to cell').click();
      await waitFor(async () => (await formation()).units.length === n);
    };
    await put(1, 1, 1); await put(2, 1, 2); await put(0, 4, 3); // the forward units in front, the SAM at the rear
    await waitFor(() => /Outside air defence: FWD 1, FWD 2/.test(panel.querySelector('[data-coverage-ad]')?.textContent ?? ''), { message: 'the gap named' });
    assert.ok(panel.querySelector('[data-coverage-move]'), 'a better cell offered');
    panel.querySelector('[data-place-for-coverage]').click();
    await waitFor(() => /Every unit is under air defence/.test(panel.querySelector('[data-coverage-ad]')?.textContent ?? ''), { message: 'the gap closed' });
    assert.match(panel.querySelector('[data-grid-status]').textContent, /Moved SHORAD to/);
  });
});

describe('zone grid task and purpose (D67)', () => {
  it('a unit in a cell gets its task and purpose typed beside it', async () => {
    const { panel, formation } = await setup();
    panel.querySelector('[data-make-grid]').click();
    await waitFor(() => panel.querySelector('[data-add-to-cell]'));
    panel.querySelector('[data-add-to-cell]').click();
    await waitFor(() => panel.querySelector('[name="cell-unit-task"]'));
    setValue(panel.querySelector('[name="cell-unit-task"]'), 'Block');
    await waitFor(async () => (await formation()).units[0].task === 'Block');
    setValue(panel.querySelector('[name="cell-unit-purpose"]'), 'Deny the northern approach');
    await waitFor(async () => (await formation()).units[0].purpose === 'Deny the northern approach');
    assert.equal(panel.querySelector('[name="cell-unit-task"]').value, 'Block');
  });
});
