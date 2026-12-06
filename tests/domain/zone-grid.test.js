// The zone grid of a threat template (D59): zones front to back crossed by lanes, cells holding
// units on their own small grid, built facing the way it will lie on the map.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Z from '../../src/domain/zone-grid.js';

let n = 0;
const newId = (p) => `${p}${++n}`;
const unit = (id) => ({ id, sidc: '10061000151211005851', label: id, x: 0, y: 0, facing: 0, weapons: [], hvt: false });
function template(spec = {}, units = ['a', 'b', 'c', 'd', 'e'].map(unit)) {
  n = 0;
  return Z.layout({ units, graphics: [], grid: Z.createGrid({ zoneSize: 2000, laneSize: 3000, ...spec }, newId) });
}
const pos = (t, id) => { const u = t.units.find((x) => x.id === id); return [u.x, u.y]; };

describe('making a grid', () => {
  it('defaults to ATP 7-100.3’s five defensive zones by three lanes, centred on the reference point', () => {
    const t = template();
    assert.deepEqual(t.grid.zones.map((z) => z.name), [...Z.ATP_ZONES]);
    assert.deepEqual(t.grid.lanes.map((l) => l.name), ['Lane 1', 'Lane 2', 'Lane 3']);
    const cells = Z.cells(t.grid);
    assert.equal(cells.length, 15);
    // Front zone, left lane: from y = +5000 (5 × 2000 / 2) and x = -4500 (3 × 3000 / 2).
    assert.deepEqual(cells[0].corners[0], { x: -4500, y: 5000 });
    assert.deepEqual(cells.at(-1).corners[2], { x: 4500, y: -5000 });
  });
  it('reads back what it writes, and names every problem', () => {
    const t = template();
    assert.deepEqual(Z.parseGrid(t.grid).value, t.grid);
    const bad = Z.parseGrid({ facing: 400, zones: [], lanes: [{ id: 'l|1', name: 'x', size: 5 }] }).problems.map((p) => p.field);
    assert.deepEqual(bad, ['grid.facing', 'grid.zones', 'grid.lanes[0].id', 'grid.lanes[0].size']);
  });
});

describe('the cell at a point (D106)', () => {
  it('finds the cell a point is in, also when the grid is turned; null outside', () => {
    let k = 0;
    const grid = Z.createGrid({ zones: ['Front', 'Rear'], lanes: 2, zoneSize: 2000, laneSize: 1000 }, (p) => `${p}${++k}`);
    const all = Z.cells(grid);
    for (const c of all) assert.equal(Z.cellAt(grid, c.centre).key, c.key);
    assert.equal(Z.cellAt(grid, { x: -500, y: 1000 }).key, all[0].key, 'front left');
    assert.equal(Z.cellAt(grid, { x: 5000, y: 0 }), null);
    const turned = { ...grid, facing: 90 };
    for (const c of Z.cells(turned)) assert.equal(Z.cellAt(turned, c.centre).key, c.key);
  });
});

describe('units in cells', () => {
  it('are laid out on the cell’s own grid, auto or rows × columns, in slot order, facing the front', () => {
    const t0 = template();
    const z = t0.grid.zones[2].id; const l = t0.grid.lanes[1].id; // frontier defense zone, middle lane
    let t = Z.assign(t0, ['a', 'b', 'c', 'd'], { zone: z, lane: l });
    // Cell: x -1500..1500, y 1000..-1000 (3000 × 2000); auto: 2 columns × 2 rows.
    assert.deepEqual([pos(t, 'a'), pos(t, 'b'), pos(t, 'c'), pos(t, 'd')], [[-750, 500], [750, 500], [-750, -500], [750, -500]]);
    t = Z.arrange(t, Z.cellKey(z, l), { rows: 1, cols: 4 });
    assert.deepEqual(t.units.slice(0, 4).map((u) => u.x), [-1125, -375, 375, 1125]);
    t = Z.moveInCell(t, 'a', 1);
    assert.deepEqual(Z.cellUnits(t, z, l).map((u) => u.id), ['b', 'a', 'c', 'd']);
    assert.equal(pos(t, 'b')[0], -1125);
    t = Z.unassign(t, 'c');
    assert.equal(t.units.find((u) => u.id === 'c').cell, undefined);
    assert.deepEqual(pos(t, 'c'), [375, 0], 'a unit taken out stays where it was');
  });
  it('follow the grid when it is resized, reordered or turned', () => {
    const t0 = template();
    let t = Z.assign(t0, ['a'], { zone: t0.grid.zones[0].id, lane: t0.grid.lanes[0].id });
    assert.deepEqual(pos(t, 'a'), [-3000, 4000]);
    t = Z.resizeBand(t, 'lanes', t.grid.lanes[0].id, 1000);
    assert.deepEqual(pos(t, 'a'), [-3000, 4000], 'lanes now 1000 + 3000 + 3000: centred, the first from -3500 to -2500');
    t = Z.moveBand(t, 'zones', t.grid.zones[0].id, 1);
    assert.equal(pos(t, 'a')[1], 2000, 'its zone is now second');
    t = Z.setFacing(t, 90); // the front faces right
    assert.deepEqual(pos(t, 'a'), [2000, 3000]);
    assert.equal(t.units.find((u) => u.id === 'a').facing, 90, 'facing the front');
    t = Z.reverse(t);
    assert.equal(t.grid.facing, 270);
    assert.deepEqual(pos(t, 'a'), [-2000, -3000]);
  });
});

describe('splitting and joining', () => {
  it('splits a zone into parts (its units go to the first), joins them back, and removes bands', () => {
    const t0 = template();
    const frontier = t0.grid.zones[2];
    let t = Z.assign(t0, ['a'], { zone: frontier.id, lane: t0.grid.lanes[0].id });
    t = Z.splitBand(t, 'zones', frontier.id, 2, newId);
    const parts = t.grid.zones[2].parts;
    assert.deepEqual(parts.map((p) => [p.name, p.size]), [['Frontier defense zone 1', 1000], ['Frontier defense zone 2', 1000]]);
    assert.equal(t.units[0].cell.zone, parts[0].id);
    assert.equal(Z.cells(t.grid).length, 18);
    assert.equal(Z.leafName(Z.leaves(t.grid.zones)[2]), 'Frontier defense zone / Frontier defense zone 1');
    t = Z.renameBand(t, 'zones', parts[0].id, 'forward');
    t = Z.resizeBand(t, 'zones', parts[0].id, 1500);
    assert.equal(Z.bandSize(t.grid.zones[2]), 2500);
    t = Z.joinBand(t, 'zones', frontier.id);
    assert.equal(t.grid.zones[2].parts, undefined);
    assert.equal(t.units[0].cell.zone, frontier.id);
    t = Z.removeBand(t, 'zones', frontier.id);
    assert.equal(t.grid.zones.length, 4);
    assert.equal(t.units[0].cell, undefined, 'its cell is gone: the unit leaves the grid');
    t = Z.addBand(t, 'lanes', { afterId: t.grid.lanes[0].id, name: 'Gap' }, newId);
    assert.deepEqual(t.grid.lanes.map((l) => l.name), ['Lane 1', 'Gap', 'Lane 2', 'Lane 3']);
  });
});

describe('on the map', () => {
  it('gives each zone an area and each line between lanes a boundary, named, linked by key', () => {
    const g = Z.gridGraphics(template().grid);
    assert.deepEqual(g.map((x) => [x.kind, x.label]), [
      ...Z.ATP_ZONES.map((name) => ['area', name]),
      ['boundary', 'Lane 1 | Lane 2'], ['boundary', 'Lane 2 | Lane 3'],
    ]);
    assert.deepEqual(g[0].points, [{ x: -4500, y: 5000 }, { x: 4500, y: 5000 }, { x: 4500, y: 3000 }, { x: -4500, y: 3000 }]);
    assert.ok(g.every((x) => x.key.startsWith('grid:')));
  });
});
