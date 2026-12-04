// D100 A zone grid drawn to be read: zones sized to their units, like units stacked. Pure.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, cellKey } from '../../../src/domain/zone-grid.js';
import { stacksOf, fitGrid, densify, clipLines } from '../../../src/adapters/export/template-fit.js';

const INF = '10061000151211000000';
const TANK = '10061000151205000000';
const newGrid = (spec = {}) => { let n = 0; return createGrid({ zones: ['Front', 'Main', 'Rear'], lanes: 2, zoneSize: 3000, laneSize: 2000, ...spec }, (p) => `${p}${++n}`); };
const unit = (id, sidc, grid, zone, lane, slot, more = {}) => ({ id, sidc, label: id, x: 0, y: 0, cell: { zone: grid.zones[zone].id, lane: grid.lanes[lane].id, slot }, ...more });
const AREA = { x: 100, y: 50, w: 1000, h: 700 };
const inside = (p, corners) => { const xs = corners.map((c) => c.x); const ys = corners.map((c) => c.y); return p.x >= Math.min(...xs) - 0.01 && p.x <= Math.max(...xs) + 0.01 && p.y >= Math.min(...ys) - 0.01 && p.y <= Math.max(...ys) + 0.01; };

describe('stacksOf', () => {
  const grid = newGrid();
  const template = { grid, units: [
    unit('a1', INF, grid, 0, 0, 0), unit('t1', TANK, grid, 0, 0, 1), unit('a2', INF, grid, 0, 0, 2),
    unit('a3', INF, grid, 1, 0, 0), unit('a4', INF, grid, 0, 0, 3, { hvt: true }),
    unit('a5', INF, grid, 0, 0, 4, { end: { x: 0, y: 500 } }), { id: 'free', sidc: INF, label: 'free', x: 10, y: 10 },
    unit('a6', INF, grid, 0, 0, 5, { modifiers: { reinforcedReduced: '(+)' } }),
  ] };

  it('draws the like units of a cell as one, in the place of the first', () => {
    const stacks = stacksOf(template);
    const of = (id) => stacks.find((s) => s.units.some((u) => u.id === id));
    assert.deepEqual(of('a1').units.map((u) => u.id), ['a1', 'a2'], 'the same symbol in the same cell');
    assert.deepEqual(of('a1').indexes, [0, 2]);
    assert.equal(of('a1').cell, cellKey(grid.zones[0].id, grid.lanes[0].id));
  });

  it('keeps apart another symbol, another cell, an HVT, a (+), a unit that moves and a unit in no cell', () => {
    const stacks = stacksOf(template);
    for (const id of ['t1', 'a3', 'a4', 'a5', 'free', 'a6']) assert.equal(stacks.find((s) => s.units.some((u) => u.id === id)).units.length, 1, id);
    assert.equal(stacks.find((s) => s.units[0].id === 'free').cell, null);
    assert.equal(stacks.length, 7);
  });

  it('gives a cell\'s stacks in slot order, and every unit alone when stacking is off', () => {
    const cell = cellKey(grid.zones[0].id, grid.lanes[0].id);
    assert.deepEqual(stacksOf(template).filter((s) => s.cell === cell).map((s) => s.units[0].id), ['a1', 't1', 'a4', 'a5', 'a6']);
    assert.equal(stacksOf(template, { stack: false }).length, template.units.length);
  });
});

describe('fitGrid', () => {
  const grid = newGrid();
  const key = (z, l) => cellKey(grid.zones[z].id, grid.lanes[l].id);
  const boxes = [...Array(7).fill(key(0, 0)), ...Array(2).fill(key(1, 1)), null].map((cell) => ({ cell, w: 80, h: 60 }));
  const fitted = fitGrid({ grid, boxes, area: AREA });

  it('puts every box in its own cell, inside the area, none over another', () => {
    assert.ok(fitted.fit >= 1, `${fitted.fit}`);
    assert.equal(fitted.scale, 1);
    boxes.forEach((b, i) => {
      if (!b.cell) { assert.equal(fitted.places[i], null); return; }
      const p = fitted.places[i];
      const cell = fitted.cells.find((c) => c.key === b.cell);
      for (const corner of [{ x: p.x - 40, y: p.y - 30 }, { x: p.x + 40, y: p.y + 30 }]) assert.ok(inside(corner, cell.corners), `box ${i} in its cell`);
    });
    const placed = fitted.places.filter(Boolean);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(Math.abs(placed[i].x - placed[j].x) >= 80 - 0.01 || Math.abs(placed[i].y - placed[j].y) >= 60 - 0.01, `${i} and ${j}`);
    for (const c of fitted.cells) for (const p of c.corners) assert.ok(p.x >= AREA.x - 0.01 && p.x <= AREA.x + AREA.w + 0.01 && p.y >= AREA.y - 0.01 && p.y <= AREA.y + AREA.h + 0.01);
  });

  it('keeps the zones front to back and the lanes left to right, and fills the area', () => {
    assert.deepEqual(fitted.zones.map((z) => z.name), ['Front', 'Main', 'Rear']);
    assert.ok(fitted.zones[0].left.y < fitted.zones[1].left.y && fitted.zones[1].left.y < fitted.zones[2].left.y, 'front at the top');
    assert.ok(fitted.lanes[0].front.x < fitted.lanes[1].front.x);
    assert.ok(Math.abs(fitted.lanes.reduce((n, l) => n + l.size, 0) - AREA.w) < 0.01);
    assert.ok(Math.abs(fitted.zones.reduce((n, z) => n + z.size, 0) - AREA.h) < 0.01);
  });

  it('makes a crowded zone bigger than an empty one of the same real size', () => {
    assert.ok(fitted.zones[0].size > fitted.zones[2].size, `${fitted.zones.map((z) => z.size)}`);
    assert.ok(fitted.lanes[0].size > fitted.lanes[1].size);
  });

  it('says by how much the boxes do not fit, and draws the grid that much smaller', () => {
    const big = fitGrid({ grid, boxes: boxes.map((b) => ({ ...b, w: 800, h: 600 })), area: AREA });
    assert.ok(big.fit < 1 && big.scale === big.fit);
    for (const c of big.cells) for (const p of c.corners) assert.ok(p.x >= AREA.x - 0.01 && p.x <= AREA.x + AREA.w + 0.01 && p.y >= AREA.y - 0.01 && p.y <= AREA.y + AREA.h + 0.01);
  });

  it('keeps a cell\'s own columns', () => {
    const set = fitGrid({ grid: { ...grid, cells: { [key(0, 0)]: { rows: 1, cols: 2 } } }, boxes, area: AREA });
    const xs = new Set(boxes.map((b, i) => (b.cell === key(0, 0) ? Math.round(set.places[i].x) : null)).filter((x) => x !== null));
    assert.equal(xs.size, 2);
  });

  it('draws any other point in the zone and lane it is in', () => {
    // Template metres: the grid is 4 km wide and 9 km deep about the reference point, front up.
    const cellAt = (p) => fitted.cells.find((c) => inside(fitted.toSlide(p), c.corners)).key;
    assert.equal(cellAt({ x: -1000, y: 3000 }), key(0, 0));
    assert.equal(cellAt({ x: 1000, y: 0 }), key(1, 1));
    assert.equal(cellAt({ x: 1900, y: -4400 }), key(2, 1));
    const edge = fitted.toSlide({ x: 0, y: 1500 }); // the corner between Front and Main, on the lane line
    assert.ok(Math.abs(edge.x - fitted.cells[0].corners[2].x) < 0.01 && Math.abs(edge.y - fitted.cells[0].corners[2].y) < 0.01);
    assert.ok(fitted.toSlide({ x: 0, y: 6000 }).y < AREA.y, 'beyond the front is drawn beyond the front');
  });

  it('turns with the grid: front to the right, the lanes run down the slide', () => {
    const turned = fitGrid({ grid: { ...grid, facing: 90 }, boxes, area: AREA });
    assert.ok(turned.fit >= 1);
    assert.ok(turned.zones[0].left.x > turned.zones[2].left.x, 'the front zone is on the right');
    assert.ok(turned.lanes[0].front.y < turned.lanes[1].front.y, 'the left lane is at the top');
    assert.ok(Math.abs(turned.out.front.x - 1) < 1e-9 && Math.abs(turned.out.left.y + 1) < 1e-9);
    boxes.forEach((b, i) => { if (b.cell) assert.ok(inside(turned.places[i], turned.cells.find((c) => c.key === b.cell).corners)); });
  });
});

describe('densify and clipLines', () => {
  it('cuts each edge into pieces, keeping its ends', () => {
    const line = densify([{ x: 0, y: 0 }, { x: 12, y: 0 }], false, 4);
    assert.deepEqual(line.map((p) => p.x), [0, 3, 6, 9, 12]);
    assert.equal(densify([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }], true, 2).length, 6);
  });

  it('wraps at spaces and slashes, and ends what is left over with an ellipsis', () => {
    assert.deepEqual(clipLines('1/3-21, 2/3-21, 3/3-21', 12, 3), ['1/3-21,', '2/3-21,', '3/3-21']);
    assert.deepEqual(clipLines('HQ/21 MECH APC BDE', 12, 2), ['HQ/21 MECH', 'APC BDE']);
    assert.deepEqual(clipLines('one two three four five', 9, 2), ['one two', 'three…']);
    assert.deepEqual(clipLines('Reconnaissance/Cavalry/Scout', 16, 2), ['Reconnaissance/', 'Cavalry/Scout']);
    assert.deepEqual(clipLines('', 10), []);
  });
});
