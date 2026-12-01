// The event matrix (D69): rows by NAI with indicators, times from H-hour and the COA each points to.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEventRows, setEventRows, emptyEventMatrix, hourOf, byTime, eventChecks, rowCoas } from '../../src/domain/event-matrix.js';

let n = 0;
const newId = (p) => `${p}-${++n}`;

describe('times from H-hour', () => {
  it('reads H, H+5, H-24, with or without spaces; nothing else', () => {
    assert.deepEqual(['H', 'h+5', 'H - 24', 'H+1.5', '0500', 'H+', ''].map(hourOf), [0, 5, -24, 1.5, null, null, null]);
  });
});

describe('rows', () => {
  it('needs an NAI and an indicator; writes times one way; names the field of a problem', () => {
    const r = parseEventRows([{ nai: 'NAI 1', indicator: 'Engineers emplacing obstacles', earliest: 'h - 48', latest: 'H+2', coa: 'Area defense' }], newId);
    assert.deepEqual(r.problems, []);
    assert.deepEqual([r.value[0].earliest, r.value[0].latest, typeof r.value[0].id], ['H-48', 'H+2', 'string']);
    const bad = parseEventRows([{ nai: '', indicator: 'x', earliest: 'soon' }, { nai: '2', indicator: 'y', extra: 1 }], newId);
    assert.deepEqual(bad.problems.map((p) => p.field), ['rows[0].earliest', 'rows[0].nai', 'rows[1].extra']);
  });
  it('replaces the rows as one revision; the same rows again change nothing', () => {
    const a = setEventRows(emptyEventMatrix(), [{ nai: '1', indicator: 'Recon forward' }], { newId }).value;
    assert.deepEqual([a.matrix.revision, a.events.map((e) => e.type)], [1, ['event-matrix.updated']]);
    assert.deepEqual(setEventRows(a.matrix, a.matrix.rows, { newId }).value.events, []);
  });
  it('orders by time, untimed last', () => {
    const rows = [{ nai: '1', indicator: 'c' }, { nai: '1', indicator: 'b', earliest: 'H+6' }, { nai: '2', indicator: 'a', earliest: 'H-2' }];
    assert.deepEqual(byTime(rows).map((r) => r.indicator), ['a', 'b', 'c']);
  });
});

describe('checks against the project', () => {
  const rows = [
    { nai: 'NAI 1', indicator: 'Obstacle belts', earliest: 'H-48', latest: 'H+2', coa: 'Area defense; Mobile defense', dp: 'DP 1' },
    { nai: '2', indicator: 'Reserve moves forward', earliest: 'H+6', latest: 'H+4', coa: 'Mobile defense', dp: '9' },
    { nai: 'NAI 7', indicator: 'Bridging assets', coa: 'Retrograde' },
  ];
  const c = eventChecks(rows, { nais: ['1', 'NAI 2', '3'], dps: ['1'], coas: ['Area defense', 'Mobile defense', 'Delay'] });
  it('names NAIs and decision points that are not drawn, NAIs with no indicator, COAs that are not there', () => {
    assert.deepEqual([c.unknownNais, c.emptyNais, c.unknownDps, c.unknownCoas], [['NAI 7'], ['3'], ['9'], ['Retrograde']]);
  });
  it('names rows whose times run backwards, COAs nothing points to, and NAIs that do not tell the COAs apart', () => {
    assert.deepEqual([c.backwards.map((r) => r.nai), c.silentCoas], [['2'], ['Delay']]);
    assert.deepEqual(rowCoas(rows[0]), ['Area defense', 'Mobile defense']);
    const same = eventChecks([{ nai: '1', indicator: 'a', coa: 'A; B' }, { nai: '2', indicator: 'b', coa: 'A' }], { nais: ['1', '2'], coas: ['A', 'B'] });
    assert.deepEqual(same.sameForAll, ['1']);
  });
});
