// Epic 7 S-3: the compact encoding of sync packages: lossless, small, and strict when reading.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { encodeCompact, decodeCompact, isCompact, toBase64Url, fromBase64Url, KEYS, VALUES, CompactError } from '../../src/adapters/exchange/compact.js';
import { treeHashes, changesSince } from '../../src/domain/coa-tree.js';
import { SYMBOL_KEYS, GRAPHIC_KEYS } from '../../src/domain/coa.js';
import { MODIFIER_NAMES } from '../../src/domain/map-symbol.js';
import { GRAPHIC_KINDS, SIDES } from '../../src/domain/graphic.js';
import { WEAPON_FIELDS, DETAIL_KEYS } from '../../src/domain/weapon.js';
import { HEADER_KEYS } from '../../src/domain/export-header.js';
import { createHarness, okValue } from '../support/app-harness.js';

/** A COA of n units on a 7-decimal grid, with a few weapons, and two lines. */
function bigContent(n = 100) {
  const symbols = Array.from({ length: n }, (_, i) => ({
    id: `u-${String(i).padStart(4, '0')}a9f3c2`, sidc: i % 3 ? '10031000001211000000' : '10061000001205000000',
    position: { lat: Number((34 + i * 0.0012345).toFixed(7)), lng: Number((-77 - i * 0.0006789).toFixed(7)) },
    label: `${(i % 9) + 1}/${(i % 4) + 1} BN`, modifiers: i % 5 ? {} : { higherFormation: '2 BCT', quantity: '4' },
    ...(i % 10 === 0 ? { facing: 45, weapons: [{ name: 'M777', role: 'indirect', maxRange: 24000, minRange: 0 }] } : {}),
  }));
  const graphics = [
    { id: 'g-pl-gold', kind: 'phaseLine', side: 'friendly', label: 'PL GOLD', points: [{ lat: 34.01, lng: -77 }, { lat: 34.02, lng: -76.9 }, { lat: 34.03, lng: -76.8 }] },
    { id: 'g-obj-1', kind: 'area', side: 'friendly', label: 'OBJ 1', points: [{ lat: 34.1, lng: -77 }, { lat: 34.12, lng: -77 }, { lat: 34.12, lng: -76.97 }] },
  ];
  return { name: 'COA 1', description: 'Main effort north', symbols, graphics };
}

describe('the compact encoding', () => {
  it('carries a turned frame (D110)', () => {
    const content = { name: 'COA 1', description: '', frame: { aspect: '16:9', center: { lat: 34, lng: -117 }, width: 0.5, rotation: 250 }, symbols: [], graphics: [] };
    assert.deepEqual(decodeCompact(encodeCompact(content)), content);
  });

  it('round-trips a real sync package exactly, and the tree hashes stay equal', async () => {
    const h = createHarness();
    const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: '10031000001211000000', position: { lat: 34.1234567, lng: -77.7654321 }, label: '1 MRC', modifiers: { staffComments: 'ünïcode ✓' } }));
    const pkg = okValue(await h.dispatch('sync.pack', { coaId: coa.id, base: null }));
    const bytes = encodeCompact(pkg);
    assert.ok(isCompact(bytes));
    assert.deepEqual(decodeCompact(bytes), pkg);
    assert.deepEqual(decodeCompact(fromBase64Url(toBase64Url(bytes))), pkg);
    const content = bigContent();
    const back = decodeCompact(encodeCompact(content));
    assert.deepEqual(back, content);
    assert.equal(treeHashes(back).root, treeHashes(content).root);
  });

  it('keeps every kind of value: integers of all sizes, floats, negatives, null, booleans, unknown keys, roots', () => {
    const value = { a: [0, 23, 24, 255, 256, 65535, 65536, 2 ** 32 - 1, 2 ** 32, 2 ** 53 - 1, -1, -24, -25, -(2 ** 40)], f: [0.5, 1.1, -3.25e-9, 1e300], n: null, at: ['2026-11-29T18:58:20.422Z', '2026-11-29T18:58:20Z', '2026-13-29T18:58:20.422Z'], kinds: ['unit', 'phaseLine', 'UNCLASSIFIED', ''], t: true, x: false, s: '', root: '0123456789abcdef', notRoot: '0123456789ABCDEF', pos: { lat: 1.5, lng: -2 }, notPos: { lat: 'x', lng: 2 }, ids: ['sym-92156d92-1733-4025-a62d-3fff727a3f15', 'sym-92156d92-1733-4025-a62d-3fff727a3f15', 'p-92156d92-1733-4025-a62d-3fff727a3f16', 'X-92156d92-1733-4025-a62d-3fff727a3f15'], deep: [[[{ id: 'x' }]]], again: ['abc', 'abc', 'abcd', 'abcd', 'ünï✓', { abcd: 'abcd', zzzz: 'zzzz' }, 'zzzz'] };
    assert.deepEqual(decodeCompact(encodeCompact(value)), value);
  });

  it('sends positions at 10⁻⁷° (about 1 cm), the precision the hashes compare at, so hashes are unchanged', () => {
    const content = bigContent(3);
    content.symbols[0].position = { lat: 38.88951722841328, lng: -77.03522051958214 }; // a typed grid's square centre
    const back = decodeCompact(encodeCompact(content));
    assert.deepEqual(back.symbols[0].position, { lat: 38.8895172, lng: -77.0352205 });
    assert.equal(treeHashes(back).root, treeHashes(content).root);
  });

  it('sends an app id (a prefix and a uuid) in 22 bytes, and a repeat of it in 4', () => {
    const id = 'sym-92156d92-1733-4025-a62d-3fff727a3f15';
    const one = encodeCompact([id]).length;
    assert.equal(one - encodeCompact([]).length, 22);
    assert.equal(encodeCompact([id, id]).length - one, 4);
  });

  it('is much smaller than JSON: a 100-unit COA, and a one-unit change', () => {
    const content = bigContent();
    const json = Buffer.byteLength(JSON.stringify(content));
    const compact = encodeCompact(content).length;
    assert.ok(compact < json * 0.4, `compact ${compact} B vs JSON ${json} B`);
    assert.ok(gzipSync(encodeCompact(content)).length < gzipSync(JSON.stringify(content)).length);
    const moved = structuredClone(content);
    moved.symbols[7].position = { lat: 34.5, lng: -77.5 };
    const delta = { format: 'coa-builder/sync', version: 1, base: treeHashes(content).root, head: treeHashes(moved).root, ...changesSince(content, moved) };
    assert.ok(encodeCompact(delta).length < 130, `${encodeCompact(delta).length} B`);
  });

  it('has a key for every field a unit, line, weapon, detail or header has (append new ones to KEYS)', () => {
    const missing = [...SYMBOL_KEYS, ...GRAPHIC_KEYS, ...MODIFIER_NAMES, ...WEAPON_FIELDS, ...DETAIL_KEYS, ...HEADER_KEYS].filter((k) => !KEYS.includes(k));
    assert.deepEqual(missing, []);
    assert.equal(new Set(KEYS).size, KEYS.length);
    assert.equal(new Set(VALUES).size, VALUES.length);
    assert.deepEqual([...Object.keys(GRAPHIC_KINDS), ...SIDES, 'unit', 'line'].filter((v) => !VALUES.includes(v)), []);
    assert.equal(KEYS[0], 'format', 'the dictionary is append-only: indices never move');
  });

  it('refuses what it did not write', () => {
    const good = encodeCompact({ a: 1 });
    const bad = [
      Uint8Array.from([0x7b, 0x7d]), // JSON "{}"
      good.subarray(0, good.length - 1), // cut short
      Uint8Array.from([...good, 0]), // data after the end
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x02, 0xa0]), // dictionary version 2
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x01, 0xa1, 0x18, 0xff, 0x01]), // key 255
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x01, 0x9f]), // indefinite list
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x01, 0x41, 0x00]), // raw bytes
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x01, 0xd9, 0x9c, 0x45, 0x00]), // a repeat of a text not seen
      Uint8Array.from([0xd9, 0xd9, 0xf7, 0xd9, 0x9c, 0x40, 0x82, 0x01, 0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), // absurd length
    ];
    for (const b of bad) assert.throws(() => decodeCompact(b), CompactError);
    assert.throws(() => fromBase64Url('a*b'), CompactError);
    assert.throws(() => encodeCompact({ x: NaN }), CompactError);
  });
});
