#!/usr/bin/env node
// coa-cli: the command-line adapter (Epic 7 S-5, D49; docs/SYNC.md). The same application core as
// the browser, driven from a terminal over project files and sync packages, for a laptop with no
// browser session, a script at a relay point, or checking a package before it is sent.
//
//   node tools/coa-cli.mjs list    <project>
//   node tools/coa-cli.mjs pack    <project> <COA name or id> [--base <older project>] [--form compact|text|json] [--out <file>]
//   node tools/coa-cli.mjs apply   <project> <package> [--theirs] [--out <new project>]
//   node tools/coa-cli.mjs convert <project> <new project>
//   node tools/coa-cli.mjs inspect <package>
//   node tools/coa-cli.mjs decode  <package>
//
// A project is a workbook (.xlsx, D51: with any edits made in its tabs applied) or a project file
// (.json); an output ending .xlsx is written as a workbook. convert: one to the other.
// pack: the changes in the COA since the version in --base (the project file the other copy was
// given); without --base, the whole COA. apply: previews the merge, lists every conflict, and writes
// the merged project to --out (without --out nothing is written). Conflicts keep this copy's value
// unless --theirs. Exit codes: 0 done, 1 refused (problems listed), 2 wrong usage.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { createApplication } from '../src/application/create-application.js';
import { InMemoryDocumentRepository } from '../src/adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from '../src/adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from '../src/adapters/system/system-clock.js';
import { CryptoIdGenerator } from '../src/adapters/system/crypto-id-generator.js';
import { createEnvelope } from '../src/shared/envelope.js';
import { readSyncFile, writeSyncFile } from '../src/adapters/files/sync-file.js';
import { encodeCompact } from '../src/adapters/exchange/compact.js';
import { readWorkbookFile, applyPlan, previewPlan, workbookBytes } from '../src/adapters/files/workbook-apply.js';
import { coaFingerprint } from '../src/domain/coa-changes.js';
import { treeHashes } from '../src/domain/coa-tree.js';
import { contentOf } from '../src/application/commands/sync-commands.js';

const USAGE = readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//   node')).map((l) => l.slice(5)).join('\n');
class Refused extends Error {}
const short = (root) => (root ? `${root.slice(0, 4)}-${root.slice(4, 8)}` : '—');

// ---- the application, as the browser builds it, over memory ----

function openCore({ documentRepository = new InMemoryDocumentRepository(), projectId } = {}) {
  const ms = createRequire(import.meta.url)('../vendor/milsymbol/milsymbol.js');
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator(globalThis.crypto);
  const app = createApplication({ clock, ids, symbolRenderer: new MilsymbolRenderer(ms), documentRepository, ...(projectId ? { projectId } : {}) });
  let n = 0;
  const call = async (kind, type, payload) => {
    const reply = await (kind === 'command' ? app.dispatch : app.query)(createEnvelope({ kind, type, v: 1, payload, meta: { source: 'cli' } }, { id: `cli-${++n}`, now: clock.now() }));
    const r = reply.payload;
    if (!r.ok) {
      const problems = r.error.details?.problems ?? [];
      throw new Refused(`${type}: ${r.error.message}${problems.length ? `\n${problems.slice(0, 30).map((p) => `  ${p.field}: ${p.reason}`).join('\n')}` : ''}`);
    }
    return r.value;
  };
  const raw = async (kind, type, payload) => (await (kind === 'command' ? app.dispatch : app.query)(createEnvelope({ kind, type, v: 1, payload, meta: { source: 'cli' } }, { id: `cli-${++n}`, now: clock.now() }))).payload;
  return {
    send: (type, payload) => call('command', type, payload), ask: (type, payload = {}) => call('query', type, payload), documentRepository,
    /** The app client shape ({ ok, value | error } replies), for the workbook adapter. */
    client: { send: (type, payload) => raw('command', type, payload), ask: (type, payload = {}) => raw('query', type, payload) },
    newId: (prefix) => ids.next(prefix),
  };
}

/** A project, from a workbook (.xlsx: with the edits made in its tabs) or a project file (.json). */
async function readProjectFrom(path) {
  if (/\.xlsx$/i.test(path)) {
    let bytes;
    try { bytes = new Uint8Array(readFileSync(path)); } catch { throw new Refused(`${path}: no such file`); }
    const r = await readWorkbookFile(bytes, { fileName: path.split(/[\\/]/).pop(), newId: openCore().newId });
    if (r.problems) throw new Refused(`${path} has problems:\n${r.problems.slice(0, 30).map((p) => `  ${p.tab}${p.row ? ` row ${p.row}` : ''}${p.column ? ` (${p.column})` : ''}: ${p.reason}`).join('\n')}`);
    return { project: r.plan.project, plan: r.plan };
  }
  try { return { project: JSON.parse(readFileSync(path, 'utf8')), plan: null }; } catch (e) { throw new Refused(`${path}: ${e.code === 'ENOENT' ? 'no such file' : 'not a JSON project file or a workbook (.xlsx)'}`); }
}

/** A project (file or workbook) opened in its own core: returns that project's core. */
async function openProject(path) {
  const { project: doc, plan } = await readProjectFrom(path);
  const loader = openCore();
  const project = await loader.send('project.import', { document: doc });
  const core = openCore({ documentRepository: loader.documentRepository, projectId: project.id });
  if (plan && (plan.coas.length || plan.forecasts.length)) {
    const applied = await applyPlan(core.client, plan, { fileName: path.split(/[\\/]/).pop() });
    if (!applied.ok) throw new Refused(`${path}: edits in its tabs could not be applied:\n${applied.problems.map((p) => `  ${p.tab}${p.row ? ` row ${p.row}` : ''}: ${p.reason}`).join('\n')}`);
    console.error(`${path}: applied the edits made in its tabs (${previewPlan(plan).edited.join(', ')}).`);
  }
  return { core, doc: plan ? (await core.ask('project.export')) : doc };
}

/** Write the project: a workbook when the name ends .xlsx, else a project file (JSON). */
async function writeProject(core, out) {
  if (/\.xlsx$/i.test(out)) writeFileSync(out, await workbookBytes(core.client, { savedAt: new Date().toISOString() }));
  else writeFileSync(out, `${JSON.stringify(await core.ask('project.export'), null, 2)}\n`);
}

const findCoa = (coas, which) => {
  const hits = coas.filter((c) => c.id === which || c.name === which);
  if (hits.length !== 1) throw new Refused(hits.length ? `"${which}" names ${hits.length} COAs: use its id` : `no COA "${which}" (try: list)`);
  return hits[0];
};
async function readPackage(path) {
  let bytes;
  try { bytes = readFileSync(path); } catch { throw new Refused(`${path}: no such file`); }
  const r = await readSyncFile(new Uint8Array(bytes));
  if (!r.ok) throw new Refused(`${path}: ${r.reason}`);
  return { pkg: r.value, form: r.form, bytes: bytes.length };
}

// ---- commands ----

async function list([path]) {
  const { core } = await openProject(path);
  const coas = await core.ask('coa.list');
  const rows = [];
  for (const summary of coas) {
    const coa = await core.ask('coa.get', { coaId: summary.id });
    rows.push([coa.name, coa.id, coaFingerprint(coa), short(treeHashes(contentOf(coa)).root), `${coa.symbols.length} units`, `${coa.graphics.length} lines`]);
  }
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((r) => r[i].length))) ?? [];
  for (const r of rows) console.log(r.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd());
  if (!rows.length) console.log('(no COAs)');
}

async function pack([path, which], { base, form = 'compact', out }) {
  if (!['compact', 'text', 'json'].includes(form)) throw new Usage(`--form must be compact, text or json`);
  const { doc: current } = await openProject(path);
  const coa = findCoa(current.coas ?? [], which);
  // The core opened on the base project knows its versions as shared; the COA is then put to its
  // current content, and the package holds the difference.
  const { core } = await openProject(base ?? path);
  const there = (await core.ask('coa.list')).find((c) => c.id === coa.id);
  if (base && !there) throw new Refused(`${base} does not have the COA "${coa.name}" (${coa.id}): leave out --base for the whole COA`);
  let pkg;
  if (there) {
    const now = await core.ask('coa.get', { coaId: coa.id });
    await core.send('coa.restore', { coaId: coa.id, expectedRevision: now.revision, content: contentOf(coa) });
    pkg = await core.send('sync.pack', { coaId: coa.id, ...(base ? {} : { base: null }) });
  } else {
    pkg = await core.send('sync.pack', { coaId: coa.id, base: null });
  }
  const body = await writeSyncFile(pkg, form);
  const size = typeof body === 'string' ? Buffer.byteLength(body) : body.length;
  if (out) writeFileSync(out, body); else if (form === 'compact') throw new Usage('a compact package is binary: give --out <file>'); else process.stdout.write(body);
  console.error(`${coa.name}: ${pkg.base ? `${pkg.changes.length} changes since ${short(pkg.base)}` : `the whole COA (${pkg.changes.length} items)`} → ${short(pkg.head)}; ${size} bytes${out ? ` in ${out}` : ''}.`);
}

async function apply([path, packagePath], { theirs = false, out }) {
  const { pkg } = await readPackage(packagePath);
  const { core } = await openProject(path);
  let preview = await core.ask('sync.preview', { package: pkg });
  const resolutions = theirs ? Object.fromEntries(preview.conflicts.map((c) => [c.key, 'theirs'])) : {};
  if (theirs) preview = await core.ask('sync.preview', { package: pkg, resolutions });
  console.log(`${preview.exists ? 'Sync' : 'Add'} ${preview.name}: ${preview.base ? `changes since ${short(preview.base)}${preview.baseKnown ? ' (known here)' : ' (not known here: check each change)'}` : 'the whole COA'}.`);
  for (const a of preview.applied) console.log(`  ${a.action.padEnd(6)} ${a.kind} ${a.name || '(no name)'}${a.fields ? `: ${a.fields.join(', ')}` : ''}`);
  for (const c of preview.conflicts) console.log(`  BOTH   ${c.kind} ${c.name || '(no name)'} ${c.field ?? 'kept or removed'}: mine ${JSON.stringify(c.mine)} / theirs ${JSON.stringify(c.theirs)} → ${c.resolved}`);
  if (!preview.applied.length && !preview.conflicts.length) console.log('  nothing to change');
  if (!out) { console.log('Preview only: give --out <file> to write the merged project.'); return; }
  const coa = preview.exists ? await core.ask('coa.get', { coaId: preview.coaId }) : null;
  await core.send('sync.apply', { package: pkg, resolutions, ...(coa ? { expectedRevision: coa.revision } : {}), transfer: { file: packagePath.split(/[\\/]/).pop().slice(0, 120), enteredBy: 'coa-cli' } });
  await writeProject(core, out);
  console.log(`Wrote ${out}.`);
}

async function convert([from, to]) {
  const { core } = await openProject(from);
  await writeProject(core, to);
  console.log(`Wrote ${to}.`);
}

async function inspect([packagePath]) {
  const { pkg, form, bytes } = await readPackage(packagePath);
  const json = Buffer.byteLength(JSON.stringify(pkg));
  const plain = encodeCompact(pkg);
  const compact = await writeSyncFile(pkg, 'compact');
  console.log(`${pkg.coa?.name ?? '?'} (${pkg.coa?.id ?? '?'}), read as ${form}, ${bytes} bytes`);
  console.log(`  base ${short(pkg.base)}${pkg.base === null ? ' (whole COA)' : ''} → head ${short(pkg.head)}; ${pkg.changes.length} items${pkg.meta ? ' and the heading' : ''}`);
  const kinds = (k) => pkg.changes.filter((c) => c.kind === k);
  for (const k of ['unit', 'line']) {
    const cs = kinds(k);
    if (cs.length) console.log(`  ${k}s: ${cs.filter((c) => c.theirs).length} added, ${cs.filter((c) => c.fields).length} changed, ${cs.filter((c) => !c.theirs && !c.fields).length} removed`);
  }
  console.log(`  sizes: JSON ${json} B (gzip ${gzipSync(JSON.stringify(pkg)).length} B); compact ${compact.length} B (${compact.length < plain.length ? `deflated; ${plain.length} B before` : 'not deflated: it would not be smaller'}); text ${Buffer.byteLength(await writeSyncFile(pkg, 'text'))} B`);
}

async function decode([packagePath]) {
  process.stdout.write(`${JSON.stringify((await readPackage(packagePath)).pkg, null, 2)}\n`);
}

// ---- arguments ----

class Usage extends Error {}
const COMMANDS = { list: [list, 1], pack: [pack, 2], apply: [apply, 2], convert: [convert, 2], inspect: [inspect, 1], decode: [decode, 1] };
const FLAGS = { '--base': 'base', '--form': 'form', '--out': 'out', '-o': 'out' };

export async function main(argv) {
  const [command, ...rest] = argv;
  const positional = [];
  const options = {};
  try {
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--theirs') options.theirs = true;
      else if (FLAGS[rest[i]]) { if (rest[i + 1] === undefined) throw new Usage(`${rest[i]} needs a value`); options[FLAGS[rest[i]]] = rest[++i]; }
      else if (rest[i].startsWith('-')) throw new Usage(`unknown option ${rest[i]}`);
      else positional.push(rest[i]);
    }
    const entry = COMMANDS[command];
    if (!entry) throw new Usage(command ? `unknown command ${command}` : 'no command');
    if (positional.length !== entry[1]) throw new Usage(`${command} takes ${entry[1]} file${entry[1] === 1 ? '' : 's or names'}`);
    await entry[0](positional, options);
    return 0;
  } catch (e) {
    if (e instanceof Usage) { console.error(`coa-cli: ${e.message}\n\n${USAGE}`); return 2; }
    if (e instanceof Refused) { console.error(`coa-cli: ${e.message}`); return 1; }
    throw e;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2));
