// Points typed or pasted in the forms people copy them from (the AO, typed lines and areas).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readTypedPoints } from '../../src/domain/typed-points.js';
import { parseMgrs } from '../../src/domain/mgrs.js';

const read = (t) => readTypedPoints(t);
const near = (a, b) => assert.ok(Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lng - b.lng) < 1e-9, `${JSON.stringify(a)} vs ${JSON.stringify(b)}`);

describe('readTypedPoints', () => {
  it('reads one point per line or several separated by semicolons: decimals, tabs (Excel columns), MGRS', () => {
    const want = [{ lat: 38.88, lng: -77.05 }, { lat: 38.88, lng: -76.95 }, { lat: 38.95, lng: -76.95 }];
    assert.deepEqual(read('38.88, -77.05\n38.88, -76.95\n38.95, -76.95').points, want);
    assert.deepEqual(read('38.88, -77.05; 38.88, -76.95; 38.95, -76.95').points, want);
    assert.deepEqual(read('38.88\t-77.05\r\n38.88\t-76.95\r\n38.95\t-76.95\r\n').points, want);
    assert.deepEqual(read('38.88 -77.05;38.88 -76.95;38.95 -76.95').points, want);
    const m = parseMgrs('18S UJ 2348 0648');
    assert.deepEqual(read('18S UJ 2348 0648; 18SUJ23480648').points, [{ lat: m.lat, lng: m.lng }, { lat: m.lat, lng: m.lng }]);
  });

  it('reads hemisphere letters either side and either order, and degrees, minutes, seconds', () => {
    near(read('38.88N 77.05W').points[0], { lat: 38.88, lng: -77.05 });
    near(read('N38.88 W77.05').points[0], { lat: 38.88, lng: -77.05 });
    near(read('77.05W, 38.88N').points[0], { lat: 38.88, lng: -77.05 });
    near(read('33.9S 151.2E').points[0], { lat: -33.9, lng: 151.2 });
    near(read(`38°53'22"N 77°02'07"W`).points[0], { lat: 38 + 53 / 60 + 22 / 3600, lng: -(77 + 2 / 60 + 7 / 3600) });
    near(read('38 53 22 N 77 2 7 W').points[0], { lat: 38 + 53 / 60 + 22 / 3600, lng: -(77 + 2 / 60 + 7 / 3600) });
    near(read(`38°53.5'N, 77°02.1'W`).points[0], { lat: 38 + 53.5 / 60, lng: -(77 + 2.1 / 60) });
  });

  it('reads GeoJSON and WKT as longitude, latitude, and drops a closing point that repeats the first', () => {
    const ring = '[[[-77.05,38.88],[-76.95,38.88],[-76.95,38.95],[-77.05,38.88]]]';
    const r = read(ring);
    assert.deepEqual(r.points, [{ lat: 38.88, lng: -77.05 }, { lat: 38.88, lng: -76.95 }, { lat: 38.95, lng: -76.95 }]);
    assert.match(r.notes.join(' '), /GeoJSON.*closed area/);
    assert.equal(read(JSON.stringify({ type: 'Feature', geometry: { type: 'Polygon', coordinates: JSON.parse(ring) } })).points.length, 3);
    assert.deepEqual(read('POLYGON((-77.05 38.88, -76.95 38.88, -76.95 38.95, -77.05 38.88))').points, r.points);
    assert.equal(read('LINESTRING (-77.05 38.88, -76.95 38.88)').points.length, 2);
  });

  it('reads a pair whose first number cannot be a latitude as longitude, latitude, and says so', () => {
    const r = read('-122.4, 37.8\n-122.3, 37.8\n-122.3, 37.9');
    assert.deepEqual(r.points[0], { lat: 37.8, lng: -122.4 });
    assert.match(r.notes[0], /All points were read as longitude, latitude/);
  });

  it('names the point that cannot be read', () => {
    assert.deepEqual(read('38.88, -77.05\nhello\n1, 2').problem, { index: 1, text: 'hello', reason: 'is not a grid (18S UJ 2348 0648) or a latitude and longitude (38.89, -77.04 or 38.89N 77.04W)' });
    assert.match(read('18S UJ 999').problem.reason, /same number of digits/);
    assert.match(read('95, 200').problem.reason, /out of range/);
    assert.match(read('38N 77N').problem.reason, /not a grid/);
    assert.match(read('[[1,2],').problem.reason, /not valid JSON/);
  });
});
