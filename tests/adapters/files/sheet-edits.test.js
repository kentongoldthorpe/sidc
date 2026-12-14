// Editing a workbook's sheets in the app (D103): pure row edits, then read and applied as a workbook's edits are.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { workbookSheets, planWorkbook } from '../../../src/adapters/files/workbook.js';
import { applyPlan, previewPlan } from '../../../src/adapters/files/workbook-apply.js';
import { editableSheets, lockedColumn, setCell, insertRow, deleteRow, moveRow, pasteCells, clipboardCells, cellsChanged } from '../../../src/adapters/files/sheet-edits.js';

const ROWS = [['label', 'sidc', 'quantity', 'id'], ['1 BN', '10061000161211000000', 3, 'u-1'], ['2 BN', '10061000161211000000', '', 'u-2']];
const clientOf = (h) => ({ send: async (t, p) => (await h.dispatch(t, p)).payload, ask: async (t, p = {}) => (await h.query(t, p)).payload });

describe('sheet edits', () => {
  it('types a cell: trimmed, a number as a number, a symbol code as text', () => {
    const a = setCell(ROWS, 1, 0, '  1 CA BN ');
    assert.equal(a[1][0], '1 CA BN');
    assert.equal(a[2], ROWS[2], 'other rows are the same arrays');
    assert.equal(ROWS[1][0], '1 BN', 'the rows given are not changed');
    assert.equal(setCell(ROWS, 2, 2, '4')[2][2], 4);
    assert.equal(setCell(ROWS, 2, 1, '10061000161308000000')[2][1], '10061000161308000000');
  });
  it('leaves the header, the id column and cells outside the sheet alone', () => {
    assert.equal(setCell(ROWS, 0, 0, 'x'), ROWS);
    assert.equal(setCell(ROWS, 1, 3, 'x'), ROWS);
    assert.equal(setCell(ROWS, 1, 9, 'x'), ROWS);
    assert.equal(setCell(ROWS, 1, 0, '1 BN'), ROWS, 'the same text is no change');
    assert.ok(lockedColumn('id') && lockedColumn('unit_id') && !lockedColumn('label'));
  });
  it('typing in the row after the last adds a row', () => {
    const a = setCell(ROWS, 3, 0, '3 BN');
    assert.deepEqual(a[3], ['3 BN', '', '', '']);
  });
  it('inserts and deletes rows, never the header', () => {
    assert.deepEqual(insertRow(ROWS, 2)[2], ['', '', '', '']);
    assert.equal(insertRow(ROWS, 0)[0], ROWS[0]);
    assert.equal(insertRow(ROWS, 99).length, 4);
    assert.deepEqual(deleteRow(ROWS, 1).map((r) => r[0]), ['label', '2 BN']);
    assert.equal(deleteRow(ROWS, 0), ROWS);
  });
  it('moves a row up or down, never past the header or the end', () => {
    assert.deepEqual(moveRow(ROWS, 1, 1).map((r) => r[0]), ['label', '2 BN', '1 BN']);
    assert.deepEqual(moveRow(ROWS, 2, -1).map((r) => r[0]), ['label', '2 BN', '1 BN']);
    assert.equal(moveRow(ROWS, 1, -1), ROWS);
    assert.equal(moveRow(ROWS, 2, 1), ROWS);
  });
  it('reads a copied block: tabs and lines, quoted cells whole', () => {
    assert.deepEqual(clipboardCells('a\tb\r\nc\td\r\n'), [['a', 'b'], ['c', 'd']]);
    assert.deepEqual(clipboardCells('"two\nlines"\t"say ""hi"""'), [['two\nlines', 'say "hi"']]);
    assert.deepEqual(clipboardCells('a\t\n'), [['a', '']]);
  });
  it('pastes a block, adding rows, skipping the id column and what falls outside', () => {
    const a = pasteCells(ROWS, 2, 0, '2 CA BN\t10061000161211020000\t2\tnot-an-id\textra\n3 BN\t10061000161211000000');
    assert.deepEqual(a[2], ['2 CA BN', '10061000161211020000', 2, 'u-2']);
    assert.deepEqual(a[3], ['3 BN', '10061000161211000000', '', '']);
  });
  it('counts changed cells as a workbook compares them', () => {
    assert.equal(cellsChanged(ROWS, ROWS), 0);
    assert.equal(cellsChanged(ROWS, insertRow(ROWS, 2)), 0, 'an empty row is not a change');
    assert.equal(cellsChanged(ROWS, setCell(setCell(ROWS, 1, 0, 'A'), 2, 2, '3')), 2);
  });
});

describe('sheet edits through the workbook plan', () => {
  let n = 0;
  const newId = (p) => `${p}-s-${++n}`;
  async function open() {
    const h = createHarness();
    okValue(await h.dispatch('orbat.create', { name: '21 BDE', units: [{ label: '1 BN', sidc: '10061000161211000000' }, { label: '2 BN', sidc: '10061000161211000000' }] }));
    okValue(await h.dispatch('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', why: 'Event matrix', status: 'RFI' }] }));
    return h;
  }
  const sheetsOf = async (h) => workbookSheets(okValue(await h.query('project.export')), { savedAt: '2026-12-05T00:00:00.000Z' });

  it('lists the sheets to edit: not README or _data; Weapons to read only', async () => {
    const list = editableSheets(await sheetsOf(await open()));
    const names = list.map((s) => s.name);
    assert.ok(names.includes('Gaps') && names.includes('ORBAT_21_BDE'), names.join());
    assert.ok(!names.includes('README') && !names.includes('_data'));
    assert.equal(list.find((s) => s.name === 'Weapons').readOnly, true);
    assert.equal(list.find((s) => s.name === 'Gaps').readOnly, false);
  });
  it('sheets as written are no edit; an edited one is planned, shown and applied to the open project', async () => {
    const h = await open();
    const sheets = await sheetsOf(h);
    assert.deepEqual(planWorkbook(sheets, { newId }).edited, []);
    const orbat = sheets.find((s) => s.name === 'ORBAT_21_BDE');
    const col = orbat.rows[0].indexOf('label');
    let rows = setCell(orbat.rows, 1, col, '1 CA BN');
    rows = pasteCells(rows, 3, col, `3 BN\t10061000161211000000`);
    const plan = planWorkbook(sheets.map((s) => (s === orbat ? { ...s, rows } : s)), { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['ORBAT_21_BDE']);
    const preview = previewPlan(plan);
    assert.deepEqual(preview.orbats[0].added, ['3 BN']);
    assert.deepEqual(preview.orbats[0].changed, ['1 CA BN']);
    const result = await applyPlan(clientOf(h), plan, { fileName: 'Sheets' });
    assert.equal(result.ok, true, JSON.stringify(result.problems));
    const after = okValue(await h.query('project.export'));
    assert.deepEqual(after.orbats[0].units.map((u) => u.label), ['1 CA BN', '2 BN', '3 BN']);
    assert.deepEqual(planWorkbook(await sheetsOf(h), { newId }).edited, [], 'the sheets as now written are no edit');
  });
  it('a mistake is named by sheet, row and column, and nothing is applied', async () => {
    const h = await open();
    const sheets = await sheetsOf(h);
    const orbat = sheets.find((s) => s.name === 'ORBAT_21_BDE');
    const rows = setCell(orbat.rows, 2, orbat.rows[0].indexOf('sidc'), 'not a code');
    const plan = planWorkbook(sheets.map((s) => (s === orbat ? { ...s, rows } : s)), { newId });
    assert.equal(plan.problems.length, 1);
    assert.deepEqual([plan.problems[0].tab, plan.problems[0].row, plan.problems[0].column], ['ORBAT_21_BDE', 3, 'sidc']);
  });
});

describe('rows from the command line (D146)', async () => {
  const { findRow, sheetChanges, rowsAsText } = await import('../../../src/adapters/files/sheet-edits.js');
  const rows = [['label', 'task', 'id'], ['1/A', 'Block', 'u1'], ['2/A', 'Block', 'u2'], ['A CO', 'Defend', 'u3'], ['2', '', 'u4']];
  it('finds a row by its name, its number, or the start of its name', () => {
    assert.deepEqual(findRow(rows, '1/a'), { r: 1 });
    assert.deepEqual(findRow(rows, '4'), { r: 3 });
    assert.deepEqual(findRow(rows, '2'), { r: 4 }, 'a name wins over a number');
    assert.deepEqual(findRow(rows, 'A'), { r: 3 });
    assert.match(findRow(rows, '9').error, /there is no row 9 \(rows 2 to 5\)/);
    assert.match(findRow(rows, 'B CO').error, /no row is named "B CO"/);
    assert.match(findRow([...rows, ['1/A', '', '']], '1/A').error, /could be rows 2, 6/);
  });
  it('lists what was added, changed and removed, matching rows by id', () => {
    const after = [rows[0], ['1/A', 'Screen', 'u1'], ['A CO', 'Defend', 'u3'], ['2', '', 'u4'], ['3/A', 'Block', '']];
    assert.deepEqual(sheetChanges(rows, after), [
      { action: 'change', row: 2, name: '1/A', cells: [{ column: 'task', from: 'Block', to: 'Screen' }] },
      { action: 'add', row: 5, name: '3/A', cells: [{ column: 'label', from: '', to: '3/A' }, { column: 'task', from: '', to: 'Block' }] },
      { action: 'remove', row: null, name: '2/A', cells: [] },
    ]);
    assert.deepEqual(sheetChanges(rows, rows), []);
  });
  it('writes the rows as lines, without the app\'s own columns or empty ones', () => {
    assert.deepEqual(rowsAsText([['label', 'task', 'note', 'id'], ['1/A', 'Block', '', 'u1'], ['A CO', 'Defend the high ground east of the line', '', 'u3']], { width: 12 }),
      ['row  label  task', '2    1/A    Block', '3    A CO   Defend the …']);
  });
});
