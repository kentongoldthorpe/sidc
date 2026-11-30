// Epic 8: point graphics (checkpoints, decision points, key terrain…) and NAI / TAI areas, kept,
// drawn and exported like every other graphic.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';
import { graphicText, shapeOf } from '../../src/domain/graphic.js';
import { coaToGeoJson, geoJsonToCoa } from '../../src/adapters/persistence/geojson-coa.js';
import { coaFeatures } from '../../src/adapters/exchange/features.js';
import { cotEvents } from '../../src/adapters/exchange/cot.js';
import { writeNvg } from '../../src/adapters/exchange/nvg.js';
import { layoutSlide } from '../../src/adapters/export/slide-layout.js';
import { overlayHtml } from '../../src/adapters/export/overlay.js';
import { readImportFile } from '../../src/adapters/files/import-file.js';

async function coaWithPoints() {
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  const cp = okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: 1, kind: 'checkpoint', label: '1', points: [{ mgrs: '18S UJ 2348 0648' }] }));
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: 2, kind: 'nai', label: '3', points: [{ lat: 38.88, lng: -77.05 }, { lat: 38.88, lng: -77.0 }, { lat: 38.9, lng: -77.0 }] }));
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: 3, kind: 'keyTerrain', side: 'neutral', label: 'HILL 402', points: [{ lat: 38.9, lng: -77.02 }] }));
  return { h, coa: okValue(await h.query('coa.get', { coaId: coa.id })), cp };
}

describe('point graphics and NAI / TAI', () => {
  it('a point has exactly one position and no annotation; its text is its code and name', async () => {
    const { h, coa, cp } = await coaWithPoints();
    assert.deepEqual(coa.graphics.map((g) => [g.kind, shapeOf(g.kind), graphicText(g)]), [['checkpoint', 'point', 'CP 1'], ['nai', 'area', 'NAI 3'], ['keyTerrain', 'point', 'KT HILL 402']]);
    const e = errorOf(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: coa.revision, kind: 'decisionPoint', points: [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }] }), 'VALIDATION_FAILED');
    assert.match(e.details.problems[0].reason, /one point/);
    errorOf(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: coa.revision, kind: 'decisionPoint', annotation: 'x', points: [{ lat: 1, lng: 1 }] }), 'VALIDATION_FAILED');
    // Moved, and not turned into another shape.
    okValue(await h.dispatch('graphic.update', { coaId: coa.id, graphicId: cp.graphic.id, expectedRevision: coa.revision, kind: 'decisionPoint', points: [{ lat: 38.95, lng: -77 }] }));
    errorOf(await h.dispatch('graphic.update', { coaId: coa.id, graphicId: cp.graphic.id, expectedRevision: coa.revision + 1, kind: 'phaseLine' }), 'VALIDATION_FAILED');
  });

  it('is stored and read back as a GeoJSON Point, and exported to GeoJSON, KML, NVG and TAK', async () => {
    const { coa } = await coaWithPoints();
    const back = geoJsonToCoa(JSON.parse(JSON.stringify(coaToGeoJson(coa))));
    assert.deepEqual(back.value.graphics, coa.graphics);
    const points = coaFeatures([coa]).filter((f) => f.properties.layer === 'graphic' && f.geometry.type === 'Point');
    assert.deepEqual(points.map((f) => f.properties.kind), ['checkpoint', 'keyTerrain']);
    const header = { classification: 'UNCLASSIFIED', exportedAt: '2026-11-30T10:00:00Z' };
    const cot = cotEvents([coa], { header });
    assert.match(cot.find((e) => e.name === '1').xml, /type="b-m-p-c-cp"/);
    assert.match(cot.find((e) => e.name === 'HILL 402').xml, /type="b-m-p-s-p-i"/);
    const nvg = writeNvg(coaFeatures([coa]), { header });
    assert.match(nvg, /<point x="-77\.02" y="38\.9" uri="[^"]+" label="HILL 402" style="stroke:#00882e;stroke-width:2;fill:#00882e;fill-opacity:0\.3">/, 'no unit symbol code; its kind in the data');
  });

  it('is drawn on slides and overlays with its code, and read from CSV by worksheet code', async () => {
    const { coa } = await coaWithPoints();
    const slide = layoutSlide({ coa, frame: { aspect: '16:9', center: { lat: 38.9, lng: -77.02 }, width: 0.2 }, marking: { text: 'UNCLASSIFIED', color: '#007a33' }, dtg: '301000ZNOV26', symbols: [] });
    const texts = slide.items.filter((i) => i.role === 'graphic-label').map((i) => i.text);
    assert.ok(texts.includes('CP 1') && texts.includes('KT HILL 402'), texts.join());
    const html = overlayHtml({ coa, header: { classification: 'UNCLASSIFIED' } });
    assert.match(html, /<circle class="graphic"[^>]*\/><text class="label"[^>]*>CP 1</);
    const csv = readImportFile('coa,label,kind,side,points\nCOA 1,5,DP,F,18S UJ 2348 0648\nCOA 1,1,NAI,H,18S UJ 2300 0600; 18S UJ 2400 0600; 18S UJ 2400 0700\n');
    assert.ok(csv.ok, JSON.stringify(csv.error));
    assert.deepEqual(csv.value.document.coas[0].graphics.map((g) => [g.kind, g.points.length]), [['decisionPoint', 1], ['nai', 3]]);
  });
});
