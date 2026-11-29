// Epic 7 S-4: sync package files in their three forms, the compact one deflated when that is smaller.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readSyncFile, writeSyncFile, SYNC_TEXT_PREFIX } from '../../../src/adapters/files/sync-file.js';
import { encodeCompact } from '../../../src/adapters/exchange/compact.js';

const unit = (i) => ({ id: `sym-${String(i).padStart(8, '0')}-1733-4025-a62d-3fff727a3f15`, sidc: '10031000001211000000', position: { lat: 34 + i / 1000, lng: -77.25 }, label: `${i % 9 + 1} MRC`, modifiers: { higherFormation: '1 BCT' } });
const pkg = { format: 'coa-builder/sync', version: 1, coa: { id: 'coa-1', name: 'COA 1' }, base: null, head: '0123456789abcdef', meta: null, changes: [{ kind: 'unit', id: unit(1).id, theirs: unit(1) }] };
const big = { ...pkg, changes: Array.from({ length: 100 }, (_, i) => ({ kind: 'unit', id: unit(i).id, theirs: unit(i) })) };
const asBytes = (body) => (typeof body === 'string' ? new TextEncoder().encode(body) : body);

describe('sync package files', () => {
  it('writes and reads the compact, text and JSON forms; the compact is the smallest', async () => {
    for (const p of [pkg, big]) {
      const sizes = {};
      for (const form of ['compact', 'text', 'json']) {
        const bytes = asBytes(await writeSyncFile(p, form));
        sizes[form] = bytes.length;
        const r = await readSyncFile(bytes);
        assert.deepEqual([r.ok, r.form], [true, form]);
        assert.deepEqual(r.value, p);
      }
      assert.ok(sizes.compact < sizes.text && sizes.text < sizes.json, JSON.stringify(sizes));
    }
    assert.match(await writeSyncFile(pkg, 'text'), new RegExp(`^${SYNC_TEXT_PREFIX}[A-Za-z0-9_-]+\\n$`));
  });

  it('deflates a whole COA (repeats across units), not a small change', async () => {
    const small = await writeSyncFile(pkg, 'compact');
    assert.deepEqual(small, encodeCompact(pkg), 'a small package is not deflated');
    const whole = await writeSyncFile(big, 'compact');
    assert.deepEqual([...whole.subarray(0, 6)], [0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x47]);
    assert.ok(whole.length < encodeCompact(big).length * 0.6, `${whole.length} vs ${encodeCompact(big).length}`);
  });

  it('reads pasted text with spaces and line breaks, and says why it cannot read something', async () => {
    const text = await writeSyncFile(pkg, 'text');
    const wrapped = `  ${text.slice(0, 30)}\n${text.slice(30, 70)} \r\n${text.slice(70)}`;
    assert.deepEqual((await readSyncFile(wrapped)).value, pkg);
    assert.match((await readSyncFile('hello')).reason, /not a sync package/);
    assert.match((await readSyncFile('{ nope')).reason, /not valid JSON/);
    assert.match((await readSyncFile(`${SYNC_TEXT_PREFIX}AAAA`)).reason, /not a compact sync package/);
    const whole = await writeSyncFile(big, 'compact');
    assert.match((await readSyncFile(whole.subarray(0, whole.length - 5))).reason, /cut short/);
    const damaged = Uint8Array.from(whole); damaged.fill(0xff, 10, 40);
    assert.match((await readSyncFile(damaged)).reason, /not a compact sync package/);
  });
});
