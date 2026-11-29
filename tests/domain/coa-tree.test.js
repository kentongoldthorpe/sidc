// Epic 7 S-1: the COA as a Merkle tree, deltas, and three-way merges.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { treeHashes, changesSince, mergeThreeWay, applyDelta, nodeHash } from '../../src/domain/coa-tree.js';

const unit = (id, label, lat, extra = {}) => ({ id, sidc: '10031000001211000000', position: { lat, lng: -77 }, label, modifiers: {}, ...extra });
const BASE = { name: 'COA 1', description: '', symbols: [unit('a', '1 MRC', 38.9), unit('b', '2 MRC', 38.91), unit('c', '3 MRC', 38.92)],
  graphics: [{ id: 'g', kind: 'phaseLine', side: 'friendly', label: 'PL GOLD', points: [{ lat: 38.8, lng: -77.1 }, { lat: 38.8, lng: -76.9 }] }] };
const withUnit = (c, id, f) => ({ ...c, symbols: c.symbols.map((u) => (u.id === id ? f(u) : u)) });

describe('treeHashes', () => {
  it('gives a root that is equal for equal content and changes with any node, and a hash per item', () => {
    const t = treeHashes(BASE);
    assert.match(t.root, /^[0-9a-f]{16}$/);
    assert.deepEqual(Object.keys(t.units), ['a', 'b', 'c']);
    assert.equal(treeHashes({ ...BASE, symbols: [...BASE.symbols].reverse() }).root, t.root, 'order does not matter');
    const moved = treeHashes(withUnit(BASE, 'b', (u) => ({ ...u, position: { lat: 38.9101, lng: -77 } })));
    assert.notEqual(moved.root, t.root);
    assert.deepEqual(['a', 'b', 'c'].filter((id) => moved.units[id] !== t.units[id]), ['b'], 'only the changed item differs');
    assert.equal(treeHashes(withUnit(BASE, 'b', (u) => ({ ...u, position: { lat: 38.91 + 2e-9, lng: -77 } }))).root, t.root, 'below 1 cm is the same');
  });
});

describe('changesSince and mergeThreeWay', () => {
  it('sends only what changed, and applies it to a copy that has not changed', () => {
    const theirs = withUnit({ ...BASE, symbols: [...BASE.symbols.filter((u) => u.id !== 'c'), unit('d', 'Recon', 38.95)] }, 'a', (u) => ({ ...u, position: { lat: 38.905, lng: -77 } }));
    const delta = changesSince(BASE, theirs);
    assert.deepEqual(delta.changes.map((c) => [c.kind, c.id, c.was ? 'had' : '-', c.theirs ? 'whole' : c.fields ? Object.keys(c.fields).join() : 'removed']),
      [['unit', 'a', 'had', 'position'], ['unit', 'd', '-', 'whole'], ['unit', 'c', 'had', 'removed']]);
    assert.deepEqual(delta.changes[0], { kind: 'unit', id: 'a', was: nodeHash(BASE.symbols[0]), fields: { position: { base: { lat: 38.9, lng: -77 }, theirs: { lat: 38.905, lng: -77 } } } }, 'a change carries only the changed fields');
    assert.equal(treeHashes(applyDelta(BASE, delta)).root, treeHashes(theirs).root, 'base + delta = theirs');
    assert.equal(delta.meta, null);
    const r = mergeThreeWay(BASE, delta);
    assert.equal(treeHashes(r.content).root, treeHashes(theirs).root, 'fast-forward: the result is theirs');
    assert.deepEqual(r.applied.map((a) => [a.action, a.name, a.fields ?? null]), [['change', '1 MRC', ['position']], ['add', 'Recon', null], ['remove', '3 MRC', null]]);
    assert.deepEqual(r.conflicts, []);
  });

  it('merges edits to different fields and different items from both sides', () => {
    const theirs = withUnit(BASE, 'a', (u) => ({ ...u, position: { lat: 38.905, lng: -77 } }));
    const mine = withUnit(withUnit(BASE, 'a', (u) => ({ ...u, label: '1 MRC (-)' })), 'b', (u) => ({ ...u, hvt: true }));
    const r = mergeThreeWay(mine, changesSince(BASE, theirs));
    const a = r.content.symbols.find((u) => u.id === 'a');
    assert.deepEqual([a.label, a.position.lat], ['1 MRC (-)', 38.905]);
    assert.equal(r.content.symbols.find((u) => u.id === 'b').hvt, true);
    assert.deepEqual(r.conflicts, []);
  });

  it('makes a conflict of a field both changed differently, kept as mine until resolved theirs', () => {
    const theirs = withUnit(BASE, 'a', (u) => ({ ...u, position: { lat: 38.905, lng: -77 } }));
    const mine = withUnit(BASE, 'a', (u) => ({ ...u, position: { lat: 38.95, lng: -77 } }));
    const delta = changesSince(BASE, theirs);
    const r = mergeThreeWay(mine, delta);
    assert.deepEqual(r.conflicts.map((c) => [c.key, c.field, c.mine.lat, c.theirs.lat, c.resolved]), [['unit:a:position', 'position', 38.95, 38.905, 'mine']]);
    assert.equal(r.unchanged, 0, 'a clash kept as mine is not counted as already the same');
    assert.equal(r.content.symbols[0].position.lat, 38.95);
    const r2 = mergeThreeWay(mine, delta, { 'unit:a:position': 'theirs' });
    assert.equal(r2.content.symbols[0].position.lat, 38.905);
    assert.deepEqual(r2.applied.map((a) => a.fields), [['position']]);
  });

  it('makes a conflict of an item one side removed and the other changed', () => {
    const theirs = { ...BASE, symbols: BASE.symbols.filter((u) => u.id !== 'b') };
    const mine = withUnit(BASE, 'b', (u) => ({ ...u, label: '2 MRC (+)' }));
    const r = mergeThreeWay(mine, changesSince(BASE, theirs));
    assert.deepEqual(r.conflicts.map((c) => [c.key, c.mine.label, c.theirs]), [['unit:b:removed', '2 MRC (+)', null]]);
    assert.equal(r.content.symbols.length, 3, 'kept as mine');
    assert.equal(mergeThreeWay(mine, changesSince(BASE, theirs), { 'unit:b:removed': 'theirs' }).content.symbols.length, 2);
    // The reverse: I removed it, they changed it.
    const theirs2 = withUnit(BASE, 'b', (u) => ({ ...u, label: 'renamed' }));
    const mine2 = { ...BASE, symbols: BASE.symbols.filter((u) => u.id !== 'b') };
    const d2 = changesSince(BASE, theirs2);
    assert.deepEqual(mergeThreeWay(mine2, d2).conflicts.map((c) => [c.key, c.mine, c.unavailable]), [['unit:b:removed', null, true]], 'without the base, their item cannot be rebuilt');
    assert.equal(mergeThreeWay(mine2, d2, { 'unit:b:removed': 'theirs' }).content.symbols.length, 2, 'so only mine can be kept');
    const baseOf = (kind, id) => BASE.symbols.find((u) => u.id === id) ?? null;
    const back = mergeThreeWay(mine2, d2, { 'unit:b:removed': 'theirs' }, { baseOf });
    assert.deepEqual(back.content.symbols.find((u) => u.id === 'b').label, 'renamed', 'with the base known, theirs is rebuilt and taken back');
    // A field one side added and the other did not touch; a field they removed.
    const t3 = withUnit(BASE, 'a', (u) => ({ ...u, hvt: true }));
    const m3 = withUnit(BASE, 'a', ({ modifiers, ...u }) => u);
    const r3 = mergeThreeWay(m3, changesSince(BASE, t3));
    assert.deepEqual([r3.content.symbols[0].hvt, 'modifiers' in r3.content.symbols[0], r3.conflicts.length], [true, false, 0]);
  });

  it('merges the heading, and a first exchange with no base agrees on what is the same', () => {
    const theirs = { ...BASE, name: 'COA 1 Envelopment' };
    assert.equal(mergeThreeWay(BASE, changesSince(BASE, theirs)).content.name, 'COA 1 Envelopment');
    const first = changesSince(null, BASE);
    assert.equal(first.changes.length, 4);
    const r = mergeThreeWay(BASE, first);
    assert.deepEqual([r.applied.length, r.conflicts.length, r.unchanged], [0, 0, 4], 'identical copies: nothing to do');
    const differ = mergeThreeWay(withUnit(BASE, 'a', (u) => ({ ...u, label: 'X' })), first);
    assert.deepEqual(differ.conflicts.map((c) => c.key), ['unit:a:label'], 'with no base, a difference is a conflict');
  });
});
