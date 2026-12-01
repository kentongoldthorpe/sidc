// The event matrix at the boundary (D69): set and get, checked against what is drawn, and carried by the project file.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../support/app-harness.js';

describe('event matrix', () => {
  it('is empty at first; rows are set as one revision and checked against the NAIs and DPs drawn', async () => {
    const h = createHarness();
    assert.deepEqual(okValue(await h.query('event-matrix.get')).rows, []);
    const layer = okValue(await h.dispatch('coa.create', { name: 'EVENT TEMP', layer: { slides: true } }));
    const tri = [{ mgrs: '18S UJ 2300 0600' }, { mgrs: '18S UJ 2400 0600' }, { mgrs: '18S UJ 2400 0700' }];
    okValue(await h.dispatch('graphic.add', { coaId: layer.id, expectedRevision: 1, kind: 'nai', label: '1', points: tri }));
    okValue(await h.dispatch('graphic.add', { coaId: layer.id, expectedRevision: 2, kind: 'nai', label: '2', points: tri }));
    const set = okValue(await h.dispatch('event-matrix.set', { expectedRevision: 0, rows: [{ nai: 'NAI 1', indicator: 'Obstacle belts', earliest: 'H-48', coa: 'Area defense', dp: 'DP 1' }, { nai: 'NAI 5', indicator: 'Bridging' }] }));
    assert.equal(set.revision, 1);
    assert.deepEqual(h.events.filter((e) => e.type === 'event-matrix.updated').length, 1);
    const got = okValue(await h.query('event-matrix.get'));
    assert.deepEqual([got.checks.unknownNais, got.checks.emptyNais, got.checks.unknownDps], [['NAI 5'], ['2'], ['DP 1']]);
    const stale = await h.dispatch('event-matrix.set', { expectedRevision: 0, rows: [] });
    assert.equal(stale.payload.error.code, 'CONFLICT');
    const bad = await h.dispatch('event-matrix.set', { expectedRevision: 1, rows: [{ nai: '1' }] });
    assert.deepEqual(bad.payload.error.details.problems.map((p) => p.field), ['rows[0].indicator']);
  });

  it('goes with the project file', async () => {
    const h = createHarness();
    okValue(await h.dispatch('event-matrix.set', { expectedRevision: 0, rows: [{ nai: '1', indicator: 'Recon forward', latest: 'H+2' }] }));
    const doc = okValue(await h.query('project.export'));
    assert.deepEqual(doc.eventMatrix.map((r) => [r.nai, r.latest]), [['1', 'H+2']]);
    const project = okValue(await h.dispatch('project.import', { document: doc }));
    const h2 = createHarness({ documentRepository: h.ports.documentRepository, projectId: project.id });
    assert.deepEqual(okValue(await h2.query('event-matrix.get')).rows.map((r) => r.indicator), ['Recon forward']);
  });
});
