// E6-6: setting the area of operations, its outline, and the flags on items outside it.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { createLayersStore } from '../../src/adapters/ui/layers-store.js';
import { mountAoView } from '../../src/adapters/ui/views/ao-view.js';
import { mountSymbolEditorView } from '../../src/adapters/ui/views/symbol-editor-view.js';
import { mountCoaVersionView } from '../../src/adapters/ui/views/coa-version-view.js';
import { createAoStore } from '../../src/adapters/ui/ao-store.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createPicker } from '../../src/adapters/ui/map-picker.js';
import { mgrsOf } from '../../src/domain/mgrs.js';

const L = window.L;
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);

async function setup() {
  const fixture = createTestApp();
  const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
  await fixture.client.send('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: '10031000001211000000', position: { mgrs: '18S UJ 2500 0500' }, label: 'In' });
  await fixture.client.send('symbol.add', { coaId: coa.id, expectedRevision: 2, sidc: '10031000001211000000', position: { mgrs: '18S UJ 2500 5000' }, label: 'Typo' });
  const selection = createSelection(coa.id);
  const activeCoa = createActiveCoa({ client: fixture.client, selection });
  const aoStore = createAoStore({ client: fixture.client });
  const layers = createLayersStore({ client: fixture.client });
  const host = sandbox();
  const panel = document.createElement('div');
  const editorEl = document.createElement('div');
  const versionEl = document.createElement('div');
  const container = document.createElement('div');
  container.style.cssText = 'width: 600px; height: 400px;';
  host.append(panel, editorEl, versionEl, container);
  const map = L.map(container, { center: [38.86, -77.05], zoom: 11, animate: false });
  const views = [
    mountAoView({ client: fixture.client, root: panel, L, map, aoStore, layers }),
    mountSymbolEditorView({ client: fixture.client, root: editorEl, selection, symbolSelection: createSelection(), picker: createPicker(), activeCoa, aoStore }),
    mountCoaVersionView({ client: fixture.client, root: versionEl, activeCoa, aoStore }),
  ];
  cleanups.push(() => { views.forEach((v) => v.destroy()); aoStore.destroy(); layers.destroy(); activeCoa.destroy(); map.remove(); host.remove(); });
  await Promise.all([activeCoa.ready, aoStore.ready, views[1].ready]);
  return { ...fixture, panel, editorEl, versionEl, container, map, aoStore, layers };
}

describe('area of operations', () => {
  it('drafts the area of interest (D77): the AO pushed out by the longest enemy artillery in the orders of battle', async () => {
    const s = await setup();
    assert.equal(s.panel.querySelector('[data-draft-aoi]').disabled, true, 'needs an area of operations');
    await s.client.send('system.create', { name: 'MRL, Type-90B (122mm)', role: 'indirect', maxRange: 40000 });
    await s.client.send('orbat.create', { name: '21 BDE', units: [{ sidc: '10061000151303000000', label: '4/7-21', details: { equipment: [{ name: 'MRL, Type-90B (122mm)', count: 9 }] } }] });
    await waitFor(() => /MRL, Type-90B \(122mm\), 40 km \(4\/7-21\)/.test(s.panel.querySelector('[data-aoi-why]').textContent));
    assert.equal(s.panel.querySelector('[name="aoi-km"]').value, '40');
    type(s.panel.querySelector('[name="ao-points"]'), '18S UJ 2000 0000\n18S UJ 3000 1000');
    button(s.panel, 'Set').click();
    await waitFor(() => !s.panel.querySelector('[data-draft-aoi]').disabled);
    s.panel.querySelector('[data-draft-aoi]').click();
    await waitFor(() => /40 km beyond/.test(s.panel.querySelector('[data-aoi-status]').textContent));
    const layer = (await s.client.ask('coa.list')).value.find((c) => c.layer && c.name === 'AOI');
    const area = (await s.client.ask('coa.get', { coaId: layer.id })).value.graphics;
    assert.deepEqual(area.map((g) => [g.kind, g.label]), [['line', 'AOI']]);
    assert.ok(s.aoStore.get().points.every((p) => L.latLngBounds(area[0].points.map((q) => [q.lat, q.lng])).contains([p.lat, p.lng])));
    type(s.panel.querySelector('[name="aoi-km"]'), '15');
    s.panel.querySelector('[data-draft-aoi]').click();
    await waitFor(() => /15 km beyond/.test(s.panel.querySelector('[data-aoi-status]').textContent));
    assert.equal((await s.client.ask('coa.get', { coaId: layer.id })).value.graphics.length, 1, 'drafted again: replaced, not added');
    assert.equal((await s.client.ask('process.get')).value.steps[0].items.find((i) => i.key === 'aoi').done, true);
  });

  it('is set from two corners as a box, outlined on the map, and cleared', async () => {
    const s = await setup();
    assert.equal(s.panel.querySelector('[data-ao-summary]').textContent, 'Not set.');
    type(s.panel.querySelector('[name="ao-name"]'), 'AO IRON');
    type(s.panel.querySelector('[name="ao-points"]'), '18S UJ 2000 0000\n18S UJ 3000 1000');
    button(s.panel, 'Set').click();
    await waitFor(() => /^AO IRON: 4 corners, the first at 18S UJ 20 00\.$/.test(s.panel.querySelector('[data-ao-summary]').textContent));
    assert.ok(s.container.querySelector('path.ao-outline'));
    // Its name on the outline can be turned off (D82); the outline stays.
    assert.equal(s.container.querySelector('.ao-label').textContent, 'AO IRON');
    s.layers.setAoLabel(false);
    await waitFor(() => s.container.querySelector('.ao-label') === null); // Leaflet fades it out
    assert.ok(s.container.querySelector('path.ao-outline'));
    s.layers.setAoLabel(true);
    assert.equal(s.container.querySelector('.ao-label').textContent, 'AO IRON');
    assert.equal(mgrsOf(s.aoStore.get().points[2]), '18S UJ 3000 1000');
    // Zoom to it: the whole AO in view, filling most of the map.
    s.map.setView([10, 10], 5, { animate: false });
    s.panel.querySelector('[data-zoom-ao]').click();
    const view = s.map.getBounds(); const ao = L.latLngBounds(s.aoStore.get().points.map((p) => [p.lat, p.lng]));
    assert.ok(view.contains(ao), 'the AO is in view');
    assert.ok((ao.getEast() - ao.getWest()) / (view.getEast() - view.getWest()) > 0.25, 'and fills a good part of the map');
    s.panel.querySelector('[data-clear-ao]').click();
    await waitFor(() => s.panel.querySelector('[data-ao-summary]').textContent === 'Not set.');
    assert.equal(s.panel.querySelector('[data-zoom-ao]').hidden, true);
    assert.equal(s.container.querySelector('path.ao-outline'), null);
  });

  it('says which point is wrong, and keeps the AO there was', async () => {
    const s = await setup();
    type(s.panel.querySelector('[name="ao-points"]'), '18S UJ 2000 0000\n18S UJ 3000 1000');
    button(s.panel, 'Set').click();
    await waitFor(() => s.aoStore.get()?.points.length === 4);
    type(s.panel.querySelector('[name="ao-points"]'), '18S UJ 2000 0000\n18S UJ 300 1000');
    button(s.panel, 'Set').click();
    assert.match(s.panel.querySelector('.field-error').textContent, /^Point 2 \("18S UJ 300 1000"\) needs the same number of digits.* The area of operations is unchanged\.$/);
    assert.equal(s.aoStore.get().points.length, 4, 'the AO set before is kept');
  });

  it('takes points pasted as people copy them: one line with semicolons, N/S/E/W, GeoJSON from a GIS', async () => {
    const s = await setup();
    const set = async (text) => { type(s.panel.querySelector('[name="ao-points"]'), text); button(s.panel, 'Set').click(); };
    await set('38.88N 77.05W; 38.88N 76.95W; 38.95N 76.95W; 38.95N 77.05W');
    await waitFor(() => s.aoStore.get()?.points.length === 4);
    assert.deepEqual(s.aoStore.get().points[0], { lat: 38.88, lng: -77.05 });
    await set('{"type":"Polygon","coordinates":[[[-77.1,38.8],[-76.9,38.8],[-76.9,39.0],[-77.1,38.8]]]}');
    await waitFor(() => s.aoStore.get()?.points.length === 3);
    assert.deepEqual(s.aoStore.get().points[2], { lat: 39, lng: -76.9 });
    assert.match(s.panel.querySelector('[data-ao-note]').textContent, /GeoJSON.*closed area/);
  });

  it('flags units outside it in the list and the COA panel, and warns while a grid is typed', async () => {
    const s = await setup();
    assert.equal(s.versionEl.querySelector('[data-outside-ao]').textContent, '');
    type(s.panel.querySelector('[name="ao-name"]'), 'AO IRON');
    type(s.panel.querySelector('[name="ao-points"]'), '18S UJ 2000 0000\n18S UJ 3000 1000');
    button(s.panel, 'Set').click();
    await waitFor(() => /^⚠ 1 outside AO IRON: Typo\. Check their grids\.$/.test(s.versionEl.querySelector('[data-outside-ao]').textContent));
    await waitFor(() => [...s.editorEl.querySelectorAll('[data-unit-grid]')].map((x) => x.classList.contains('is-outside')).join() === 'false,true');
    assert.match(s.editorEl.querySelectorAll('[data-unit-grid]')[1].textContent, /^⚠ 18S UJ 2500 5000$/);
    [...s.editorEl.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add unit').click();
    await waitFor(() => s.editorEl.querySelector('[data-unit-form] [name="mgrs"]'));
    type(s.editorEl.querySelector('[data-unit-form] [name="mgrs"]'), '18S UJ 2500 5000');
    assert.match(s.editorEl.querySelector('[data-ao-warning]').textContent, /^⚠ Outside AO IRON: check the grid\.$/);
    type(s.editorEl.querySelector('[data-unit-form] [name="mgrs"]'), '18S UJ 2500 0500');
    assert.equal(s.editorEl.querySelector('[data-ao-warning]').textContent, '');
  });
});
