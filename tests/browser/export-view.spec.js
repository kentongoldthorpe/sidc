// COA-6a.1: the Export section (frame and marking) and the frame drawn on the map.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountExportView, frameMovedTo, frameSizedTo, frameCorners } from '../../src/adapters/ui/views/export-view.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createMemoryPrefs } from '../../src/adapters/ui/prefs.js';
import { mapAreaRatio } from '../../src/adapters/export/slide-layout.js';

let host; let map; let view;
afterEach(() => { view?.destroy(); map?.remove(); host?.remove(); view = null; map = null; host = null; });

async function mountExport({ prefs = createMemoryPrefs(), saveFile } = {}) {
  const fixture = createTestApp();
  const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
  const selection = createSelection(coa.id);
  host = sandbox();
  const panel = document.createElement('div');
  const container = document.createElement('div');
  container.style.cssText = 'width: 900px; height: 600px;';
  host.append(panel, container);
  map = window.L.map(container, { center: [34, -117], zoom: 9 });
  view = mountExportView({ client: fixture.client, root: panel, L: window.L, map, selection, prefs, ...(saveFile ? { saveFile } : {}) });
  await view.ready;
  const settings = async () => (await fixture.client.ask('settings.get')).value;
  return { ...fixture, coa, selection, panel, container, prefs, settings };
}

const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const radio = (panel, value) => panel.querySelector(`input[name="aspect"][value="${value}"]`);
const pick = (input) => { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); };
const frameEl = (container) => container.querySelector('.export-frame');
const ratioOf = (el) => { const r = el.getBoundingClientRect(); return r.width / r.height; };

describe('export frame', () => {
  it('offers 16:9, 4:3 and 5:4, and shows no frame until one is set', async () => {
    const { panel, container } = await mountExport();
    assert.deepEqual([...panel.querySelectorAll('input[name="aspect"]')].map((r) => r.value), ['16:9', '2:1', '4:3', '5:4']);
    assert.equal(frameEl(container), null);
    assert.match(panel.textContent, /No frame yet/);
  });

  it('sets the shared frame from the current view: the slide map shape, map centre, fitting inside the view', async () => {
    const { panel, container, settings } = await mountExport();
    pick(radio(panel, '4:3'));
    button(panel, 'Set shared frame from current view').click();
    await waitFor(async () => false, { timeout: 1 }).catch(() => {});
    let frame;
    for (let i = 0; i < 50 && !frame; i++) { frame = (await settings()).frame; await new Promise((r) => setTimeout(r, 20)); }
    assert.equal(frame.aspect, '4:3');
    assert.ok(Math.abs(frame.center.lat - 34) < 1e-6 && Math.abs(frame.center.lng + 117) < 1e-6, JSON.stringify(frame.center));
    await waitFor(() => frameEl(container));
    const box = frameEl(container).getBoundingClientRect();
    const mapBox = container.getBoundingClientRect();
    assert.ok(Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('4:3')) < 0.02, `ratio ${ratioOf(frameEl(container))} vs ${mapAreaRatio('4:3')}`);
    assert.ok(box.left >= mapBox.left && box.right <= mapBox.right && box.top >= mapBox.top && box.bottom <= mapBox.bottom, 'frame fits inside the view');
    assert.ok(box.height > mapBox.height * 0.6 || box.width > mapBox.width * 0.9, 'and fills most of it');
  });

  it('changing the ratio reshapes the frame that is in use', async () => {
    const { panel, container, settings } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container) && Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('16:9')) < 0.02);
    pick(radio(panel, '5:4'));
    await waitFor(() => Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('5:4')) < 0.02, { message: 'frame not reshaped' });
    assert.equal((await settings()).frame.aspect, '5:4');
  });

  it('the frame stays on the same ground when the map is panned', async () => {
    const { panel, container } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container));
    const before = frameEl(container).getBoundingClientRect().left;
    map.panBy([200, 0], { animate: false });
    await waitFor(() => Math.abs(frameEl(container).getBoundingClientRect().left - (before - 200)) < 2);
  });

  it('gives a COA its own frame (reshaping only that one), says so, and goes back to the shared frame', async () => {
    const { panel, container, client, coa, settings } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container) && Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('16:9')) < 0.02);
    map.setView([35, -116], 10, { animate: false });
    button(panel, 'Give this COA its own frame').click();
    await waitFor(() => /This COA has its own frame/.test(panel.textContent));
    pick(radio(panel, '5:4'));
    await waitFor(() => Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('5:4')) < 0.02, { message: 'own frame not reshaped' });
    assert.equal((await client.ask('coa.get', { coaId: coa.id })).value.frame.aspect, '5:4');
    assert.equal((await settings()).frame.aspect, '16:9', 'the shared frame is untouched');
    button(panel, 'Use shared frame').click();
    await waitFor(() => /Using the shared frame/.test(panel.textContent));
    map.setView([34, -117], 9, { animate: false }); // back over the shared frame (Leaflet draws nothing for an off-screen shape)
    await waitFor(() => Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('16:9')) < 0.02, { message: `overlay did not return to the shared frame: ${container.querySelectorAll('.export-frame').length} outlines, ratio ${ratioOf(frameEl(container))}, d=${frameEl(container)?.getAttribute('d')}` });
    assert.equal('frame' in (await client.ask('coa.get', { coaId: coa.id })).value, false);
  });

  it('shows the shared frame for a COA without its own', async () => {
    const { panel, container, client, selection } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container));
    const other = (await client.send('coa.create', { name: 'COA 2' })).value;
    selection.set(other.id);
    await waitFor(() => /Using the shared frame/.test(panel.textContent) && frameEl(container));
  });

  it('follows a frame changed elsewhere', async () => {
    const { panel, container, other } = await mountExport();
    await other.send('settings.update', { expectedRevision: 0, frame: { aspect: '4:3', center: { lat: 34, lng: -117 }, width: 0.2 } });
    await waitFor(() => frameEl(container) && Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('4:3')) < 0.02);
    assert.equal(radio(panel, '4:3').checked, true);
  });

  it('"Zoom to frame" brings an off-screen frame into view', async () => {
    const { panel, container } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container));
    map.setView([0, 0], 9, { animate: false });
    button(panel, 'Zoom to frame').click();
    await waitFor(() => map.getBounds().contains([34, -117]) && Math.abs(ratioOf(frameEl(container)) - mapAreaRatio('16:9')) < 0.02, { message: 'frame not brought into view' });
  });

  it('can hide the frame on the map, and remembers that', async () => {
    const prefs = createMemoryPrefs();
    const first = await mountExport({ prefs });
    button(first.panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(first.container));
    const toggle = first.panel.querySelector('input[name="show-frame"]');
    assert.equal(toggle.checked, true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => frameEl(first.container) === null);
    view.destroy(); map.remove(); host.remove(); view = null;
    const second = await mountExport({ prefs });
    assert.equal(second.panel.querySelector('input[name="show-frame"]').checked, false);
  });

  it('slides include the legend unless it is unticked, and that is remembered (D108)', async () => {
    const prefs = createMemoryPrefs();
    const first = await mountExport({ prefs });
    const box = first.panel.querySelector('[name="slides-legend"]');
    assert.equal(box.checked, true);
    box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(prefs.get('slidesLegend'), false);
    view.destroy();
    const second = await mountExport({ prefs });
    assert.equal(second.panel.querySelector('[name="slides-legend"]').checked, false);
  });

  it('offers a map background for slides: plain, as on the map, or a map service; remembered (D109)', async () => {
    const prefs = createMemoryPrefs();
    const first = await mountExport({ prefs });
    const pick = first.panel.querySelector('[name="slides-background"]');
    assert.deepEqual([...pick.options].map((o) => o.textContent), ['Plain grid', 'As on the map', 'OSM', 'USGS topo', 'Imagery']);
    assert.equal(pick.value, 'plain');
    pick.value = 'usgsTopo'; pick.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(prefs.get('slidesBackground'), 'usgsTopo');
    view.destroy();
    const second = await mountExport({ prefs });
    assert.equal(second.panel.querySelector('[name="slides-background"]').value, 'usgsTopo');
  });

  it('offers a grid for slides: latitude and longitude, MGRS or none; remembered (D116)', async () => {
    const prefs = createMemoryPrefs();
    const first = await mountExport({ prefs });
    const pick = first.panel.querySelector('[name="slides-grid"]');
    assert.deepEqual([...pick.options].map((o) => o.textContent), ['Latitude and longitude', 'MGRS', 'None']);
    assert.equal(pick.value, 'latlng');
    pick.value = 'mgrs'; pick.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(prefs.get('slidesGrid'), 'mgrs');
    view.destroy();
    const second = await mountExport({ prefs });
    assert.equal(second.panel.querySelector('[name="slides-grid"]').value, 'mgrs');
  });

  it('turns the frame: a bearing typed goes to the top of the slide, the outline on the map turns, North up puts it back (D110)', async () => {
    const { panel, container, settings } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container));
    const flat = frameEl(container).getBoundingClientRect();
    const input = panel.querySelector('[name="frame-rotation"]');
    await waitFor(() => input.value === '0', { message: 'the input shows 0' });
    assert.equal(panel.querySelector('[data-frame-north-up]').hidden, true);
    type(input, '90'); input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(async () => (await settings()).frame.rotation === 90, { message: 'saved 90' });
    // Turned a quarter: the outline is as tall as it was wide.
    await waitFor(() => Math.abs(frameEl(container).getBoundingClientRect().height - flat.width) < 3, { message: 'the outline turned' });
    assert.ok(container.querySelector('.export-frame-top'), 'the top edge is marked');
    assert.match(panel.querySelector('[data-frame-status]').textContent, /90° is up/);
    // Setting the frame again from the view keeps the turn.
    const before = (await settings()).revision;
    map.panBy([120, 0], { animate: false });
    button(panel, 'Set shared frame from current view').click();
    await waitFor(async () => (await settings()).revision > before, { message: 'set again' });
    assert.equal((await settings()).frame.rotation, 90);
    panel.querySelector('[data-frame-north-up]').click();
    await waitFor(async () => (await settings()).frame.rotation === undefined, { message: 'north up saved' });
    await waitFor(() => !container.querySelector('.export-frame-top'));
  });

  it('"Turn to the threat model" gives a placed COA its own frame with the model\'s direction at the top; other COAs are not offered it', async () => {
    const t = await mountExport();
    assert.equal(t.panel.querySelector('[data-frame-follow]').hidden, true, 'not placed from a model');
    button(t.panel, 'Set shared frame from current view').click();
    await waitFor(async () => (await t.settings()).frame);
    const model = (await t.client.send('threat-model.create', { name: 'Defense' })).value;
    await t.client.send('threat-model.set-template', { modelId: model.id, expectedRevision: 1, target: 'formation', template: { units: [{ id: 'u1', sidc: '10061000001211000000', label: 'A', x: 0, y: 0 }], graphics: [] } });
    const placed = (await t.client.send('threat-coa.place', { modelId: model.id, play: 'formation', anchor: { lat: 34, lng: -117 }, bearing: 250, positions: 'start' })).value;
    t.selection.set(placed.id);
    const follow = t.panel.querySelector('[data-frame-follow]');
    await waitFor(() => !follow.hidden);
    follow.click();
    await waitFor(async () => (await t.client.ask('coa.get', { coaId: placed.id })).value.frame?.rotation === 250);
    assert.equal((await t.settings()).frame.rotation, undefined, 'the shared frame is not turned');
    assert.equal(t.panel.querySelector('[name="slides-north-arrow"]').checked, true);
  });

  it('makes the frame larger and smaller about its centre, and has handles on the map to move and size it (D111)', async () => {
    const { panel, container, settings } = await mountExport();
    assert.equal(panel.querySelector('[data-frame-larger]').disabled, true, 'nothing to size yet');
    button(panel, 'Set shared frame from current view').click();
    await waitFor(async () => (await settings()).frame);
    const first = (await settings()).frame;
    await waitFor(() => container.querySelector('.frame-handle-move') && container.querySelector('.frame-handle-size'));
    panel.querySelector('[data-frame-larger]').click();
    await waitFor(async () => (await settings()).frame.width > first.width);
    const grown = (await settings()).frame;
    assert.ok(Math.abs(grown.width / first.width - 1.1) < 1e-6);
    assert.deepEqual(grown.center, first.center);
    panel.querySelector('[data-frame-smaller]').click();
    await waitFor(async () => Math.abs((await settings()).frame.width - first.width) < 1e-6);
    // Hidden with the frame.
    pick(Object.assign(panel.querySelector('[name="show-frame"]'), {})); panel.querySelector('[name="show-frame"]').checked = false; panel.querySelector('[name="show-frame"]').dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => !container.querySelector('.frame-handle-move'));
  });

  it('moving keeps the size and turn; sizing to a point puts the edge through it, the centre kept, turned or not (D111)', async () => {
    await mountExport();
    const frame = { aspect: '16:9', center: { lat: 34, lng: -117 }, width: 0.5, rotation: 30 };
    assert.deepEqual(frameMovedTo(frame, { lat: 35.1234567891, lng: -476 }), { ...frame, center: { lat: 35.1234568, lng: -116 } });
    for (const f of [frame, { ...frame, rotation: undefined }]) {
      const corner = frameCorners(map, f)[2];
      assert.ok(Math.abs(frameSizedTo(map, f, corner).width - f.width) < 1e-6, 'its own corner: no change');
      const far = frameCorners(map, { ...f, width: 0.8 })[2];
      const sized = frameSizedTo(map, f, far);
      assert.ok(Math.abs(sized.width - 0.8) < 1e-6);
      assert.deepEqual(sized.center, f.center);
    }
  });

  it('customises the legend: untick a row to leave it out, add a row of your own, remove it again; kept in the settings (D113)', async () => {
    const t = await mountExport();
    await t.client.send('symbol.add', { coaId: t.coa.id, sidc: '10031000001211000000', position: { lat: 34, lng: -117 }, label: '1-22 IN' });
    await t.client.send('symbol.add', { coaId: t.coa.id, sidc: '10031000001211000000', position: { lat: 34.1, lng: -117 }, label: '2-22 IN' });
    const rows = () => [...t.panel.querySelectorAll('[data-legend-rows] input[name="legend-row"]')];
    await waitFor(() => rows().length === 2, { message: 'a row per unit' });
    assert.deepEqual(rows().map((r) => [r.value, r.checked]), [['1-22 IN', true], ['2-22 IN', true]]);
    assert.equal(t.panel.querySelector('[data-legend-reset]').hidden, true);
    rows()[0].checked = false; rows()[0].dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(async () => (await t.settings()).legend?.hidden.length === 1);
    assert.deepEqual((await t.settings()).legend, { hidden: ['1-22 IN'], added: [] });
    await waitFor(() => rows()[0].checked === false && !t.panel.querySelector('[data-legend-reset]').hidden);
    // A row of your own.
    type(t.panel.querySelector('[name="legend-add-text"]'), 'Obstacle belt');
    t.panel.querySelector('[name="legend-add-mark"]').value = 'dashed';
    t.panel.querySelector('[name="legend-add-color"]').value = '#00882e';
    t.panel.querySelector('[data-legend-add]').click();
    await waitFor(async () => (await t.settings()).legend?.added.length === 1);
    assert.deepEqual((await t.settings()).legend.added, [{ text: 'Obstacle belt', color: '#00882e', mark: 'dashed' }]);
    await waitFor(() => /Obstacle belt \(dashed line\)/.test(t.panel.querySelector('[data-legend-added]').textContent));
    assert.equal(t.panel.querySelector('[name="legend-add-text"]').value, '');
    // Everything back.
    t.panel.querySelector('[data-legend-added] button').click();
    await waitFor(async () => (await t.settings()).legend?.added.length === 0);
    t.panel.querySelector('[data-legend-reset]').click();
    await waitFor(async () => (await t.settings()).legend === undefined, { message: 'nothing customised: no field' });
    await waitFor(() => rows().every((r) => r.checked));
  });

  it('removes its overlay and stops listening on destroy', async () => {
    const { panel, container, other } = await mountExport();
    button(panel, 'Set shared frame from current view').click();
    await waitFor(() => frameEl(container));
    view.destroy(); view = null;
    assert.equal(frameEl(container), null);
    await other.send('settings.update', { expectedRevision: 1, frame: null });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(frameEl(container), null);
  });
});

describe('classification marking', () => {
  it('defaults to UNCLASSIFIED on green, shown as a preview banner', async () => {
    const { panel } = await mountExport();
    assert.equal(panel.querySelector('[name="marking-text"]').value, 'UNCLASSIFIED');
    assert.equal(panel.querySelector('[name="marking-color"]').value, '#007a33');
    const banner = panel.querySelector('[data-marking-preview]');
    assert.equal(banner.textContent, 'UNCLASSIFIED');
    assert.equal(getComputedStyle(banner).backgroundColor, 'rgb(0, 122, 51)');
  });

  it('uses dark text on light banners and light text on dark ones', async () => {
    const { panel } = await mountExport();
    const banner = panel.querySelector('[data-marking-preview]');
    assert.equal(getComputedStyle(banner).color, 'rgb(255, 255, 255)', 'white on green');
    button(panel, 'TOP SECRET (orange)').click();
    assert.equal(getComputedStyle(banner).color, 'rgb(0, 0, 0)', 'black on orange');
  });

  it('saves a new marking, with quick colour choices for the standard banners', async () => {
    const { panel, settings } = await mountExport();
    type(panel.querySelector('[name="marking-text"]'), 'CUI');
    button(panel, 'CUI (purple)').click();
    assert.equal(panel.querySelector('[name="marking-color"]').value, '#502b85');
    button(panel, 'Save marking').click();
    let marking;
    for (let i = 0; i < 50 && marking?.text !== 'CUI'; i++) { marking = (await settings()).marking; await new Promise((r) => setTimeout(r, 20)); }
    assert.deepEqual(marking, { text: 'CUI', color: '#502b85' });
  });

  it('refuses a blank marking and says why', async () => {
    const { panel, settings } = await mountExport();
    type(panel.querySelector('[name="marking-text"]'), '   ');
    button(panel, 'Save marking').click();
    await waitFor(() => /blank/i.test(panel.querySelector('[data-error-for="marking-text"]').textContent));
    assert.equal((await settings()).marking.text, 'UNCLASSIFIED');
  });
});

describe('export data files (JSON, GeoJSON, CSV)', () => {
  const INF = '10031000001211000000';
  async function withSaved(options) {
    const saved = [];
    const ctx = await mountExport({ ...options, saveFile: async (blob, name) => { saved.push({ name, type: blob.type, text: await blob.text() }); } });
    await ctx.client.send('symbol.add', { coaId: ctx.coa.id, sidc: INF, position: { lat: 34, lng: -117 }, label: 'A' });
    const other = (await ctx.client.send('coa.create', { name: 'COA 2' })).value;
    await ctx.client.send('symbol.add', { coaId: other.id, sidc: INF, position: { lat: 35, lng: -116 }, label: 'B' });
    return { ...ctx, saved, other };
  }
  const dataRadio = (panel, value) => panel.querySelector(`input[name="data-format"][value="${value}"]`);

  it('offers JSON, GeoJSON, CSV, the weapons CSV, KML, KMZ, TAK and NVG, JSON first, each with its name', async () => {
    const { panel } = await mountExport();
    assert.deepEqual([...panel.querySelectorAll('input[name="data-format"]')].map((r) => r.value), ['json', 'geojson', 'csv', 'weapons', 'kml', 'kmz', 'tak', 'nvg']);
    assert.deepEqual([...panel.querySelectorAll('input[name="data-format"] + span')].map((s) => s.textContent), ['JSON', 'GeoJSON', 'CSV', 'Weapons', 'KML', 'KMZ', 'TAK', 'NVG']);
    assert.equal(dataRadio(panel, 'json').checked, true);
  });

  it('downloads the selected COA as a re-importable JSON file, read fresh at download time', async () => {
    const { panel, saved } = await withSaved();
    button(panel, 'Download this COA').click();
    await waitFor(() => saved.length === 1);
    assert.match(saved[0].name, /^coa-1_\d{6}Z[A-Z]{3}\d{2}\.json$/);
    assert.equal(saved[0].type, 'application/json');
    const doc = JSON.parse(saved[0].text);
    assert.equal(doc.format, 'coa-builder/import');
    assert.deepEqual(doc.coas.map((c) => [c.name, c.units.map((u) => u.label)]), [['COA 1', ['A']]]);
    assert.match(panel.querySelector('[role=status]').textContent, /Saved coa-1_.*\.json/);
  });

  it('downloads all COAs in one file in the chosen format, and remembers the format', async () => {
    const prefs = createMemoryPrefs();
    const { panel, saved } = await withSaved({ prefs });
    pick(dataRadio(panel, 'csv'));
    button(panel, 'Download all COAs').click();
    await waitFor(() => saved.length === 1);
    assert.match(saved[0].name, /^coas_\d{6}Z[A-Z]{3}\d{2}\.csv$/);
    assert.match(saved[0].type, /^text\/csv/);
    const lines = saved[0].text.replace(/^\uFEFF/, '').trim().split('\r\n');
    assert.match(lines[0], /^# UNCLASSIFIED \/\/ Default \/\/ exported \d{6}Z[A-Z]{3}\d{2} \/\/ COA Builder [\d.]+ \/\/ csv v1$/, 'the marking comes first');
    assert.deepEqual(lines.filter((l) => l.startsWith('# version ')).map((l) => l.replace(/: .*/, '')), ['# version COA 1', '# version COA 2'], 'each COA\'s version (E6-3)');
    const rows = lines.filter((l) => !l.startsWith('#'));
    assert.deepEqual(rows.slice(1).map((l) => l.split(',')[0]), ['COA 1', 'COA 2']);
    assert.equal(prefs.get('dataFormat'), 'csv');
  });

  it('GeoJSON holds every unit as a point', async () => {
    const { panel, saved } = await withSaved();
    pick(dataRadio(panel, 'geojson'));
    button(panel, 'Download all COAs').click();
    await waitFor(() => saved.length === 1);
    const doc = JSON.parse(saved[0].text);
    assert.deepEqual(doc.features.map((f) => [f.properties.coa, f.geometry.coordinates]), [['COA 1', [-117, 34]], ['COA 2', [-116, 35]]]);
  });

  it('asks for a COA to be selected before downloading this COA', async () => {
    const { panel, saved, selection } = await withSaved();
    selection.set(null);
    await new Promise((r) => setTimeout(r, 30));
    button(panel, 'Download this COA').click();
    await waitFor(() => /Select a COA first/.test(panel.querySelector('[role=status]').textContent));
    assert.equal(saved.length, 0);
  });
});

describe('KMZ, TAK and NVG export (Epic 5 X-3, X-5)', () => {
  it('saves a zip with doc.kml first and each unit\'s symbol as a PNG icon the KML points at', async () => {
    const saved = [];
    const { panel, client } = await mountExport({ saveFile: async (blob, name) => { saved.push({ name, blob }); } });
    const coa = (await client.send('coa.create', { name: 'KMZ test' })).value;
    await client.send('symbol.add', { coaId: coa.id, sidc: '10061000001211000000', position: { lat: 34, lng: -118 }, label: 'A', hvt: true });
    await client.send('symbol.add', { coaId: coa.id, sidc: '10031000001211000000', position: { lat: 34.1, lng: -118 }, label: 'B' });
    pick(panel.querySelector('input[name="data-format"][value="kmz"]'));
    button(panel, 'Download all COAs').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /\.kmz$/);
    const bytes = new Uint8Array(await saved[0].blob.arrayBuffer());
    const files = readZip(bytes);
    assert.equal(files[0].name, 'doc.kml');
    assert.deepEqual(files.slice(1).map((f) => f.name).sort(), ['icons/10031000001211000000.png', 'icons/10061000001211000000.png']);
    for (const f of files.slice(1)) assert.deepEqual([...f.data.slice(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
    const kml = new TextDecoder().decode(files[0].data);
    assert.match(kml, /<Icon><href>icons\/10061000001211000000.png<\/href><\/Icon>/);
    assert.match(kml, /<name>A \[HVT\]<\/name>/);
  });

  it('saves a TAK data package (X-5): the manifest, then one CoT event per unit and drawing, with the marking', async () => {
    const saved = [];
    const { panel, client } = await mountExport({ saveFile: async (blob, name) => { saved.push({ name, blob }); } });
    const coa = (await client.send('coa.create', { name: 'TAK test' })).value;
    await client.send('symbol.add', { coaId: coa.id, sidc: '10061000001211000000', position: { lat: 34, lng: -118 }, label: 'A', hvt: true });
    pick(panel.querySelector('input[name="data-format"][value="tak"]'));
    button(panel, 'Download all COAs').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /^coas_\d{6}Z[A-Z]{3}\d{2}\.zip$/);
    const files = readZip(new Uint8Array(await saved[0].blob.arrayBuffer()));
    const stored = (await client.ask('coa.get', { coaId: coa.id })).value;
    const uid0 = `coa-builder.${coa.id}.${stored.symbols[0].id}`;
    const path = `${uid0}/${uid0}.cot`;
    assert.equal(files[0].name, 'MANIFEST/manifest.xml');
    assert.ok(files.some((f) => f.name === path), path);
    const manifest = new DOMParser().parseFromString(new TextDecoder().decode(files[0].data), 'application/xml');
    assert.equal(manifest.querySelector('parsererror'), null);
    assert.deepEqual([...manifest.querySelectorAll('Content')].map((c) => c.getAttribute('zipEntry')), files.slice(1).map((f) => f.name));
    assert.match(manifest.querySelector('Parameter[name="name"]').getAttribute('value'), /COAs \(UNCLASSIFIED\)$/);
    const event = new DOMParser().parseFromString(new TextDecoder().decode(files.find((f) => f.name === path).data), 'application/xml').documentElement;
    assert.deepEqual([event.getAttribute('type'), event.querySelector('contact').getAttribute('callsign'), event.querySelector('point').getAttribute('lat')], ['a-h-G-U', 'A [HVT]', '34']);
    assert.match(event.querySelector('remarks').textContent, /^UNCLASSIFIED \| COA: TAK test \| MGRS 11S MT 07650 62606 \| HVT/);
  });

  it('sends the project’s layers that go on slides to other systems too, each once, beside the COAs', async () => {
    const saved = [];
    const fixture = createTestApp();
    const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
    await fixture.client.send('symbol.add', { coaId: coa.id, sidc: '10061000001211000000', position: { lat: 34, lng: -118 }, label: 'A' });
    const tri = [{ lat: 34.1, lng: -118 }, { lat: 34.2, lng: -118 }, { lat: 34.2, lng: -117.9 }];
    const layerOf = async (name, slides) => {
      const l = (await fixture.client.send('coa.create', { name, layer: { slides } })).value;
      await fixture.client.send('graphic.add', { coaId: l.id, expectedRevision: l.revision, kind: 'area', side: 'neutral', label: '', color: '#2e7d32', points: tri });
      return (await fixture.client.ask('coa.get', { coaId: l.id })).value;
    };
    const mcoo = await layerOf('MCOO', true); const notes = await layerOf('NOTES', false);
    host = sandbox();
    const panel = document.createElement('div'); const container = document.createElement('div');
    container.style.cssText = 'width: 900px; height: 600px;';
    host.append(panel, container);
    map = window.L.map(container, { center: [34, -118], zoom: 9 });
    view = mountExportView({ client: fixture.client, root: panel, L: window.L, map, selection: createSelection(coa.id), prefs: createMemoryPrefs(), saveFile: async (blob, name) => { saved.push({ name, blob }); },
      layers: { get: () => [mcoo, notes], subscribe: () => () => {}, isShown: () => true } });
    await view.ready;
    pick(panel.querySelector('input[name="data-format"][value="tak"]'));
    button(panel, 'Download this COA').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    const names = readZip(new Uint8Array(await saved[0].blob.arrayBuffer())).map((f) => f.name);
    const uid = `coa-builder.${mcoo.id}.${mcoo.graphics[0].id}`;
    assert.ok(names.includes(`${uid}/${uid}.cot`), 'the MCOO layer goes with the COA');
    assert.ok(!names.some((n) => n.includes(notes.id)), 'a layer kept off slides stays home');
    assert.equal(names.length, 3, 'the manifest, the unit and the MCOO area');
  });

  it('saves NVG 2.0 (X-5): a well-formed document with the unit as a point carrying its symbol code', async () => {
    const saved = [];
    const { panel, client } = await mountExport({ saveFile: async (blob, name) => { saved.push({ name, blob }); } });
    const coa = (await client.send('coa.create', { name: 'NVG test' })).value;
    await client.send('symbol.add', { coaId: coa.id, sidc: '10061000001211000000', position: { lat: 34, lng: -118 }, label: 'A' });
    pick(panel.querySelector('input[name="data-format"][value="nvg"]'));
    button(panel, 'Download all COAs').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /\.nvg$/);
    const doc = new DOMParser().parseFromString(await saved[0].blob.text(), 'application/xml');
    assert.equal(doc.querySelector('parsererror'), null);
    assert.equal(doc.documentElement.getAttribute('version'), '2.0.2');
    const point = doc.getElementsByTagName('point')[0];
    assert.deepEqual([point.getAttribute('symbol'), point.getAttribute('label'), point.getAttribute('x')], ['2525d:10061000001211000000', 'A', '-118']);
  });
});

/** The stored files of a ZIP (enough to check our own writer). */
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = [];
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.slice(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    files.push({ name, data: bytes.slice(start, start + size) });
    at = start + size;
  }
  return files;
}

describe('framing the area of operations', () => {
  it('the map goes to the AO and that view becomes the shared frame, so slides are centred on it', async () => {
    const fixture = createTestApp();
    const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
    await fixture.client.send('settings.update', { expectedRevision: 0, ao: { name: 'AO', points: [{ lat: 35.1, lng: -116.7 }, { lat: 35.1, lng: -116.3 }, { lat: 35.5, lng: -116.3 }, { lat: 35.5, lng: -116.7 }] } });
    const { createAoStore } = await import('../../src/adapters/ui/ao-store.js');
    const aoStore = createAoStore({ client: fixture.client });
    await aoStore.ready;
    host = sandbox();
    const panel = document.createElement('div'); const container = document.createElement('div');
    container.style.cssText = 'width: 900px; height: 600px;';
    host.append(panel, container);
    map = window.L.map(container, { center: [10, 10], zoom: 5 });
    view = mountExportView({ client: fixture.client, root: panel, L: window.L, map, selection: createSelection(coa.id), prefs: createMemoryPrefs(), aoStore });
    await view.ready;
    const frame = panel.querySelector('[data-frame-ao]');
    assert.equal(frame.hidden, false);
    frame.click();
    await waitFor(async () => (await fixture.client.ask('settings.get')).value?.frame);
    const f = (await fixture.client.ask('settings.get')).value.frame;
    assert.ok(Math.abs(f.center.lat - 35.3) < 0.05 && Math.abs(f.center.lng - -116.5) < 0.05, JSON.stringify(f.center));
    aoStore.destroy();
  });

  it('a layer’s extent is every point of its units, lines, areas and rings', async () => {
    const { pointsOf } = await import('../../src/adapters/ui/views/layers-view.js');
    const p = (lat, lng) => ({ lat, lng });
    assert.deepEqual(pointsOf({ symbols: [{ position: p(1, 2) }], graphics: [{ points: [p(3, 4), p(5, 6)] }, { center: p(7, 8), radius: 100 }] }), [p(1, 2), p(3, 4), p(5, 6), p(7, 8)]);
    assert.deepEqual(pointsOf({ symbols: [], graphics: [] }), []);
  });
});
