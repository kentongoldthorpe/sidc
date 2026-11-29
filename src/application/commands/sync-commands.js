// Synchronising copies of a COA (Epic 7 S-2, D49; docs/SYNC.md). Copies share ids (a project file
// carries them), and each copy keeps a few known versions (snapshots) of each COA: shared (in a project
// file, either way), sent (in a package), received (reconstructed from a package) and merged.
//
//   sync.mark-shared { coaIds }                 command: these COAs, as they are, are known to the others
//   sync.status { coaId }                       query: the tree root and the known versions
//   sync.pack { coaId, base? }                  command: a package of what changed since a known version
//   sync.preview { package, coaId? }            query: what applying it would do, and its conflicts
//   sync.apply { package, coaId?, expectedRevision?, resolutions?, transfer? }
//                                               command: merge it in, as one revision (or create the COA)
import { defineMessage, checkId, validationFailed, staleRevision } from '../message-definition.js';
import { treeHashes, changesSince, mergeThreeWay, applyDelta } from '../../domain/coa-tree.js';
import { coaFingerprint, parseTransfer, MAX_TRANSFERS } from '../../domain/coa-changes.js';
import { parseCoaContent } from '../../domain/coa.js';
import { headerFor } from '../queries/export-header.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';
import { isObject } from '../../shared/values.js';
import { deepFreeze } from '../../shared/freeze.js';

export const SYNC_FORMAT = 'coa-builder/sync';
export const SYNC_VERSION = 1;
export const SNAPSHOTS = 'coa-snapshots';
export const MAX_SNAPSHOTS = 12;
const ORIGINS = Object.freeze(['shared', 'sent', 'received', 'merged']);

export const contentOf = ({ name, description, frame, symbols, graphics }) => ({ name, description: description ?? '', ...(frame ? { frame } : {}), symbols, graphics });
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---- known versions ----

async function loadSnapshots(documentRepository, coaId) {
  const got = await documentRepository.get(SNAPSHOTS, coaId);
  if (got.ok) return ok(got.value);
  if (got.error.code === 'NOT_FOUND') return ok({ id: coaId, revision: 0, snapshots: [] });
  return got;
}

/** Remember a version of a COA (most recent last; a version already known moves to the end, keeping that the others know it). */
export async function rememberVersion(documentRepository, coaId, content, origin, now) {
  const loaded = await loadSnapshots(documentRepository, coaId);
  if (!loaded.ok) return loaded;
  const doc = loaded.value;
  const root = treeHashes(content).root;
  const others = doc.snapshots.filter((s) => s.root !== root);
  // A version the others know stays known: merging to exactly what was received is still theirs too.
  const before = doc.snapshots.find((s) => s.root === root);
  const kept = origin === 'merged' && before && before.origin !== 'merged' ? before.origin : origin;
  const snapshots = [...others, { root, at: now, origin: kept, content: plain(content) }].slice(-MAX_SNAPSHOTS);
  const saved = await documentRepository.save(SNAPSHOTS, { id: coaId, revision: doc.revision + 1, snapshots }, { expectedRevision: doc.revision });
  return saved.ok ? ok(root) : saved;
}

// ---- packages ----

/** Check a sync package's shape, and every item it adds by the same rules as everything else. */
export function readPackage(doc) {
  const problems = [];
  if (!isObject(doc) || doc.format !== SYNC_FORMAT) return { problems: [{ field: 'package', reason: `must be a ${SYNC_FORMAT} document` }] };
  if (doc.version !== SYNC_VERSION) return { unsupported: doc.version };
  if (!isObject(doc.coa) || typeof doc.coa.id !== 'string' || !doc.coa.id) problems.push({ field: 'package.coa.id', reason: 'is required' });
  if (!isRoot(doc.head)) problems.push({ field: 'package.head', reason: 'must be a version (tree root)' });
  if (doc.base !== null && !isRoot(doc.base)) problems.push({ field: 'package.base', reason: 'must be a version (tree root) or null' });
  if (doc.meta !== null && doc.meta !== undefined && (!isObject(doc.meta) || !isObject(doc.meta.theirs))) problems.push({ field: 'package.meta', reason: 'must be { base, theirs } or null' });
  if (!Array.isArray(doc.changes)) problems.push({ field: 'package.changes', reason: 'must be a list' });
  if (problems.length) return { problems };
  const added = { unit: [], line: [] };
  for (const [i, c] of doc.changes.entries()) {
    const at = `package.changes[${i}]`;
    const shape = !isObject(c) || !['unit', 'line'].includes(c.kind) || typeof c.id !== 'string' ? null
      : 'theirs' in c ? (isObject(c.theirs) && !('was' in c) && !('fields' in c) ? 'add' : null)
        : !isRoot(c.was) ? null
          : 'fields' in c ? (isObject(c.fields) && Object.values(c.fields).every((v) => isObject(v) && Object.keys(v).every((k) => k === 'base' || k === 'theirs')) ? 'change' : null)
            : 'remove';
    if (!shape) problems.push({ field: at, reason: 'must be { kind: unit | line, id, theirs } (added), { kind, id, was, fields: { field: { base?, theirs? } } } (changed) or { kind, id, was } (removed)' });
    else if (shape === 'add') added[c.kind].push([i, { ...c.theirs, id: c.id }]);
  }
  // Every item added, checked as a COA's content would be.
  const parsed = parseCoaContent({ ...(doc.meta?.theirs ?? { name: doc.coa.name ?? 'COA', description: '' }), symbols: added.unit.map(([, x]) => x), graphics: added.line.map(([, x]) => x) });
  problems.push(...parsed.problems.map((p) => ({ ...p, field: itemPath(p.field, { symbols: added.unit.map(([i]) => i), graphics: added.line.map(([i]) => i) }, '.theirs') })));
  return problems.length ? { problems } : { problems: [], value: doc };
}
const isRoot = (v) => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);

/** "content.symbols[2].sidc" → "package.changes[7].theirs.sidc", by which change each item came from. */
function itemPath(field, changeIndexOf, inner = '') {
  const m = /^content\.(symbols|graphics)\[(\d+)\](.*)$/.exec(field);
  if (!m) return field.replace(/^content/, 'package.meta.theirs');
  const i = changeIndexOf[m[1]][Number(m[2])];
  return i === undefined ? field.replace(/^content/, 'package') : `package.changes[${i}]${inner}${m[3]}`;
}

const invalidPackage = (problems) => err(ErrorCode.IMPORT_INVALID, 'The sync package has problems', { problems });
const unsupported = (found) => err(ErrorCode.UNSUPPORTED_VERSION, `Sync package version ${found} is not supported`, { found, supported: [SYNC_VERSION] });

/** Everything a preview or an apply needs. */
async function prepare({ package: raw, coaId: given, resolutions = {} }, { coaStore, documentRepository }) {
  const read = readPackage(raw);
  if (read.unsupported !== undefined) return { reply: unsupported(read.unsupported) };
  if (read.problems.length) return { reply: invalidPackage(read.problems) };
  const pkg = read.value;
  const coaId = given ?? pkg.coa.id;
  if (!isObject(resolutions) || Object.values(resolutions).some((v) => v !== 'mine' && v !== 'theirs')) return { reply: validationFailed('Invalid resolutions', [{ field: 'resolutions', reason: 'must map conflict keys to mine or theirs' }]) };
  const loaded = await coaStore.get(coaId);
  if (!loaded.ok && loaded.error.code !== 'NOT_FOUND') return { reply: loaded };
  const coa = loaded.ok ? loaded.value : null;
  const snaps = await loadSnapshots(documentRepository, coaId);
  if (!snaps.ok) return { reply: snaps };
  const baseSnap = pkg.base ? snaps.value.snapshots.find((s) => s.root === pkg.base) ?? null : null;
  if (!coa && pkg.base !== null && !baseSnap) {
    return { reply: err(ErrorCode.IMPORT_INVALID, 'This package holds only changes to a COA this project does not have', { problems: [{ field: 'package.base', reason: `the COA "${pkg.coa.name ?? coaId}" is not in this project: import the project file it came from first, or ask for a full package` }] }) };
  }
  const mine = coa ? contentOf(coa) : baseSnap ? baseSnap.content : { ...(pkg.meta?.theirs ?? { name: pkg.coa.name ?? 'COA', description: '' }), symbols: [], graphics: [] };
  const baseOf = (kind, id) => (baseSnap?.content[kind === 'unit' ? 'symbols' : 'graphics'] ?? []).find((x) => x.id === id) ?? null;
  const merged = mergeThreeWay(mine, pkg, resolutions, { baseOf });
  // The result must be a valid COA: a changed field is checked here, in its item.
  const checked = parseCoaContent(merged.content);
  if (checked.problems.length) {
    const changeOf = (list, kind) => merged.content[list].map((x) => pkg.changes.findIndex((c) => c.kind === kind && c.id === x.id)).map((i) => (i < 0 ? undefined : i));
    return { reply: invalidPackage(checked.problems.map((p) => ({ ...p, field: itemPath(p.field, { symbols: changeOf('symbols', 'unit'), graphics: changeOf('graphics', 'line') }) }))) };
  }
  const mineRoot = coa ? treeHashes(mine).root : null;
  return {
    coa, coaId, pkg, merged, mineRoot, content: checked.value,
    theirs: baseSnap || pkg.base === null ? applyDelta(baseSnap?.content ?? null, pkg) : null,
    summary: {
      coaId, name: coa?.name ?? pkg.meta?.theirs?.name ?? pkg.coa.name ?? coaId, exists: Boolean(coa), revision: coa?.revision ?? 0,
      root: mineRoot, base: pkg.base, head: pkg.head, baseKnown: pkg.base === null ? null : Boolean(baseSnap), upToDate: mineRoot === pkg.head,
      applied: merged.applied, conflicts: plain(merged.conflicts), unchanged: merged.unchanged, resultRoot: treeHashes(merged.content).root,
    },
  };
}

// ---- messages ----

export const markShared = defineMessage({
  kind: 'command', type: 'sync.mark-shared', v: 1, required: ['coaIds'],
  async handle({ payload: { coaIds }, ports: { coaStore, documentRepository, clock } }) {
    if (!Array.isArray(coaIds) || coaIds.some((id) => typeof id !== 'string')) return validationFailed('Invalid sync.mark-shared payload', [{ field: 'coaIds', reason: 'must be a list of COA ids' }]);
    const roots = {};
    for (const id of coaIds) {
      const coa = await coaStore.get(id);
      if (!coa.ok) return coa;
      const r = await rememberVersion(documentRepository, id, contentOf(coa.value), 'shared', clock.now());
      if (!r.ok) return r;
      roots[id] = r.value;
    }
    return ok({ roots });
  },
});

export const syncStatus = defineMessage({
  kind: 'query', type: 'sync.status', v: 1, required: ['coaId'],
  async handle({ payload: { coaId }, ports: { coaStore, documentRepository } }) {
    const problems = checkId('coaId', coaId);
    if (problems.length) return validationFailed('Invalid sync.status payload', problems);
    const coa = await coaStore.get(coaId);
    if (!coa.ok) return coa;
    const snaps = await loadSnapshots(documentRepository, coaId);
    if (!snaps.ok) return snaps;
    const root = treeHashes(contentOf(coa.value)).root;
    return ok({ coaId, root, versions: snaps.value.snapshots.map(({ root: r, at, origin }) => ({ root: r, at, origin, current: r === root })) });
  },
});

export const syncPack = defineMessage({
  kind: 'command', type: 'sync.pack', v: 1, required: ['coaId'], optional: ['base'],
  async handle({ payload: { coaId, base }, ports }) {
    const { coaStore, documentRepository, clock } = ports;
    const problems = [...checkId('coaId', coaId), ...(base === undefined || base === null || typeof base === 'string' ? [] : [{ field: 'base', reason: 'must be a known version (tree root) or null for everything' }])];
    if (problems.length) return validationFailed('Invalid sync.pack payload', problems);
    const coa = await coaStore.get(coaId);
    if (!coa.ok) return coa;
    const snaps = await loadSnapshots(documentRepository, coaId);
    if (!snaps.ok) return snaps;
    const current = contentOf(coa.value);
    const head = treeHashes(current).root;
    // The base: the one asked for, or the newest version known to have been shared with others.
    let baseSnap = null;
    if (typeof base === 'string') {
      baseSnap = snaps.value.snapshots.find((s) => s.root === base);
      if (!baseSnap) return validationFailed('Unknown base version', [{ field: 'base', reason: 'is not a version this project knows; leave it out, or null for everything' }]);
    } else if (base === undefined) {
      baseSnap = [...snaps.value.snapshots].reverse().find((s) => s.origin !== 'merged') ?? null; // a merge is mine alone until sent
    }
    const delta = changesSince(baseSnap?.content ?? null, current);
    const header = await headerFor(ports, SYNC_FORMAT, SYNC_VERSION);
    if (!header.ok) return header;
    const remembered = await rememberVersion(documentRepository, coaId, current, 'sent', clock.now());
    if (!remembered.ok) return remembered;
    return ok(plain({
      format: SYNC_FORMAT, version: SYNC_VERSION, header: { ...header.value, versions: [{ coa: coa.value.name, fingerprint: coaFingerprint(coa.value) }] },
      coa: { id: coaId, name: coa.value.name }, base: baseSnap?.root ?? null, head,
      meta: delta.meta, changes: delta.changes,
    }));
  },
});

export const syncPreview = defineMessage({
  kind: 'query', type: 'sync.preview', v: 1, required: ['package'], optional: ['coaId', 'resolutions'],
  async handle({ payload, ports }) {
    const p = await prepare(payload, ports);
    return p.reply ?? ok(p.summary);
  },
});

export const syncApply = defineMessage({
  kind: 'command', type: 'sync.apply', v: 1, required: ['package'], optional: ['coaId', 'expectedRevision', 'resolutions', 'transfer'],
  async handle({ payload, ctx, ports }) {
    const { coaStore, documentRepository, clock } = ports;
    const t = parseTransfer(payload.transfer);
    if (t.problems.length) return validationFailed('Invalid sync.apply payload', t.problems);
    const p = await prepare(payload, ports);
    if (p.reply) return p.reply;
    const now = clock.now();
    if (p.coa && payload.expectedRevision !== p.coa.revision) return staleRevision(p.coaId, payload.expectedRevision, p.coa.revision);
    const count = (a) => p.merged.applied.filter((x) => x.action === a).length;
    const record = { at: now, kind: 'sync', ...t.value, from: p.coa ? coaFingerprint(p.coa) : null, base: p.pkg.base, head: p.pkg.head, added: count('add'), changed: count('change'), removed: count('remove'), conflicts: p.merged.conflicts.length };
    let coa;
    if (p.coa) {
      if (p.summary.resultRoot === p.mineRoot) {
        coa = p.coa; // nothing to change
      } else {
        const { frame: _oldFrame, ...kept } = p.coa; // the merged heading decides the frame
        const draft = { ...kept, ...p.content };
        coa = deepFreeze({ ...draft, revision: p.coa.revision + 1, updatedAt: now, transfers: [...(p.coa.transfers ?? []), { ...record, to: coaFingerprint(draft) }].slice(-MAX_TRANSFERS) });
        const saved = await coaStore.save(coa, { expectedRevision: p.coa.revision });
        if (!saved.ok) return saved;
      }
    } else {
      const draft = { id: p.coaId, createdAt: now, updatedAt: now, revision: 1, ...p.content };
      coa = deepFreeze({ ...draft, transfers: [{ ...record, to: coaFingerprint(draft) }] });
      const saved = await coaStore.save(coa, { expectedRevision: 0 });
      if (!saved.ok) return saved;
    }
    // Known versions: theirs (when it can be rebuilt here) and the result.
    if (p.theirs) { const r = await rememberVersion(documentRepository, p.coaId, p.theirs, 'received', now); if (!r.ok) return r; }
    const r = await rememberVersion(documentRepository, p.coaId, contentOf(coa), 'merged', now);
    if (!r.ok) return r;
    if (coa !== p.coa) ctx.emit({ type: 'coa.changes-applied', v: 1, payload: { coa, transfer: coa.transfers.at(-1) } });
    return ok({ coa, summary: p.summary });
  },
});

export const SYNC_MESSAGES = Object.freeze([markShared, syncStatus, syncPack, syncPreview, syncApply]);
export { ORIGINS };
