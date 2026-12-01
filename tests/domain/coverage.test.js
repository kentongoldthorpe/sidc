// Coverage rules for a threat template (D65): checks, cell suggestions, and a layout generated from them.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { coverageChecks, suggestCells, placeAllForCoverage, keyPoints } from '../../src/domain/coverage.js';
import { createGrid, assign, layout, cellKey } from '../../src/domain/zone-grid.js';

let n = 0;
const newId = (p) => `${p}${++n}`;
const AD = [{ name: 'SAM', role: 'airDefence', maxRange: 4000, arc: 360 }];
const ARTY = [{ name: 'SPG', role: 'indirect', maxRange: 6000, minRange: 1000, arc: 360 }];
const SIDC = { ad: '10061000151301020000', arty: '10061000151303000000' };
const unit = (id, x, y, weapons = []) => ({ id, label: id, sidc: SIDC[id] ?? '10061000151211000000', x, y, facing: 0, hvt: false, weapons });

describe('checks', () => {
  it('names units outside every air defence ring and key points out of every fires ring', () => {
    const t = { units: [unit('ad', 0, 0, AD), unit('near', 0, 3000), unit('far', 0, 9000), unit('arty', 0, -2000, ARTY)], graphics: [
      { id: 'k1', kind: 'keyTerrain', label: 'HILL 402', points: [{ x: 0, y: 3500 }] },
      { id: 'k2', kind: 'objective', label: 'OBJ CAT', points: [{ x: 0, y: 9000 }, { x: 1000, y: 9000 }, { x: 500, y: 10000 }] },
      { id: 'k3', kind: 'decisionPoint', label: 'DP 1', points: [{ x: 0, y: -2500 }] },
    ] };
    const r = coverageChecks(t);
    assert.deepEqual(r.uncoveredUnits.map((u) => u.id), ['far']);
    assert.deepEqual(r.uncoveredPoints.map((p) => p.label), ['OBJ CAT', 'DP 1'], 'OBJ CAT too far, DP 1 inside the minimum range');
    assert.equal(keyPoints(t).length, 3);
  });
  it('says nothing about air defence when there is none (that is its own gap)', () => {
    const r = coverageChecks({ units: [unit('a', 0, 0)], graphics: [] });
    assert.deepEqual([r.uncoveredUnits, r.hasAirDefence], [[], false]);
  });
});

describe('suggestions and a generated layout', () => {
  function withGrid() {
    n = 0;
    let t = { units: [unit('ad', 0, 0, AD), unit('arty', 0, 0, ARTY), unit('fwd1', 0, 0), unit('fwd2', 0, 0)], graphics: [{ id: 'k', kind: 'keyTerrain', label: 'HILL', points: [{ x: 0, y: 9000 }] }], grid: createGrid({ zones: 5, lanes: 3, zoneSize: 3000, laneSize: 3000 }, newId) };
    t = layout(t);
    // The two forward units in the frontal blocking zone, middle lane; AD and artillery in the rear.
    t = assign(t, ['fwd1', 'fwd2'], { zone: t.grid.zones[1].id, lane: t.grid.lanes[1].id });
    t = assign(t, ['ad', 'arty'], { zone: t.grid.zones[4].id, lane: t.grid.lanes[1].id });
    return t;
  }
  it('ranks cells by what the unit would cover there', () => {
    const t = withGrid();
    assert.equal(coverageChecks(t).uncoveredUnits.length, 2);
    const s = suggestCells(t, 'ad');
    const tried = assign(t, ['ad'], { zone: s[0].zone, lane: s[0].lane });
    assert.deepEqual(coverageChecks(tried).uncoveredUnits.map((u) => u.id).filter((id) => id.startsWith('fwd')), [], 'the best cell brings both forward units under air defence');
    assert.equal(s[0].units, 1, 'net of the artillery it leaves behind');
    assert.equal(suggestCells(t, 'fwd1').length, 0, 'not an air defence or fires unit');
    const withManpads = { ...t, units: t.units.map((u) => (u.id === 'fwd1' ? { ...u, weapons: AD } : u)) };
    assert.equal(suggestCells(withManpads, 'fwd1').length, 0, 'infantry with MANPADs covers, but is not moved for it');
    assert.equal(coverageChecks(withManpads).uncoveredUnits.some((u) => u.id === 'fwd2'), false, 'its MANPADs cover the unit beside it');
  });
  it('moves air defence and fires to their best cells, and the checks then pass', () => {
    const { template, moved } = placeAllForCoverage(withGrid());
    assert.deepEqual(moved.map((m) => m.label).sort(), ['ad', 'arty']);
    const r = coverageChecks(template);
    assert.deepEqual([r.uncoveredUnits.length, r.uncoveredPoints.length], [0, 0]);
    const cellOf = (id) => { const u = template.units.find((x) => x.id === id); return cellKey(u.cell.zone, u.cell.lane); };
    assert.notEqual(cellOf('ad'), cellOf('fwd1'));
  });
});
