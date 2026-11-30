// Epic 7 S-2: known versions (snapshots) and sync packages between copies of a COA.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue, errorOf } from '../support/app-harness.js';
import { InMemoryDocumentRepository } from '../../src/adapters/persistence/in-memory-document-repository.js';
import { treeHashes } from '../../src/domain/coa-tree.js';
import { contentOf } from '../../src/application/commands/sync-commands.js';

const INF = '10031000001211000000';

/** Two copies: A builds a COA and shares the project file; B imports it. */
async function twoCopies() {
  const a = createHarness();
  const coa = okValue(await a.dispatch('coa.create', { name: 'COA 1' }));
  let rev = 1;
  const add = async (fields) => { okValue(await a.dispatch('symbol.add', { coaId: coa.id, expectedRevision: rev, ...fields })); rev += 1; };
  await add({ sidc: INF, position: { lat: 34.0, lng: -77.0 }, label: '1 MRC' });
  await add({ sidc: INF, position: { lat: 34.1, lng: -77.1 }, label: '2 MRC' });
  okValue(await a.dispatch('graphic.add', { coaId: coa.id, expectedRevision: rev, kind: 'phaseLine', label: 'PL GOLD', points: [{ lat: 34, lng: -77 }, { lat: 34, lng: -76.9 }] }));
  const file = okValue(await a.query('project.export'));
  okValue(await a.dispatch('sync.mark-shared', { coaIds: [coa.id] })); // the UI does this on project export

  const repo = new InMemoryDocumentRepository();
  const project = okValue(await createHarness({ documentRepository: repo }).dispatch('project.import', { document: file }));
  const b = createHarness({ documentRepository: repo, projectId: project.id });
  const get = async (h) => okValue(await h.query('coa.get', { coaId: coa.id }));
  const unit = async (h, label) => (await get(h)).symbols.find((s) => s.label === label);
  return { a, b, coaId: coa.id, get, unit };
}

describe('sync: known versions', () => {
  it('a project import and sync.mark-shared both record a shared version; sync.status lists them', async () => {
    const s = await twoCopies();
    const [sa, sb] = [okValue(await s.a.query('sync.status', { coaId: s.coaId })), okValue(await s.b.query('sync.status', { coaId: s.coaId }))];
    assert.equal(sa.root, sb.root, 'both copies hold the same version');
    assert.equal(sa.root, treeHashes(contentOf(await s.get(s.a))).root);
    assert.deepEqual(sa.versions.map((v) => [v.origin, v.current]), [['shared', true]]);
    assert.deepEqual(sb.versions.map((v) => [v.origin, v.current]), [['shared', true]]);
    errorOf(await s.a.query('sync.status', { coaId: 'nope' }), 'NOT_FOUND');
    errorOf(await s.a.dispatch('sync.mark-shared', { coaIds: 'x' }), 'VALIDATION_FAILED');
  });
});

describe('sync: packages', () => {
  it('a change in A travels as a small delta and applies in B as one revision with a transfer record', async () => {
    const s = await twoCopies();
    const u = await s.unit(s.a, '2 MRC');
    const before = await s.get(s.a);
    okValue(await s.a.dispatch('symbol.move', { coaId: s.coaId, symbolId: u.id, expectedRevision: before.revision, position: { lat: 34.2, lng: -77.2 } }));
    const pkg = okValue(await s.a.dispatch('sync.pack', { coaId: s.coaId }));
    assert.equal(pkg.format, 'coa-builder/sync');
    assert.equal(pkg.base, treeHashes(contentOf(before)).root);
    assert.equal(pkg.changes.length, 1);
    assert.equal(pkg.meta, null);
    assert.deepEqual(Object.keys(pkg.changes[0].fields), ['position'], 'only the moved field travels');
    assert.ok(JSON.stringify(pkg.changes).length < 160, JSON.stringify(pkg.changes));

    const preview = okValue(await s.b.query('sync.preview', { package: pkg }));
    assert.deepEqual([preview.baseKnown, preview.upToDate, preview.conflicts.length], [true, false, 0]);
    assert.deepEqual(preview.applied.map((x) => [x.action, x.name, x.fields]), [['change', '2 MRC', ['position']]]);
    const bBefore = await s.get(s.b);
    assert.equal(bBefore.revision, 1, 'a preview saves nothing');

    s.b.takeEvents();
    const { coa } = okValue(await s.b.dispatch('sync.apply', { package: pkg, expectedRevision: bBefore.revision, transfer: { file: 'coa1.sync.json', enteredBy: 'SGT A' } }));
    assert.deepEqual((await s.unit(s.b, '2 MRC')).position, { lat: 34.2, lng: -77.2 });
    assert.equal(coa.revision, 2);
    assert.deepEqual([coa.transfers.at(-1).kind, coa.transfers.at(-1).changed, coa.transfers.at(-1).file], ['sync', 1, 'coa1.sync.json']);
    assert.equal(treeHashes(contentOf(coa)).root, pkg.head, 'B now holds exactly A\'s version');
    assert.deepEqual(s.b.takeEvents().map((e) => e.type), ['coa.changes-applied']);
    const status = okValue(await s.b.query('sync.status', { coaId: s.coaId }));
    assert.deepEqual(status.versions.map((v) => [v.origin, v.current]), [['shared', false], ['received', true]], 'B now holds what A sent: known to both');

    // Applying it again changes nothing.
    const again = okValue(await s.b.dispatch('sync.apply', { package: pkg, expectedRevision: 2 }));
    assert.equal(again.coa.revision, 2);
    assert.equal(again.summary.upToDate, true);
  });

  it('changes on both sides merge field by field; a clash is a conflict kept as mine unless resolved theirs', async () => {
    const s = await twoCopies();
    const one = await s.unit(s.a, '1 MRC');
    const two = await s.unit(s.a, '2 MRC');
    // A moves 1 MRC and renames 2 MRC; B moves 2 MRC and renames 1 MRC differently.
    let ra = (await s.get(s.a)).revision;
    okValue(await s.a.dispatch('symbol.move', { coaId: s.coaId, symbolId: one.id, expectedRevision: ra++, position: { lat: 34.05, lng: -77.05 } }));
    okValue(await s.a.dispatch('symbol.update', { coaId: s.coaId, symbolId: two.id, expectedRevision: ra++, label: '2 MRC (A)' }));
    okValue(await s.a.dispatch('symbol.update', { coaId: s.coaId, symbolId: one.id, expectedRevision: ra++, label: '1 MRC (A)' }));
    let rb = 1;
    okValue(await s.b.dispatch('symbol.move', { coaId: s.coaId, symbolId: two.id, expectedRevision: rb++, position: { lat: 34.15, lng: -77.15 } }));
    okValue(await s.b.dispatch('symbol.update', { coaId: s.coaId, symbolId: one.id, expectedRevision: rb++, label: '1 MRC (B)' }));

    const pkg = okValue(await s.a.dispatch('sync.pack', { coaId: s.coaId }));
    const preview = okValue(await s.b.query('sync.preview', { package: pkg }));
    assert.deepEqual(preview.conflicts.map((c) => [c.key, c.mine, c.theirs, c.resolved]), [[`unit:${one.id}:label`, '1 MRC (B)', '1 MRC (A)', 'mine']]);

    errorOf(await s.b.dispatch('sync.apply', { package: pkg, expectedRevision: 1 }), 'CONFLICT');
    errorOf(await s.b.dispatch('sync.apply', { package: pkg, expectedRevision: rb, resolutions: { x: 'both' } }), 'VALIDATION_FAILED');
    const { coa } = okValue(await s.b.dispatch('sync.apply', { package: pkg, expectedRevision: rb, resolutions: { [`unit:${one.id}:label`]: 'theirs' } }));
    const by = (id) => coa.symbols.find((x) => x.id === id);
    assert.deepEqual([by(one.id).label, by(one.id).position], ['1 MRC (A)', { lat: 34.05, lng: -77.05 }]);
    assert.deepEqual([by(two.id).label, by(two.id).position], ['2 MRC (A)', { lat: 34.15, lng: -77.15 }], 'both sides\' changes kept');
    assert.equal(coa.transfers.at(-1).conflicts, 1);

    // B packs back: its base is A's version it received, so A gets only B's move.
    const back = okValue(await s.b.dispatch('sync.pack', { coaId: s.coaId }));
    assert.equal(back.base, pkg.head);
    const previewA = okValue(await s.a.query('sync.preview', { package: back }));
    assert.deepEqual([previewA.baseKnown, previewA.conflicts.length], [true, 0]);
    assert.deepEqual(previewA.applied.map((x) => [x.name, x.fields]), [['2 MRC (A)', ['position']]]);
    const { coa: merged } = okValue(await s.a.dispatch('sync.apply', { package: back, expectedRevision: ra }));
    assert.equal(treeHashes(contentOf(merged)).root, treeHashes(contentOf(coa)).root, 'the copies agree');

    // A project file with transfer records imports again, keeping them (it did not before Epic 7).
    const file = okValue(await s.a.query('project.export'));
    const again = createHarness();
    const p = okValue(await again.dispatch('project.import', { document: file }));
    const reopened = createHarness({ documentRepository: again.ports.documentRepository, projectId: p.id });
    assert.deepEqual(okValue(await reopened.query('coa.get', { coaId: s.coaId })).transfers.map((t) => t.kind), ['sync']);
    errorOf(await again.dispatch('project.import', { document: { ...file, coas: [{ ...file.coas[0], transfers: 'x' }] } }), 'IMPORT_INVALID');
  });

  it('a removal travels; a full package (base null) creates the COA in a project that does not have it', async () => {
    const s = await twoCopies();
    const two = await s.unit(s.a, '2 MRC');
    okValue(await s.a.dispatch('symbol.remove', { coaId: s.coaId, symbolId: two.id, expectedRevision: (await s.get(s.a)).revision }));
    const pkg = okValue(await s.a.dispatch('sync.pack', { coaId: s.coaId }));
    const preview = okValue(await s.b.query('sync.preview', { package: pkg }));
    assert.deepEqual(preview.applied.map((x) => [x.action, x.name]), [['remove', '2 MRC']]);

    const elsewhere = createHarness();
    errorOf(await elsewhere.query('sync.preview', { package: pkg }), 'IMPORT_INVALID'); // only changes, to a COA it does not have
    const full = okValue(await s.a.dispatch('sync.pack', { coaId: s.coaId, base: null }));
    assert.equal(full.base, null);
    const { coa } = okValue(await elsewhere.dispatch('sync.apply', { package: full }));
    assert.deepEqual([coa.id, coa.name, coa.symbols.length, coa.graphics.length], [s.coaId, 'COA 1', 1, 1]);
    assert.equal(treeHashes(contentOf(coa)).root, full.head);
  });

  it('rejects what is not a sync package, newer versions, unknown bases and bad items', async () => {
    const s = await twoCopies();
    errorOf(await s.b.query('sync.preview', { package: { format: 'x' } }), 'IMPORT_INVALID');
    const pkg = okValue(await s.a.dispatch('sync.pack', { coaId: s.coaId }));
    errorOf(await s.b.query('sync.preview', { package: { ...pkg, version: 9 } }), 'UNSUPPORTED_VERSION');
    errorOf(await s.a.dispatch('sync.pack', { coaId: s.coaId, base: 'ffffffffffffffff' }), 'VALIDATION_FAILED');
    const bad = { ...pkg, changes: [{ kind: 'unit', id: 'u-x', theirs: { id: 'u-x', sidc: 'nope', position: { lat: 0, lng: 0 }, label: '', modifiers: {} } }] };
    let e = errorOf(await s.b.query('sync.preview', { package: bad }), 'IMPORT_INVALID');
    assert.deepEqual(e.details.problems.map((p) => p.field), ['package.changes[0].theirs.sidc']);
    // A changed field is checked in the item it changes.
    const unitId = (await s.unit(s.b, '1 MRC')).id;
    const was = (await import('../../src/domain/coa-tree.js')).nodeHash(await s.unit(s.b, '1 MRC'));
    const badChange = { ...pkg, changes: [{ kind: 'unit', id: unitId, was, fields: { position: { base: { lat: 34, lng: -77 }, theirs: { lat: 95, lng: -77 } } } }, { kind: 'line', id: 'x' }] };
    e = errorOf(await s.b.query('sync.preview', { package: badChange }), 'IMPORT_INVALID');
    assert.deepEqual(e.details.problems.map((p) => p.field), ['package.changes[1]']);
    e = errorOf(await s.b.query('sync.preview', { package: { ...badChange, changes: badChange.changes.slice(0, 1) } }), 'IMPORT_INVALID');
    assert.match(e.details.problems[0].field, /^package\.changes\[0\]\.position/);
  });

  it('a project file carries the known versions, so sync carries on after it is opened again', async () => {
    const s = await twoCopies();
    const two = await s.unit(s.a, '2 MRC');
    okValue(await s.a.dispatch('symbol.move', { coaId: s.coaId, symbolId: two.id, expectedRevision: (await s.get(s.a)).revision, position: { lat: 34.3, lng: -77.3 } }));
    const file = okValue(await s.a.query('project.export'));
    assert.deepEqual(file.knownVersions.map((k) => [k.coaId, k.snapshots.map((v) => v.origin)]), [[s.coaId, ['shared']]]);
    // A's work, opened again elsewhere (a workbook, another browser): the package is still only the move.
    const reopened = createHarness();
    const p = okValue(await reopened.dispatch('project.import', { document: file }));
    const again = createHarness({ documentRepository: reopened.ports.documentRepository, projectId: p.id });
    const pkg = okValue(await again.dispatch('sync.pack', { coaId: s.coaId }));
    assert.deepEqual([pkg.changes.length, Object.keys(pkg.changes[0].fields)], [1, ['position']]);
    assert.deepEqual(okValue(await s.b.query('sync.preview', { package: pkg })).applied.map((x) => x.name), ['2 MRC']);
    const bad = { ...file, knownVersions: [{ coaId: 'nope', snapshots: [] }, { coaId: s.coaId, snapshots: [{ root: 'x', at: 'now', origin: 'shared', content: {} }] }] };
    assert.deepEqual(errorOf(await createHarness().dispatch('project.import', { document: bad }), 'IMPORT_INVALID').details.problems.map((q) => q.field), ['knownVersions[0]', 'knownVersions[1].snapshots[0]']);
  });
});
