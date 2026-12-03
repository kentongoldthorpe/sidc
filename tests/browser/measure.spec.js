// D86: the Measure tool on the map.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox } from './app-fixture.js';
import { mountMapView } from '../../src/adapters/ui/views/map-view.js';
import { mountMeasureTool } from '../../src/adapters/ui/views/measure-tool.js';
import { createDrawer } from '../../src/adapters/ui/map-drawer.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createPicker } from '../../src/adapters/ui/map-picker.js';
import { destination } from '../../src/domain/geodesy.js';

const L = window.L;
const INF = '10061000001211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

async function setup() {
  const fixture = createTestApp();
  const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
  await fixture.client.send('symbol.add', { coaId: coa.id, sidc: INF, position: { lat: 35.2, lng: -116.5 }, label: 'A' });
  const selection = createSelection(coa.id);
  const symbolSelection = createSelection();
  const host = sandbox();
  const container = document.createElement('div');
  container.style.cssText = 'width: 800px; height: 600px;';
  host.append(container);
  const map = L.map(container, { center: [35.2, -116.5], zoom: 11, animate: false });
  const activeCoa = createActiveCoa({ client: fixture.client, selection });
  const picker = createPicker();
  const drawer = createDrawer();
  const view = mountMapView({ client: fixture.client, L, map, selection, symbolSelection, picker, activeCoa });
  const tool = mountMeasureTool({ L, map, picker, drawer, client: fixture.client, selection });
  cleanups.push(() => { tool.destroy(); view.destroy(); activeCoa.destroy?.(); map.remove(); host.remove(); });
  await Promise.all([view.ready, activeCoa.ready]);
  await waitFor(() => container.querySelector('.leaflet-marker-icon'));
  const click = (p) => map.fire('click', { latlng: L.latLng(p.lat, p.lng), originalEvent: {} });
  const labels = () => [...container.querySelectorAll('.measure-label')].map((e) => e.textContent);
  const control = container.querySelector('[data-measure-control]');
  const stored = async () => (await fixture.client.ask('coa.get', { coaId: coa.id })).value;
  return { stored, selection, map, container, tool, picker, drawer, symbolSelection, click, labels, control, button: control.querySelector('.measure-toggle'), readout: control.querySelector('[data-measure-readout]') };
}

describe('the Measure tool', () => {
  it('is off until its button is pressed, and takes no clicks while off', async () => {
    const s = await setup();
    assert.equal(s.button.textContent, 'Measure');
    assert.equal(s.button.getAttribute('aria-pressed'), 'false');
    s.click({ lat: 35.2, lng: -116.5 });
    assert.deepEqual(s.labels(), []);
    assert.equal(s.container.classList.contains('is-measuring'), false);
  });

  it('labels each leg with its distance and direction, and the end with the total', async () => {
    const s = await setup();
    s.button.click();
    assert.equal(s.button.textContent, 'Measure on');
    assert.equal(s.container.classList.contains('is-measuring'), true);
    assert.equal(s.readout.textContent, 'Click the map to start.');
    const a = { lat: 35.2, lng: -116.5 };
    const b = destination(a, 90, 3000);
    const c = destination(b, 180, 4000);
    s.click(a); s.click(b);
    assert.deepEqual(s.labels(), ['3.00 km · 090° (1600 mils)']);
    assert.equal(s.readout.textContent, '3.00 km · 090° (1600 mils)');
    s.click(c);
    assert.deepEqual(s.labels(), ['3.00 km · 090° (1600 mils)', '4.00 km · 180° (3200 mils)', 'Total 7.00 km']);
    assert.equal(s.readout.textContent, 'Total 7.00 km · last leg 4.00 km · 180° (3200 mils)');
  });

  it('follows the cursor until the path is ended; the next click starts a new path', async () => {
    const s = await setup();
    s.button.click();
    const a = { lat: 35.2, lng: -116.5 };
    const b = destination(a, 0, 2000);
    s.click(a);
    s.map.fire('mousemove', { latlng: L.latLng(b.lat, b.lng), originalEvent: {} });
    assert.deepEqual(s.labels(), ['2.00 km · 000° (0 mils)']);
    s.click(b); s.click(b);
    s.map.fire('dblclick', { latlng: L.latLng(b.lat, b.lng), originalEvent: {} });
    s.map.fire('mousemove', { latlng: L.latLng(35.3, -116.4), originalEvent: {} });
    assert.deepEqual(s.labels(), ['2.00 km · 000° (0 mils)'], 'an ended path stays as it is');
    s.click(destination(a, 90, 500));
    assert.deepEqual(s.labels(), [], 'a new path has one point');
  });

  it('Backspace removes the last point; Esc clears and turns it off', async () => {
    const s = await setup();
    s.button.click();
    const a = { lat: 35.2, lng: -116.5 };
    s.click(a); s.click(destination(a, 90, 1000)); s.click(destination(a, 90, 2500));
    assert.equal(s.labels().length, 3);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    assert.deepEqual(s.labels(), ['1.00 km · 090° (1600 mils)']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.deepEqual(s.labels(), []);
    assert.equal(s.tool.isActive(), false);
    assert.equal(s.button.textContent, 'Measure');
    assert.equal(s.map.doubleClickZoom.enabled(), true);
  });

  it('gives way to picking and drawing, and stops them when it starts', async () => {
    const s = await setup();
    s.button.click();
    s.picker.request(() => {});
    assert.equal(s.tool.isActive(), false);
    s.button.click();
    assert.equal(s.picker.isActive(), false);
    s.drawer.request({ shape: 'line' }, () => {});
    assert.equal(s.tool.isActive(), false);
    s.button.click();
    assert.equal(s.drawer.isActive(), false);
  });

  it('keeps the last leg as a mobility corridor in the selected COA, sized by its width (D87)', async () => {
    const s = await setup();
    const keep = s.control.querySelector('[data-measure-keep]');
    s.button.click();
    assert.equal(keep.disabled, true, 'nothing measured yet');
    const a = { lat: 35.2, lng: -116.5 };
    const b = destination(a, 90, 2700);
    s.click(a); s.click(b);
    assert.equal(keep.disabled, false);
    assert.equal(keep.textContent, 'Add as mobility corridor (battalion)');
    keep.click();
    await waitFor(async () => (await s.stored()).graphics.length === 1);
    const g = (await s.stored()).graphics[0];
    assert.equal(g.kind, 'mobilityCorridor');
    assert.equal(g.side, 'neutral');
    assert.ok(Math.abs(g.points[0].lat - a.lat) < 1e-9 && Math.abs(g.points[1].lng - b.lng) < 1e-9);
    await waitFor(() => s.control.querySelector('[data-measure-note]').textContent === 'Added: 2.70 km, battalion.');
    assert.deepEqual(s.labels(), [], 'the measurement is cleared; measuring goes on');
    assert.equal(s.tool.isActive(), true);
    s.selection.set(null);
    s.click(a); s.click(b);
    assert.equal(keep.disabled, true, 'no COA or layer selected');
  });

  it('lets a click through an area, a line and a label while measuring', async () => {
    const s = await setup();
    const area = L.polygon([[35.1, -116.6], [35.3, -116.6], [35.3, -116.4], [35.1, -116.4]], { interactive: true, bubblingMouseEvents: false }).addTo(s.map);
    area.bindTooltip('Frontier Defense Zone', { permanent: true, interactive: true });
    const line = L.polyline([[35.1, -116.6], [35.3, -116.4]], { interactive: true, bubblingMouseEvents: false }).addTo(s.map);
    const parts = () => [area.getElement(), line.getElement(), area.getTooltip().getElement()].map((e) => getComputedStyle(e).pointerEvents);
    assert.ok(parts().every((v) => v !== 'none'), 'they take clicks until measuring starts');
    s.button.click();
    assert.deepEqual(parts(), ['none', 'none', 'none']);
    s.button.click();
    assert.ok(parts().every((v) => v !== 'none'), 'and again once it stops');
  });

  it('lets a click through a unit while measuring', async () => {
    const s = await setup();
    const icon = s.container.querySelector('.leaflet-marker-icon:not(.measure-label)');
    assert.notEqual(getComputedStyle(icon).pointerEvents, 'none');
    s.button.click();
    assert.equal(getComputedStyle(icon).pointerEvents, 'none');
  });
});
