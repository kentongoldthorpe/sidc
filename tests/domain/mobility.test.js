// Avenues of approach and mobility corridors (D87): the size a width takes, and the symbols' lines.
// Reason for testing directly: the symbol is worked out from a measurement, and must lie across it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { corridorSize, readCorridorSize, corridorSymbol, corridorWidth, avenueOutline, CORRIDOR_SIZES } from '../../src/domain/mobility.js';
import { destination, distance, initialBearing } from '../../src/domain/geodesy.js';

const A = { lat: 35.2, lng: -116.5 };
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const angleBetween = (b1, b2) => { const d = Math.abs(b1 - b2) % 180; return Math.min(d, 180 - d); };

describe('the size of unit a corridor takes', () => {
  it('goes by its width', () => {
    assert.equal(corridorSize(8600).size, 'division');
    assert.equal(corridorSize(4600).size, 'brigade');
    assert.equal(corridorSize(2700).size, 'battalion');
    assert.equal(corridorSize(1500).size, 'battalion');
    assert.equal(corridorSize(1499).size, 'company');
    assert.equal(corridorSize(499).size, 'platoon');
    assert.equal(corridorSize(0).size, 'platoon');
  });
  it('gives each size its mark', () => {
    assert.deepEqual(CORRIDOR_SIZES.map((s) => s.marks), ['XX', 'X', 'II', 'I', '•••']);
  });
  it('takes a size typed by hand over the width', () => {
    assert.equal(corridorSize(8600, 'X').size, 'brigade');
    assert.equal(corridorSize(8600, 'bn').size, 'battalion');
    assert.equal(corridorSize(300, 'Company').size, 'company');
    assert.equal(corridorSize(8600, 'H+2').size, 'division', 'other text is not a size');
    assert.equal(readCorridorSize('ii').size, 'battalion');
    assert.equal(readCorridorSize(''), null);
  });
});

describe('a mobility corridor symbol', () => {
  const B = destination(A, 90, 2700); // measured west to east
  const s = corridorSymbol([A, B]);
  it('knows its width and size', () => {
    assert.ok(near(s.width, 2700, 1));
    assert.ok(near(corridorWidth([A, B]), 2700, 1));
    assert.equal(s.size.marks, 'II');
  });
  it('lies at right angles to the measurement, through its middle', () => {
    const shafts = s.lines.filter((l) => l.length === 2 && distance(l[0], l[1]) > 500);
    assert.equal(shafts.length, 2);
    for (const shaft of shafts) assert.ok(near(angleBetween(initialBearing(shaft[0], shaft[1]), 0), 0, 0.5), 'the shafts run north-south');
    const mid = destination(A, 90, 1350);
    const ends = shafts.flat();
    const centre = { lat: ends.reduce((n, p) => n + p.lat, 0) / 4, lng: ends.reduce((n, p) => n + p.lng, 0) / 4 };
    assert.ok(distance(centre, mid) < 5);
  });
  it('has two strokes for a battalion, across the shafts', () => {
    const strokes = s.lines.filter((l) => l.length === 2 && distance(l[0], l[1]) < 500);
    assert.equal(strokes.length, 2);
    for (const k of strokes) assert.ok(near(angleBetween(initialBearing(k[0], k[1]), 90), 0, 0.5));
  });
  it('has an open chevron at each end', () => {
    assert.equal(s.lines.filter((l) => l.length === 3).length, 2);
  });
  it('draws crosses for a brigade and a division, one stroke for a company, dots for a platoon', () => {
    const marks = (m, override) => { const c = corridorSymbol([A, destination(A, 90, m)], override); return [c.lines.length - 4, c.dots.length]; };
    assert.deepEqual(marks(4600), [2, 0]);
    assert.deepEqual(marks(8600), [4, 0]);
    assert.deepEqual(marks(800), [1, 0]);
    assert.deepEqual(marks(200), [0, 3]);
    assert.deepEqual(marks(200, 'X'), [2, 0]);
  });
  it('stays a readable size across a wide gap', () => {
    const wide = corridorSymbol([A, destination(A, 90, 8600)]);
    const ends = wide.lines.filter((l) => l.length === 3).map((l) => l[1]);
    assert.ok(near(distance(ends[0], ends[1]), 2500, 2));
  });
  it('uses the first and last of more than two points, and needs a width', () => {
    assert.ok(near(corridorSymbol([A, destination(A, 0, 900), B]).width, 2700, 1));
    assert.equal(corridorSymbol([A]), null);
    assert.equal(corridorSymbol([A, A]), null);
  });
});

describe('an avenue of approach arrow', () => {
  const path = [A, destination(A, 0, 6000), destination(destination(A, 0, 6000), 45, 6000)];
  const arrow = avenueOutline(path);
  it('ends at the last point and is open at the tail', () => {
    assert.ok(arrow.outline.some((p) => distance(p, path[2]) < 1), 'the tip');
    assert.ok(near(distance(arrow.outline[0], arrow.outline.at(-1)), arrow.halfWidth * 2, 2), 'the two sides at the tail');
    assert.ok(near(distance(arrow.outline[0], A), arrow.halfWidth, 2));
  });
  it('is as wide as a twelfth of its length, within limits', () => {
    assert.ok(near(arrow.halfWidth, 500, 1));
    assert.equal(avenueOutline([A, destination(A, 0, 100000)]).halfWidth, 1500);
    assert.equal(avenueOutline([A, destination(A, 0, 600)]).halfWidth, 75);
  });
  it('has an arrowhead wider than the shaft', () => {
    const tipAt = arrow.outline.findIndex((p) => distance(p, path[2]) < 1);
    assert.ok(near(distance(arrow.outline[tipAt - 1], arrow.outline[tipAt + 1]), arrow.halfWidth * 4.2, 5));
  });
  it('needs two different points', () => {
    assert.equal(avenueOutline([A]), null);
    assert.equal(avenueOutline([A, A]), null);
  });
});
