// The Layers section: labels on or off for each layer and for the selected COA (D82).
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox } from './app-fixture.js';
import { mountMapView } from '../../src/adapters/ui/views/map-view.js';
import { mountGraphicsLayer } from '../../src/adapters/ui/views/graphics-layer.js';
import { mountLayersView, mountLayersOnMap } from '../../src/adapters/ui/views/layers-view.js';
import { createLayersStore } from '../../src/adapters/ui/layers-store.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createMemoryPrefs } from '../../src/adapters/ui/prefs.js';
import { createGrid, assign } from '../../src/domain/zone-grid.js';

const INFANTRY = '10031000001211000000';
let cleanups = [];
afterEach(() => { cleanups.reverse().forEach((f) => f()); cleanups = []; });
const line = (name) => ({ kind: 'phaseLine', label: name, points: [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }] });

async function setup(prefs = createMemoryPrefs()) {
  const { client } = createTestApp();
  const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
  const unit = (await client.send('symbol.add', { coaId: coa.id, sidc: INFANTRY, label: 'ALPHA-ONE', position: { lat: 0, lng: 0 } })).value.symbol;
  await client.send('graphic.add', { coaId: coa.id, ...line('PL COA') });
  const made = [];
  for (const name of ['EVENT TEMP', 'OBSTACLES']) {
    const l = (await client.send('coa.create', { name, layer: { slides: true } })).value;
    await client.send('graphic.add', { coaId: l.id, ...line(`PL ${name}`) });
    made.push(l);
  }
  const host = sandbox();
  const panel = document.createElement('div');
  const container = document.createElement('div');
  container.style.cssText = 'width: 800px; height: 600px;';
  host.append(panel, container);
  const map = window.L.map(container, { center: [0, 0], zoom: 6 });
  const selection = createSelection(coa.id);
  const activeCoa = createActiveCoa({ client, selection });
  const layers = createLayersStore({ client, prefs });
  const views = [
    mountLayersView({ client, root: panel, layers, selection, activeCoa }),
    mountLayersOnMap({ L: window.L, map, layers, selection }),
    mountMapView({ client, L: window.L, map, selection, activeCoa, layers }),
    mountGraphicsLayer({ client, L: window.L, map, selection, graphicSelection: createSelection(), activeCoa, layers }),
  ];
  cleanups.push(() => host.remove(), () => map.remove(), () => layers.destroy(), () => activeCoa.destroy(), () => views.forEach((v) => v.destroy()));
  await Promise.all([layers.ready, activeCoa.ready, ...views.map((v) => v.ready)]);
  const names = () => [...container.querySelectorAll('.graphic-label')].map((x) => x.textContent).sort();
  const unitText = () => container.querySelector(`[data-symbol-id="${unit.id}"] svg`)?.textContent ?? '';
  const box = (layerName, input) => [...panel.querySelectorAll('[data-layer-id]')].find((li) => li.querySelector('[data-layer-name]').textContent === layerName).querySelector(`[name="${input}"]`);
  const set = (input, on) => { input.checked = on; input.dispatchEvent(new Event('change', { bubbles: true })); };
  return { client, coa, made, panel, container, names, unitText, box, set, prefs, selection };
}

describe('labels by layer (D82)', () => {
  it('draws a layer\'s avenues of approach and mobility corridors as their symbols (D87)', async () => {
    const s = await setup();
    const layer = s.made[0];
    await s.client.send('graphic.add', { coaId: layer.id, kind: 'avenueOfApproach', label: 'AA 1', points: [{ lat: 0, lng: 0 }, { lat: 0.5, lng: 0.5 }] });
    await s.client.send('graphic.add', { coaId: layer.id, kind: 'mobilityCorridor', side: 'neutral', label: 'MC 1', points: [{ lat: 0.2, lng: 0 }, { lat: 0.2, lng: 0.0243 }] });
    await waitFor(() => s.container.querySelectorAll('path.layer-symbol.graphic-avenueOfApproach').length === 1);
    await waitFor(() => s.container.querySelectorAll('path.layer-symbol.graphic-mobilityCorridor').length === 6);
    await waitFor(() => s.names().includes('MC 1 · 2.70 km'));
  });

  it('turns a placed model\'s zone grid off and on: zones and lane lines, the units stay, nothing removed; remembered (D89)', async () => {
    const s = await setup();
    let n = 0;
    const model = (await s.client.send('threat-model.create', { name: 'Defense' })).value;
    let t = { units: [{ id: 'u1', sidc: INFANTRY, label: '1/2-21', x: 0, y: 0 }], graphics: [], grid: createGrid({ zoneSize: 2000, laneSize: 3000 }, (p) => `${p}${++n}`) };
    t = assign(t, ['u1'], { zone: t.grid.zones[2].id, lane: t.grid.lanes[1].id });
    await s.client.send('threat-model.set-template', { modelId: model.id, expectedRevision: 1, target: 'formation', template: t });
    const placed = (await s.client.send('threat-coa.place', { modelId: model.id, play: 'formation', anchor: { lat: 0.5, lng: 0.5 }, bearing: 0, positions: 'start' })).value;
    s.selection.set(placed.id);
    const grid = () => s.container.querySelectorAll('path.graphic-area, path.graphic-boundary').length;
    await waitFor(() => grid() === 7, { message: 'five zones and two lane lines' });
    const box = s.panel.querySelector('[name="coa-grid"]');
    assert.equal(box.checked, true);
    s.set(box, false);
    await waitFor(() => grid() === 0);
    assert.equal(s.container.querySelectorAll('.unit-marker svg').length, 1, 'the unit is still drawn');
    assert.equal((await s.client.ask('coa.get', { coaId: placed.id })).value.graphics.length, 7, 'nothing removed');
    assert.equal(s.prefs.get('zoneGrid', true), false);
    s.set(box, true);
    await waitFor(() => grid() === 7);
  });

  it('Symbol size makes the map\'s unit symbols larger or smaller, and is remembered (D107)', async () => {
    const prefs = createMemoryPrefs();
    const t = await setup(prefs);
    const width = () => Number(t.container.querySelector('.unit-marker svg').getAttribute('width'));
    await waitFor(() => t.container.querySelector('.unit-marker svg'));
    const pick = t.panel.querySelector('[name="symbol-scale"]');
    assert.equal(pick.value, '100');
    const usual = width();
    pick.value = '200'; pick.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => width() > usual * 1.8, { message: 'twice the size' });
    assert.ok(width() < usual * 2.2);
    assert.equal(prefs.get('symbolScale', 100), 200);
    pick.value = '75'; pick.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => width() < usual);
  });

  it('turns the names off for one layer and leaves the others, and the graphics stay', async () => {
    const s = await setup();
    await waitFor(() => s.names().length === 3);
    assert.deepEqual(s.names(), ['PL COA', 'PL EVENT TEMP', 'PL OBSTACLES']);
    const shapes = s.container.querySelectorAll('path').length;
    s.set(s.box('EVENT TEMP', 'layer-labels'), false);
    await waitFor(() => s.names().length === 2);
    assert.deepEqual(s.names(), ['PL COA', 'PL OBSTACLES']);
    assert.equal(s.container.querySelectorAll('path').length, shapes, 'the lines are still drawn');
    s.set(s.box('EVENT TEMP', 'layer-labels'), true);
    await waitFor(() => s.names().length === 3);
  });

  it('turns the names, the letters or both off on tactical tasks only, in the COA and in a layer; remembered (D115)', async () => {
    const s = await setup();
    const task = (kind, label) => ({ kind, side: 'hostile', label, points: [{ lat: 0.2, lng: 0.2 }, { lat: 0.6, lng: 0.2 }] });
    await s.client.send('graphic.add', { coaId: s.coa.id, ...task('turn', '1') });
    await s.client.send('graphic.add', { coaId: s.made[0].id, ...task('block', '2') });
    await waitFor(() => s.names().length === 5);
    assert.deepEqual(s.names(), ['B 2', 'PL COA', 'PL EVENT TEMP', 'PL OBSTACLES', 'T 1']);
    const symbols = s.container.querySelectorAll('path').length;
    const box = s.panel.querySelector('[name="task-letters"]');
    const names = s.panel.querySelector('[name="task-names"]');
    assert.ok(box.checked && names.checked);
    s.set(names, false);
    await waitFor(() => s.names().includes('T') && s.names().length === 5); // labels replaced fade out first
    assert.deepEqual(s.names(), ['B', 'PL COA', 'PL EVENT TEMP', 'PL OBSTACLES', 'T'], 'the letter is part of the symbol: it stays');
    s.set(names, true);
    s.set(box, false);
    await waitFor(() => s.names().includes('1') && s.names().length === 5);
    assert.deepEqual(s.names(), ['1', '2', 'PL COA', 'PL EVENT TEMP', 'PL OBSTACLES']);
    s.set(names, false);
    await waitFor(() => s.names().length === 3);
    assert.deepEqual(s.names(), ['PL COA', 'PL EVENT TEMP', 'PL OBSTACLES']);
    assert.equal(s.container.querySelectorAll('path').length, symbols, 'the symbols are still drawn');
    cleanups.reverse().forEach((f) => f()); cleanups = [];
    assert.equal(s.prefs.get('taskLetters', true), false);
    assert.equal(s.prefs.get('taskNames', true), false);
  });

  it('turns the names off for the selected COA: its units and its graphics, nothing removed; remembered', async () => {
    const s = await setup();
    await waitFor(() => /ALPHA-ONE/.test(s.unitText()) && s.names().length === 3);
    s.set(s.panel.querySelector('[name="coa-labels"]'), false);
    await waitFor(() => !/ALPHA-ONE/.test(s.unitText()) && s.names().length === 2);
    assert.equal(s.container.querySelectorAll('.unit-marker svg').length, 1, 'the symbol is still drawn');
    assert.deepEqual(s.names(), ['PL EVENT TEMP', 'PL OBSTACLES']);
    assert.equal((await s.client.ask('coa.get', { coaId: s.coa.id })).value.symbols[0].label, 'ALPHA-ONE');
    s.set(s.box('OBSTACLES', 'layer-labels'), false);
    cleanups.reverse().forEach((f) => f()); cleanups = [];
    const again = await setup(s.prefs);
    assert.equal(again.panel.querySelector('[name="coa-labels"]').checked, false);
    // The area of operations' label has its own checkbox here.
    const ao = again.panel.querySelector('[name="ao-label"]');
    assert.equal(ao.checked, true);
    again.set(ao, false);
    assert.equal(again.prefs.get('aoLabel', true), false);
  });

  it('switches range rings off by type of fires on the map, from the Layers section (D84)', async () => {
    const s = await setup();
    const got = (await s.client.ask('coa.get', { coaId: s.coa.id })).value;
    await s.client.send('symbol.add', { coaId: s.coa.id, expectedRevision: got.revision, sidc: INFANTRY, label: 'BTY', position: { lat: 0.5, lng: 0.5 },
      weapons: [{ name: 'SA-15', role: 'airDefence', maxRange: 12000 }, { name: 'D-30', role: 'indirect', maxRange: 15000 }] });
    const roles = () => [...s.container.querySelectorAll('path.unit-coverage')].map((x) => [...x.classList].find((c) => c.startsWith('role-'))).sort();
    await waitFor(() => roles().length === 2);
    assert.deepEqual([...s.container.querySelectorAll('.range-label')].map((x) => x.textContent).sort(), ['BTY · D-30 · 15 km', 'BTY · SA-15 · 12 km']);
    s.set(s.panel.querySelector('[name="range-indirect"]'), false);
    await waitFor(() => roles().length === 1);
    assert.deepEqual(roles(), ['role-airDefence']);
    assert.deepEqual(s.prefs.get('hiddenRanges', []), ['indirect']);
    assert.equal((await s.client.ask('coa.get', { coaId: s.coa.id })).value.symbols.find((u) => u.label === 'BTY').weapons.length, 2);
  });
});

describe('parts of a layer (D95)', () => {
  it('splits a layer by what is in it; a part unticked is hidden on the map, in a layer and in the selected COA; remembered', async () => {
    const prefs = createMemoryPrefs();
    const s = await setup(prefs);
    const layer = s.made[0]; // EVENT TEMP: one phase line so far
    const part = (docId, id) => s.panel.querySelector(`[data-parts="${docId}"] [data-part="${id}"]`);
    assert.equal(s.panel.querySelector(`[data-parts="${layer.id}"]`), null, 'one part: the layer\'s own Map box is enough');
    await s.client.send('graphic.add', { coaId: layer.id, kind: 'nai', label: 'NAI 1', points: [{ lat: 0.1, lng: 0.1 }, { lat: 0.1, lng: 0.3 }, { lat: 0.3, lng: 0.2 }] });
    await s.client.send('graphic.add', { coaId: layer.id, kind: 'nai', label: 'NAI 2', points: [{ lat: 0.4, lng: 0.1 }, { lat: 0.4, lng: 0.3 }, { lat: 0.6, lng: 0.2 }] });
    await waitFor(() => part(layer.id, 'kind:nai'), { message: 'the parts are listed' });
    assert.deepEqual([...s.panel.querySelectorAll(`[data-parts="${layer.id}"] label`)].map((l) => l.textContent), ['Phase line (1)', 'NAI (2)']);
    await waitFor(() => s.names().includes('NAI 1') && s.names().includes('NAI 2'));
    s.set(part(layer.id, 'kind:nai'), false);
    await waitFor(() => !s.names().includes('NAI 1') && !s.names().includes('NAI 2') && s.names().includes('PL EVENT TEMP'), { message: 'the NAIs are hidden, the phase line stays' });
    assert.deepEqual(prefs.get('hiddenParts', []), [`${layer.id}|kind:nai`]);
    [...s.panel.querySelectorAll(`[data-parts="${layer.id}"] button`)].find((b) => b.textContent === 'All').click();
    await waitFor(() => s.names().includes('NAI 1'));
    // The selected COA has the same, under its own name.
    assert.match(s.panel.querySelector('[data-coa-block] legend').textContent, /^Selected COA: COA 1$/);
    await s.client.send('graphic.add', { coaId: s.coa.id, kind: 'objective', label: 'OBJ IRON', points: [{ lat: -0.1, lng: 0.1 }, { lat: -0.1, lng: 0.3 }, { lat: -0.3, lng: 0.2 }] });
    await waitFor(() => part(s.coa.id, 'kind:objective') && s.names().includes('OBJ IRON'));
    assert.ok(s.unitText().includes('ALPHA-ONE'));
    s.set(s.panel.querySelector('[name="coa-units"]'), false);
    await waitFor(() => s.container.querySelectorAll('[data-symbol-id]').length === 0, { message: 'the units are hidden' });
    assert.ok(s.names().includes('PL COA'), 'its graphics stay');
    s.set(part(s.coa.id, 'kind:objective'), false);
    await waitFor(() => !s.names().includes('OBJ IRON') && s.names().includes('PL COA'));
  });
});
