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
    mountLayersView({ client, root: panel, layers, selection }),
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
  return { client, coa, made, panel, container, names, unitText, box, set, prefs };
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
