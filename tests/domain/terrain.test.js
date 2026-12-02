// Terrain from elevation (D71): slope, mobility classes (ATP 2-01.3 table B-2) and the areas to draw.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slopePercent, classify, coarsen, regions, simplifyRing, mcooAreas, maskOutside, OUTSIDE } from '../../src/domain/terrain.js';

/** A grid at the equator with 30 m posts, heights from f(col, row). */
function grid(cols, rows, f) {
  const d = 30 / 111_320;
  const data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) data[r * cols + c] = f(c, r);
  return { west: 10, north: 0 + rows * d, dx: d, dy: d, cols, rows, data };
}

describe('slope', () => {
  it('is the rise over the run, in percent, whichever way the ground falls', () => {
    const east = slopePercent(grid(5, 5, (c) => c * 12)); // 12 m per 30 m: 40 %
    assert.ok(Math.abs(east[12] - 40) < 0.1, String(east[12]));
    const north = slopePercent(grid(5, 5, (c, r) => r * 15));
    assert.ok(Math.abs(north[12] - 50) < 0.1, String(north[12]));
    assert.ok(Number.isNaN(east[0]), 'no slope at the edge');
  });
  it('is classed by ATP 2-01.3 table B-2: under 30 unrestricted, 30 to 45 restricted, over 45 severely restricted', () => {
    assert.deepEqual([...classify(Float32Array.from([0, 29.9, 30, 44.9, 45, 80, NaN]))], [0, 0, 1, 1, 2, 2, 0]);
  });
});

describe('areas', () => {
  it('a block is an obstacle when half its posts are; scattered steep posts are not', () => {
    const classes = Uint8Array.from([2, 2, 0, 0, 2, 0, 0, 0, 1, 1, 0, 2, 2, 1, 0, 0]);
    assert.deepEqual([...coarsen(classes, 4, 4, 2).classes], [2, 0, 1, 0]);
  });
  it('one ring round each group of blocks, the small groups left out', () => {
    const c = Uint8Array.from([
      1, 1, 0, 0,
      1, 2, 0, 1,
      0, 0, 0, 0]);
    const all = regions(c, 4, 3, 1);
    assert.deepEqual(all.map((r) => r.cells), [4, 1]);
    assert.equal(all[0].ring.length, 8, 'a square of four blocks has eight sides of one block');
    assert.deepEqual(regions(c, 4, 3, 1, 2).map((r) => r.cells), [4]);
    assert.deepEqual(regions(c, 4, 3, 2).map((r) => r.ring.length), [4]);
  });
  it('a ring keeps its corners and loses the points along its straight sides', () => {
    const square = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
    assert.deepEqual(simplifyRing(square, 0.5), [[0, 0], [2, 0], [2, 2], [0, 2]]);
  });
  it('a steep-sided hill on flat ground becomes one restricted area with a severely restricted one inside it', () => {
    // A cone 60 posts across: 60 % on its upper slopes, 35 % lower down, flat beyond.
    const g = grid(120, 120, (c, r) => { const d = Math.hypot(c - 60, r - 60) * 30; return d < 450 ? 450 * 0.35 + (450 - d) * 0.6 : d < 900 ? (900 - d) * 0.35 : 0; });
    const { areas, stats } = mcooAreas(g, { minKm2: 0.1 });
    assert.deepEqual(areas.map((a) => a.level), [1, 2]);
    assert.ok(areas[0].km2 > areas[1].km2 && Math.abs(areas[0].km2 - Math.PI * 0.9 * 0.9) < 0.5, `${areas[0].km2} km2 of about 2.5`);
    assert.ok(areas[0].points.length >= 8 && areas[0].points.every((p) => p.lng > 10 && p.lat > 0));
    assert.ok(stats.share[0] > 0.8 && stats.block === 150);
  });
});

describe('only inside an outline', () => {
  it('posts outside it are not ground of the area: not classed, not drafted, not counted', () => {
    const g = grid(120, 120, (c, r) => { const d = Math.hypot(c - 60, r - 60) * 30; return d < 450 ? 450 * 0.35 + (450 - d) * 0.6 : d < 900 ? (900 - d) * 0.35 : 0; });
    const mid = g.west + 60 * g.dx;
    const westHalf = [{ lat: g.north, lng: g.west }, { lat: g.north, lng: mid }, { lat: g.north - 120 * g.dy, lng: mid }, { lat: g.north - 120 * g.dy, lng: g.west }];
    const whole = mcooAreas(g, { minKm2: 0.1 });
    const half = mcooAreas(g, { minKm2: 0.1, within: westHalf });
    assert.ok(Math.abs(half.stats.km2 - whole.stats.km2 / 2) <= 1 && half.areas[0].km2 < whole.areas[0].km2 * 0.6, `${half.stats.km2} of ${whole.stats.km2} km2`);
    assert.ok(half.areas.every((a) => a.points.every((p) => p.lng <= mid + g.dx * 6)), 'nothing drafted east of the outline (to a block)');
    assert.equal(half.classes[60 * 120 + 100], OUTSIDE);
    const classes = new Uint8Array(4);
    assert.equal(maskOutside(classes, { west: 0, north: 2, dx: 1, dy: 1, cols: 2, rows: 2 }, [{ lat: 0, lng: 0 }, { lat: 2, lng: 0 }, { lat: 2, lng: 1 }, { lat: 0, lng: 1 }]), 2);
    assert.deepEqual([...classes], [0, OUTSIDE, 0, OUTSIDE]);
  });
});

describe('the legend for drafted terrain', () => {
  it('is asked for by the areas in the drafted colours with no label of their own, and only the classes present', async () => {
    const { terrainLegend, draftedLevel, TERRAIN_COLORS } = await import('../../src/domain/terrain.js');
    const area = (color, label = '') => ({ kind: 'area', color, label, points: [] });
    assert.deepEqual([area(TERRAIN_COLORS[1]), area(TERRAIN_COLORS[2].toUpperCase()), area(TERRAIN_COLORS[1], 'WADI'), area('#123456'), area(TERRAIN_COLORS[2], 'SR'), { kind: 'objective', color: TERRAIN_COLORS[1] }].map(draftedLevel), [1, 2, 0, 0, 2, 0]);
    assert.deepEqual(terrainLegend([area(TERRAIN_COLORS[2])]).map((t) => t.text), ['Severely restricted terrain']);
    assert.deepEqual(terrainLegend([{ kind: 'phaseLine', points: [] }]), []);
  });
});

describe('relief shading', () => {
  it('a slope facing the north-west sun is bright, one facing away is dark, flat ground between', async () => {
    const { hillshade } = await import('../../src/domain/terrain.js');
    const at = (f) => hillshade(grid(5, 5, f))[12];
    const flat = at(() => 100);
    const facingNw = at((c, r) => (c + r) * 15); // higher to the south-east: the slope faces north-west
    const facingSe = at((c, r) => -(c + r) * 15);
    assert.ok(facingNw > flat && flat > facingSe, `${facingNw} > ${flat} > ${facingSe}`);
    assert.ok(Math.abs(flat - 180) < 2, 'flat ground is lit by the sun at 45°');
  });
});
