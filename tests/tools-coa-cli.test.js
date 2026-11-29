// Epic 7 S-5: the command-line adapter, run as a user would, over project files.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHarness, okValue } from './support/app-harness.js';

const CLI = new URL('../tools/coa-cli.mjs', import.meta.url).pathname;
const INF = '10031000001211000000';
let dir;
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'coa-cli-'));
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: INF, position: { lat: 34, lng: -77 }, label: '1 MRC' }));
  const u = okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 2, sidc: INF, position: { lat: 34.1, lng: -77.1 }, label: '2 MRC' }));
  writeFileSync(join(dir, 'v1.json'), JSON.stringify(okValue(await h.query('project.export'))));
  okValue(await h.dispatch('symbol.move', { coaId: coa.id, symbolId: u.symbol.id, expectedRevision: 3, position: { lat: 34.2, lng: -77.2 } }));
  writeFileSync(join(dir, 'v2.json'), JSON.stringify(okValue(await h.query('project.export'))));
});
after(() => rmSync(dir, { recursive: true, force: true }));

describe('tools/coa-cli.mjs', () => {
  it('lists COAs with their version and tree root', () => {
    const r = run('list', 'v2.json');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^COA 1 +coa-1 +[0-9A-Z]{4}-[0-9A-Z]{4} +[0-9a-f]{4}-[0-9a-f]{4} +2 units +0 lines$/m);
  });

  it('packs the changes since an older project file, inspects and decodes the package, and applies it', () => {
    let r = run('pack', 'v2.json', 'COA 1', '--base', 'v1.json', '--out', 'd.coasync');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /COA 1: 1 changes since [0-9a-f]{4}-[0-9a-f]{4}/);
    r = run('inspect', 'd.coasync');
    assert.match(r.stdout, /read as compact/);
    assert.match(r.stdout, /units: 0 added, 1 changed, 0 removed/);
    const pkg = JSON.parse(run('decode', 'd.coasync').stdout);
    assert.deepEqual(Object.keys(pkg.changes[0].fields), ['position']);
    r = run('apply', 'v1.json', 'd.coasync');
    assert.match(r.stdout, /change unit 2 MRC: position[\s\S]*Preview only/);
    r = run('apply', 'v1.json', 'd.coasync', '--out', 'merged.json');
    assert.equal(r.status, 0, r.stderr);
    const merged = JSON.parse(readFileSync(join(dir, 'merged.json'), 'utf8'));
    assert.deepEqual(merged.coas[0].symbols.find((s) => s.label === '2 MRC').position, { lat: 34.2, lng: -77.2 });
    assert.equal(run('list', 'merged.json').stdout, run('list', 'v2.json').stdout, 'the same version as the sender');
  });

  it('writes text and JSON to the terminal; a compact package needs --out', () => {
    assert.match(run('pack', 'v2.json', 'coa-1', '--form', 'text').stdout, /^COASYNC1:/);
    assert.equal(JSON.parse(run('pack', 'v2.json', 'coa-1', '--form', 'json').stdout).base, null);
    assert.equal(run('pack', 'v2.json', 'coa-1').status, 2);
  });

  it('says what is wrong: usage (exit 2) and refusals (exit 1)', () => {
    assert.equal(run().status, 2);
    assert.equal(run('nope').status, 2);
    assert.equal(run('list', 'v2.json', '--bogus').status, 2);
    let r = run('list', 'missing.json');
    assert.deepEqual([r.status, /no such file/.test(r.stderr)], [1, true]);
    r = run('pack', 'v2.json', 'COA 9', '--out', 'x');
    assert.deepEqual([r.status, /no COA "COA 9"/.test(r.stderr)], [1, true]);
    writeFileSync(join(dir, 'bad.txt'), 'hello');
    r = run('inspect', 'bad.txt');
    assert.deepEqual([r.status, /not a sync package/.test(r.stderr)], [1, true]);
  });
});
