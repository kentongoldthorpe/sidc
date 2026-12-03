import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { destination, distance, initialBearing } from '../../src/domain/geodesy.js';
import { centroid, movePoints, rotatePoints } from '../../src/domain/transform.js';

const A = { lat: 35.3, lng: -116.5 };
const BOX = [A, destination(A, 90, 2000), destination(destination(A, 90, 2000), 0, 1000), destination(A, 0, 1000)]; // 2 km by 1 km
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const sides = (pts) => pts.map((p, i) => distance(p, pts[(i + 1) % pts.length]));

describe('moving and turning a graphic whole (D90)', () => {
  it('finds the middle of its points', () => {
    const c = centroid(BOX);
    assert.ok(near(distance(A, c), Math.hypot(1000, 500), 2));
    assert.ok(near(initialBearing(A, c), 63.4, 0.3));
    assert.deepEqual(centroid([A]), A);
  });

  it('moves every point by the same step, keeping the shape', () => {
    const to = destination(centroid(BOX), 40, 30000);
    const moved = movePoints(BOX, centroid(BOX), to);
    assert.ok(near(distance(centroid(moved), to), 0, 2), 'its middle is where it was put');
    sides(moved).forEach((s, i) => assert.ok(near(s, sides(BOX)[i], 3), `side ${i} keeps its length`));
    assert.ok(near(initialBearing(moved[0], moved[1]), 90, 0.5), 'and its direction');
    assert.deepEqual(movePoints(BOX, A, A), BOX);
  });

  it('turns the points clockwise round a pivot, keeping the shape', () => {
    const c = centroid(BOX);
    const turned = rotatePoints(BOX, c, 90);
    assert.ok(near(initialBearing(turned[0], turned[1]), 180, 0.5), 'the side that ran east now runs south');
    sides(turned).forEach((s, i) => assert.ok(near(s, sides(BOX)[i], 3)));
    assert.ok(near(distance(centroid(turned), c), 0, 2), 'round its own middle');
    const back = rotatePoints(turned, c, -90);
    back.forEach((p, i) => assert.ok(near(distance(p, BOX[i]), 0, 1)));
  });
});
