// Measuring on the map (D86): the legs and total of a clicked path, and how they are written.
// Reason for testing directly: the numbers a planner reads off the map are the feature.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { measure, distanceText, azimuthText, legText } from '../../src/domain/measure.js';
import { destination } from '../../src/domain/geodesy.js';

const near = (a, b, eps) => Math.abs(a - b) < eps;

describe('measure', () => {
  it('gives each leg its distance and direction, and the total', () => {
    const a = { lat: 35.2, lng: -116.5 };
    const b = destination(a, 90, 3000);
    const c = destination(b, 0, 4000);
    const m = measure([a, b, c]);
    assert.equal(m.legs.length, 2);
    assert.ok(near(m.legs[0].metres, 3000, 0.5) && near(m.legs[0].bearing, 90, 0.01));
    assert.ok(near(m.legs[1].metres, 4000, 0.5) && near(m.legs[1].bearing % 360, 0, 0.01));
    assert.ok(near(m.total, 7000, 1));
  });
  it('is empty for fewer than two points', () => {
    assert.deepEqual(measure([]), { legs: [], total: 0 });
    assert.deepEqual(measure([{ lat: 1, lng: 1 }]), { legs: [], total: 0 });
  });
  it('ignores a repeated point', () => {
    const a = { lat: 1, lng: 1 };
    assert.deepEqual(measure([a, a]), { legs: [], total: 0 });
  });
});

describe('how a measurement is written', () => {
  it('writes metres under a kilometre and kilometres above', () => {
    assert.equal(distanceText(0), '0 m');
    assert.equal(distanceText(849.6), '850 m');
    assert.equal(distanceText(999.6), '1.00 km');
    assert.equal(distanceText(1234), '1.23 km');
    assert.equal(distanceText(12345), '12.3 km');
    assert.equal(distanceText(123456), '123 km');
  });
  it('writes a direction as three-figure degrees and mils', () => {
    assert.equal(azimuthText(45), '045° (800 mils)');
    assert.equal(azimuthText(0), '000° (0 mils)');
    assert.equal(azimuthText(359.7), '000° (0 mils)');
    assert.equal(azimuthText(202.2), '202° (3595 mils)');
  });
  it('writes a leg as distance and direction', () => {
    assert.equal(legText({ metres: 2400, bearing: 45 }), '2.40 km · 045° (800 mils)');
  });
});
