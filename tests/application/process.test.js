// Gaps and the process at the boundary (D75).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../support/app-harness.js';

describe('gaps and the process', () => {
  it('sets the gaps as one revision; the process counts them and names what is next', async () => {
    const h = createHarness();
    assert.deepEqual(okValue(await h.query('gaps.get')).rows, []);
    assert.equal(okValue(await h.query('process.get')).next.key, 'ao');
    const set = okValue(await h.dispatch('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', status: 'RFI' }, { gap: 'NAI grids', assumption: 'NU/NV', status: 'decided' }] }));
    assert.equal(set.revision, 1);
    assert.equal(h.events.filter((e) => e.type === 'gaps.updated').length, 1);
    assert.deepEqual(okValue(await h.query('gaps.get')).counts, { total: 2, open: 1 });
    const p = okValue(await h.query('process.get'));
    assert.equal(p.steps[0].items.find((i) => i.key === 'gaps').detail, '1 open of 2');
    assert.equal((await h.dispatch('gaps.set', { expectedRevision: 0, rows: [] })).payload.error.code, 'CONFLICT');
    assert.deepEqual((await h.dispatch('gaps.set', { expectedRevision: 1, rows: [{ why: 'x' }] })).payload.error.details.problems.map((q) => q.field), ['rows[0].gap']);
  });
  it('the gaps go with the project file', async () => {
    const h = createHarness();
    okValue(await h.dispatch('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', status: 'RFI' }] }));
    const doc = okValue(await h.query('project.export'));
    assert.deepEqual(doc.gaps.map((g) => [g.gap, g.status]), [['No times', 'RFI']]);
    const project = okValue(await h.dispatch('project.import', { document: doc }));
    const h2 = createHarness({ documentRepository: h.ports.documentRepository, projectId: project.id });
    assert.deepEqual(okValue(await h2.query('gaps.get')).rows.map((g) => g.gap), ['No times']);
    assert.equal((await h.dispatch('project.import', { document: { ...doc, gaps: [{ id: 'g', why: 'x' }] } })).payload.error.code, 'IMPORT_INVALID');
  });
});
