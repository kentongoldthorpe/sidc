// coa-builder.html and coa-builder.js (the app opened from a file, no server) are generated from src/
// and index.html by tools/build-file.mjs, and committed so a machine without Node can open the app.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildFile } from '../tools/build-file.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const built = buildFile();
const files = (dir) => readdirSync(join(ROOT, dir)).flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? files(`${dir}/${n}`) : [`${dir}/${n}`]));

describe('the app as a file (coa-builder.html)', () => {
  it('is up to date with src/ and index.html (if not: npm run build:file, and commit both files)', () => {
    assert.equal(readFileSync(join(ROOT, 'coa-builder.js'), 'utf8') === built.js, true, 'coa-builder.js is behind src/: run npm run build:file');
    assert.equal(readFileSync(join(ROOT, 'coa-builder.html'), 'utf8'), built.html);
  });

  it('is one classic script (no import or export left), and loads the bundle instead of the modules', () => {
    assert.doesNotThrow(() => new Script(built.js, { filename: 'coa-builder.js' }));
    assert.doesNotMatch(built.html, /type="module"/);
    assert.match(built.html, /<script src="coa-builder\.js"><\/script>/);
    const policy = /Content-Security-Policy" content="([^"]*)"/.exec(built.html)[1];
    assert.match(policy, /script-src 'self' file:;/, 'local files are their own origin in some browsers');
    assert.match(policy, /connect-src 'self' https:\/\/api\.weather\.gov;/, 'and nothing more from the network than the NOAA forecast, when asked for');
  });

  it('holds every module the app imports, and only those', () => {
    const bundled = [...built.js.matchAll(/^__define\("([^"]+)"/gm)].map((m) => m[1]);
    assert.equal(bundled.length, built.modules);
    assert.equal(bundled.at(-1), 'src/main.js');
    const ports = new Set(['src/application/ports/clock.js', 'src/application/ports/id-generator.js', 'src/application/ports/document-repository.js', 'src/application/ports/symbol-renderer.js']);
    const unused = files('src').filter((f) => f.endsWith('.js') && !bundled.includes(f) && !ports.has(f));
    assert.deepEqual(unused, [], 'modules no longer reached from src/main.js');
  });
});
