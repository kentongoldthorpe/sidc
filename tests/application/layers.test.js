// Epic 8 (D52): layers, the project's own graphics (an event template, obstacles), drawn under every COA.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';
import { coaToGeoJson, geoJsonToCoa } from '../../src/adapters/persistence/geojson-coa.js';

describe('layers', () => {
  it('a layer is a COA document marked layer: drawn with the same commands, listed as a layer, kept everywhere', async () => {
    const h = createHarness();
    const layer = okValue(await h.dispatch('coa.create', { name: 'EVENT TEMP', layer: { slides: true } }));
    assert.deepEqual(layer.layer, { slides: true });
    okValue(await h.dispatch('graphic.add', { coaId: layer.id, expectedRevision: 1, kind: 'nai', label: '1', points: [{ lat: 38.88, lng: -77.05 }, { lat: 38.88, lng: -77 }, { lat: 38.9, lng: -77 }] }));
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    const list = okValue(await h.query('coa.list'));
    assert.deepEqual(list.map((c) => [c.name, c.layer ?? null]).sort(), [['COA 1', null], ['EVENT TEMP', { slides: true }]]);
    // Off slides, then a COA again, then a layer again.
    let r = okValue(await h.dispatch('coa.update', { coaId: layer.id, expectedRevision: 2, layer: { slides: false } }));
    assert.deepEqual(r.layer, { slides: false });
    r = okValue(await h.dispatch('coa.update', { coaId: layer.id, expectedRevision: 3, layer: null }));
    assert.equal('layer' in r, false);
    errorOf(await h.dispatch('coa.create', { name: 'X', layer: { slides: 'yes' } }), 'VALIDATION_FAILED');
    // Kept by storage, the project file, duplication and undo (restore).
    const saved = okValue(await h.dispatch('coa.update', { coaId: layer.id, expectedRevision: 4, layer: { slides: false } }));
    assert.deepEqual(geoJsonToCoa(JSON.parse(JSON.stringify(coaToGeoJson(saved)))).value.layer, { slides: false });
    const file = okValue(await h.query('project.export'));
    const other = createHarness();
    const p = okValue(await other.dispatch('project.import', { document: file }));
    const inP = createHarness({ documentRepository: other.ports.documentRepository, projectId: p.id });
    assert.deepEqual(okValue(await inP.query('coa.get', { coaId: layer.id })).layer, { slides: false });
    const copy = okValue(await h.dispatch('coa.duplicate', { coaId: layer.id }));
    assert.deepEqual(copy.layer, { slides: false });
    const restored = okValue(await h.dispatch('coa.restore', { coaId: layer.id, expectedRevision: 5, content: { name: 'EVENT TEMP', description: '', symbols: [], graphics: [] } }));
    assert.deepEqual(restored.layer, { slides: false });
  });
});
