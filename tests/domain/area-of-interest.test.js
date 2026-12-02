// The area of interest as a rule of thumb (D77): the area of operations pushed out by the reach of the enemy's artillery.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bufferOutline, longestIndirectFire, insideAo } from '../../src/domain/area-of-operations.js';
import { distance } from '../../src/domain/geodesy.js';

const box = [{ lat: 35.2, lng: -116.6 }, { lat: 35.2, lng: -116.2 }, { lat: 35.5, lng: -116.2 }, { lat: 35.5, lng: -116.6 }];

describe('the area of interest', () => {
  it('is the outline pushed out by the distance: every corner inside, every point of it that far from the area', () => {
    const out = bufferOutline(box, 40000);
    assert.ok(out.length >= 12 && out.length <= 200, `${out.length} points`);
    for (const p of box) assert.ok(insideAo(p, { points: out }));
    const nearest = (p) => Math.min(...box.map((c) => distance(p, c)));
    for (const p of out) assert.ok(nearest(p) >= 39000, `${nearest(p)}`); // no nearer than the buffer (a corner is the nearest part at the arcs)
    const north = Math.max(...out.map((p) => p.lat));
    assert.ok(Math.abs(distance({ lat: north, lng: -116.4 }, { lat: 35.5, lng: -116.4 }) - 40000) < 400);
  });
  it('fills a hollow in the outline, and is nothing without an area or a distance', () => {
    const dented = [...box.slice(0, 2), { lat: 35.35, lng: -116.4 }, ...box.slice(2)];
    assert.deepEqual(bufferOutline(dented, 40000), bufferOutline(box, 40000));
    assert.deepEqual([bufferOutline(box, 0), bufferOutline(box.slice(0, 2), 1000)], [[], []]);
  });
  it('takes the distance from the longest indirect-fire system the orders of battle hold', () => {
    const systems = [{ name: 'MRL, Type-90B (122mm)', role: 'indirect', maxRange: 40000 }, { name: 'SPG, PLL-09 (122mm)', role: 'indirect', maxRange: 18000 }, { name: 'SHORAD, HQ-17A', role: 'airDefence', maxRange: 120000 }, { name: 'MRL, SR-5', role: 'indirect', maxRange: 70000 }];
    const orbats = [{ units: [{ label: '1/7-21', details: { equipment: [{ name: 'SPG, PLL-09 (122mm)', count: 9 }] } }, { label: '4/7-21', details: { equipment: [{ name: 'mrl, type-90b (122mm)', count: 9 }, { name: 'SHORAD, HQ-17A', count: 2 }] } }] }];
    assert.deepEqual(longestIndirectFire(orbats, systems), { name: 'MRL, Type-90B (122mm)', range: 40000, unit: '4/7-21' });
    assert.equal(longestIndirectFire([{ units: [{ label: 'HQ' }] }], systems), null);
    assert.equal(longestIndirectFire([{ units: [{ label: 'MTR', weapons: [{ role: 'indirect', maxRange: 9500 }] }] }], []).range, 9500);
  });
});
