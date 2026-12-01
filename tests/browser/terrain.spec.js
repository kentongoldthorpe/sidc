// Terrain (D71): an elevation file read for an area, its slope classes shown, and the draft MCOO layer.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox } from './app-fixture.js';
import { mountTerrainView, MCOO_LAYER } from '../../src/adapters/ui/views/terrain-view.js';

const L = window.L;
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

/** A little-endian, uncompressed, one-strip float GeoTIFF of 30 m posts: a steep-sided hill on flat ground. */
function hillTiff(n = 120) {
  const d = 30 / 111320;
  const data = new Float32Array(n * n);
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) { const m = Math.hypot(c - n / 2, r - n / 2) * 30; data[r * n + c] = m < 450 ? 450 * 0.35 + (450 - m) * 0.6 : m < 900 ? (900 - m) * 0.35 : 0; }
  const tags = [[256, 3, 1, n], [257, 3, 1, n], [258, 3, 1, 32], [259, 3, 1, 1], [273, 4, 1, 0], [277, 3, 1, 1], [278, 3, 1, n], [279, 4, 1, n * n * 4], [339, 3, 1, 3], [33550, 12, 3, [d, d, 0]], [33922, 12, 6, [0, 0, 0, 10, 0 + n * d, 0]]];
  const ifdAt = 8; const extraAt = ifdAt + 2 + tags.length * 12 + 4; const dataAt = extraAt + 9 * 8;
  const bytes = new Uint8Array(dataAt + n * n * 4);
  const v = new DataView(bytes.buffer);
  bytes[0] = 73; bytes[1] = 73; v.setUint16(2, 42, true); v.setUint32(4, ifdAt, true); v.setUint16(ifdAt, tags.length, true);
  let extra = extraAt;
  tags.forEach(([tag, type, count, value], i) => {
    const at = ifdAt + 2 + i * 12;
    v.setUint16(at, tag, true); v.setUint16(at + 2, type, true); v.setUint32(at + 4, count, true);
    if (type === 12) { v.setUint32(at + 8, extra, true); for (const x of value) { v.setFloat64(extra, x, true); extra += 8; } }
    else if (type === 3) v.setUint16(at + 8, value, true);
    else v.setUint32(at + 8, tag === 273 ? dataAt : value, true);
  });
  for (let i = 0; i < data.length; i += 1) v.setFloat32(dataAt + i * 4, data[i], true);
  return bytes;
}

describe('terrain', () => {
  it('reads an elevation file, shows the slope classes, and drafts the MCOO layer; a second draft replaces the first and keeps your own areas', async () => {
    const { client } = createTestApp();
    const host = sandbox();
    const mapEl = document.createElement('div'); mapEl.style.cssText = 'width: 600px; height: 400px;';
    const panel = document.createElement('div');
    host.append(panel, mapEl);
    const map = L.map(mapEl, { zoomAnimation: false, fadeAnimation: false }).setView([0.016, 10.016], 13);
    let n = 0;
    const view = mountTerrainView({ client, root: panel, L, map, aoStore: { get: () => null }, newId: () => `gfx-t${++n}` });
    cleanups.push(() => { view.destroy(); map.remove(); host.remove(); });
    const data = new DataTransfer();
    data.items.add(new File([hillTiff()], 'hill.tif', { type: 'image/tiff' }));
    const input = panel.querySelector('input[type="file"]');
    input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => /unrestricted/.test(panel.querySelector('[data-terrain-stats]').textContent), { timeout: 4000 });
    assert.match(panel.querySelector('[data-terrain-stats]').textContent, /1 restricted and 1 severely restricted areas/);
    assert.ok(mapEl.querySelector('img.terrain-overlay'), 'the slope classes are over the map');
    assert.equal(panel.querySelector('[name="terrain-north"]').value !== '', true, 'the area the file covers is filled in');
    panel.querySelector('[data-draft-mcoo]').click();
    await waitFor(() => /Drafted 2 areas into the layer MCOO/.test(panel.querySelector('[data-terrain-status]').textContent), { timeout: 4000 });
    const layer = (await client.ask('coa.list')).value.find((c) => c.name === MCOO_LAYER);
    let coa = (await client.ask('coa.get', { coaId: layer.id })).value;
    assert.deepEqual(coa.graphics.map((g) => [g.label, g.color]), [['', '#2e7d32'], ['', '#8a4b08']], 'no labels: the colours and the legend say what they are');
    await waitFor(() => mapEl.querySelector('.terrain-legend'));
    assert.match(mapEl.querySelector('.terrain-legend').textContent, /Restricted \(slope 30 to 45 %\)Severely restricted \(slope over 45 %\)/);
    assert.ok(coa.layer && coa.graphics[0].points.length >= 8);
    // Your own area in the layer stays when the draft is made again with other slopes.
    await client.send('graphic.add', { coaId: coa.id, expectedRevision: coa.revision, kind: 'area', label: 'WADI', points: coa.graphics[1].points.slice(0, 3) });
    const severe = panel.querySelector('[name="terrain-severe"]');
    severe.value = '70'; severe.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => /0 severely restricted areas/.test(panel.querySelector('[data-terrain-stats]').textContent), { timeout: 4000 });
    panel.querySelector('[data-draft-mcoo]').click();
    await waitFor(() => /1 of your own kept/.test(panel.querySelector('[data-terrain-status]').textContent), { timeout: 4000 });
    coa = (await client.ask('coa.get', { coaId: layer.id })).value;
    assert.deepEqual(coa.graphics.map((g) => g.label).sort(), ['', 'WADI']);
  });
});
