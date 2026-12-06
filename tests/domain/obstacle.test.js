import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OBSTACLES, isObstacle, obstacleMarks, obstacleSymbol, OBSTACLE_COLOR } from '../../src/domain/obstacle.js';
import { GRAPHIC_KINDS, graphicColor, isDashed, parseNewGraphic } from '../../src/domain/graphic.js';
import { distance } from '../../src/domain/geodesy.js';

const LINE = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 600 }]; // 1200 m with a corner

describe('obstacles: wire and mines (D112)', () => {
  it('are graphic kinds of their shape: two lines, an area, a point', () => {
    assert.deepEqual(Object.fromEntries(Object.keys(OBSTACLES).map((k) => [k, GRAPHIC_KINDS[k]])), { wireObstacle: 'line', concertina: 'line', minefield: 'area', mine: 'point' });
    assert.ok(isObstacle('concertina') && !isObstacle('phaseLine'));
  });

  it('are green whichever side laid them, and never dashed; a colour given still wins', () => {
    assert.equal(graphicColor({ kind: 'concertina', side: 'hostile' }), OBSTACLE_COLOR);
    assert.equal(graphicColor({ kind: 'minefield', side: 'hostile', color: '#123456' }), '#123456');
    assert.equal(isDashed({ kind: 'wireObstacle', side: 'hostile' }), false);
    assert.equal(isDashed({ kind: 'phaseLine', side: 'hostile' }), true);
    assert.equal(graphicColor({ kind: 'phaseLine', side: 'hostile' }), '#d0021b');
  });

  it('a wire obstacle has eight crosses evenly along the line, round its corner, each centred on it', () => {
    const { lines, filled } = obstacleMarks('wireObstacle', LINE);
    assert.equal(lines.length, 16);
    assert.equal(filled.length, 0);
    const centres = lines.filter((_, i) => i % 2 === 0).map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    assert.deepEqual(centres.map((c) => [Math.round(c.x), Math.round(c.y)]), [[75, 0], [225, 0], [375, 0], [525, 0], [600, 75], [600, 225], [600, 375], [600, 525]]);
    const [a, b] = lines[0];
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - (1200 / 24) * Math.SQRT2) < 1e-6, 'sized to the line, not the screen');
  });

  it('concertina wire has twelve loops, each a closed circle touching the line', () => {
    const { lines } = obstacleMarks('concertina', [{ x: 0, y: 0 }, { x: 1200, y: 0 }]);
    assert.equal(lines.length, 12);
    for (const loop of lines) {
      assert.deepEqual(loop[0], loop.at(-1));
      const ys = loop.map((p) => p.y);
      assert.ok(Math.abs(Math.min(...ys)) < 1e-6 && Math.max(...ys) > 0, 'sits on the line, on its left');
    }
  });

  const centre = (ring) => ({ x: ring.slice(0, -1).reduce((a, p) => a + p.x, 0) / (ring.length - 1), y: ring.slice(0, -1).reduce((a, p) => a + p.y, 0) / (ring.length - 1) });
  const radius = (ring) => Math.hypot(ring[0].x - centre(ring).x, ring[0].y - centre(ring).y);
  const box = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

  it('a minefield has rows of filled mines over it: three rows across, as many along as fit, all inside', () => {
    const { lines, filled } = obstacleMarks('minefield', box(1000, 300));
    assert.equal(lines.length, 0);
    const ys = [...new Set(filled.map((r) => Math.round(centre(r).y)))].sort((a, b) => a - b);
    assert.equal(ys.length, 3, 'three rows');
    assert.equal(filled.length % 3, 0);
    assert.ok(filled.length / 3 >= 8, `repeated along the field: ${filled.length / 3} in a row`);
    assert.ok(filled.flat().every((p) => p.x > 0 && p.x < 1000 && p.y > 0 && p.y < 300));
    const xs = [...new Set(filled.map((r) => Math.round(centre(r).x)))].sort((a, b) => a - b);
    assert.ok(Math.abs((xs[0] + xs.at(-1)) / 2 - 500) <= 1, 'centred');
  });

  it('a longer field has more mines of the same size, not larger ones', () => {
    const short = obstacleMarks('minefield', box(600, 300)).filled;
    const long = obstacleMarks('minefield', box(1800, 300)).filled;
    assert.ok(Math.abs(radius(short[0]) - radius(long[0])) < 1e-6);
    assert.ok(long.length > short.length * 2);
    assert.ok(obstacleMarks('minefield', box(100000, 300)).filled.length <= 90, 'never more than ninety');
  });

  it('the rows follow the field\'s long axis, and only whole mines inside an odd-shaped field are drawn', () => {
    const tall = obstacleMarks('minefield', box(300, 1000)).filled;
    assert.equal(new Set(tall.map((r) => Math.round(centre(r).x))).size, 3, 'three columns in a tall field');
    assert.ok(new Set(tall.map((r) => Math.round(centre(r).y))).size >= 8);
    const turn = (p) => ({ x: (p.x - p.y) * Math.SQRT1_2, y: (p.x + p.y) * Math.SQRT1_2 });
    const level = obstacleMarks('minefield', box(1000, 300)).filled;
    const slanted = obstacleMarks('minefield', box(1000, 300).map(turn)).filled;
    assert.equal(slanted.length, level.length, 'the same pattern, turned');
    const triangle = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 600 }];
    const inTriangle = (p) => p.x > 0 && p.y > 0 && p.x / 1000 + p.y / 600 < 1;
    const mines = obstacleMarks('minefield', triangle).filled;
    assert.ok(mines.length >= 3 && mines.flat().every(inTriangle));
  });

  it('a mine, a line of one point and other kinds have no marks', () => {
    for (const marks of [obstacleMarks('mine', [{ x: 0, y: 0 }]), obstacleMarks('wireObstacle', [{ x: 0, y: 0 }, { x: 0, y: 0 }]), obstacleMarks('phaseLine', LINE)]) assert.deepEqual(marks, { lines: [], filled: [] });
  });

  it('on the ground the marks are the same, in latitude and longitude', () => {
    const a = { lat: 35, lng: -116 };
    const b = { lat: 35, lng: -115.99 }; // about 911 m east
    const { lines } = obstacleSymbol('wireObstacle', [a, b]);
    assert.equal(lines.length, 16);
    assert.ok(Math.abs(distance(lines[0][0], lines[0][1]) - (distance(a, b) / 24) * Math.SQRT2) < 0.5);
    assert.ok(lines.flat().every((p) => p.lng > -116 && p.lng < -115.99 && Math.abs(p.lat - 35) < 0.001));
  });

  it('is accepted as a graphic', () => {
    const r = parseNewGraphic({ kind: 'minefield', side: 'hostile', label: 'MF 1', points: [{ lat: 35, lng: -116 }, { lat: 35, lng: -115.99 }, { lat: 35.01, lng: -115.99 }] });
    assert.deepEqual(r.problems, []);
    assert.equal(r.value.kind, 'minefield');
  });
});
