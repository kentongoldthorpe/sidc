// Gaps (D75): what the order or the data does not say, the assumption used meanwhile, and whether it is still open.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseGapRows, setGapRows, emptyGaps, readGaps, gapOpen, gapCounts } from '../../src/domain/gaps.js';

describe('gaps', () => {
  let n = 0;
  const newId = (p) => `${p}-${++n}`;
  it('keeps a row as typed; the gap itself is required', () => {
    const r = parseGapRows([{ gap: ' No grids for EA 1 ', why: 'SITTEMP', assumption: 'Placed by eye', status: 'RFI' }, { why: 'x' }], newId);
    assert.deepEqual(r.problems.map((p) => p.field), ['rows[1].gap']);
    assert.deepEqual(parseGapRows([{ gap: ' No grids for EA 1 ', status: 'RFI' }], newId).value.map((g) => [g.gap, g.status]), [['No grids for EA 1', 'RFI']]);
    assert.deepEqual(parseGapRows([{ gap: 'x', owner: 'S3' }], newId).problems.map((p) => p.reason), ['unknown field']);
  });
  it('is open until its status says it is decided, answered, closed, done or resolved', () => {
    assert.deepEqual(['', 'open', 'RFI', 'confirm', 'to do', 'partly decided', 'Decided (S2)', 'answered', 'CLOSED', 'done', 'resolved'].map((status) => gapOpen({ status })),
      [true, true, true, true, true, true, false, false, false, false, false]);
    assert.deepEqual(gapCounts([{ status: 'open' }, { status: 'decided' }, {}]), { total: 3, open: 2 });
  });
  it('sets the rows as one revision, with an event only when they change', () => {
    const a = setGapRows(emptyGaps(), [{ gap: 'No times' }], { newId }).value;
    assert.equal(a.gaps.revision, 1);
    assert.deepEqual(a.events.map((e) => e.type), ['gaps.updated']);
    assert.deepEqual(setGapRows(a.gaps, a.gaps.rows, { newId }).value.events, []);
    assert.deepEqual(readGaps(JSON.parse(JSON.stringify(a.gaps))).rows, a.gaps.rows);
    assert.equal(readGaps({ revision: 1, rows: [{ id: 'g', why: 'no gap' }] }), null);
  });
});
