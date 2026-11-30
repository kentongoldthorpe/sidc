// The workbook reader and writer (docs/WORKBOOK.md): our own files round-trip, and files written by
// other programs (openpyxl; LibreOffice, which re-saved it) read as they show.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeXlsx, readXlsx, parseXml, XlsxError } from '../../../src/adapters/files/xlsx.js';

const fixture = (name) => new Uint8Array(readFileSync(new URL(`../../fixtures/xlsx/${name}`, import.meta.url)));

describe('xlsx', () => {
  it('round-trips sheets of text, numbers and booleans, hidden sheets, gaps and awkward text', async () => {
    const sheets = [
      { name: 'Units & lines', header: 'UNCLASSIFIED', freeze: 1, textColumns: [1], widths: [20, 22], rows: [['coa', 'mgrs', 'n', 'ok'], ['COA 1', '18S UJ 2348 0648', 38.8895172, true], ['Ü & <x> "q"\nline 2', '', -0.5, false], [], ['', '', '', 'gap']] },
      { name: '_data', hidden: true, rows: [['x'.repeat(32767)], ['\u0001control\u0002 chars dropped']] },
    ];
    const bytes = await writeXlsx(sheets);
    const back = await readXlsx(bytes);
    assert.deepEqual(back.sheets.map((s) => [s.name, s.hidden]), [['Units & lines', false], ['_data', true]]);
    assert.deepEqual(back.sheets[0].rows, [['coa', 'mgrs', 'n', 'ok'], ['COA 1', '18S UJ 2348 0648', 38.8895172, true], ['Ü & <x> "q"\nline 2', '', -0.5, false], [], ['', '', '', 'gap']]);
    assert.equal(back.sheets[1].rows[0][0].length, 32767);
    assert.equal(back.sheets[1].rows[1][0], 'control chars dropped');
  });

  it('reads a workbook written by openpyxl: shared strings, rich text, a formula with no value, a date, a hidden sheet', async () => {
    const { sheets } = await readXlsx(fixture('openpyxl.xlsx'));
    assert.deepEqual(sheets.map((s) => [s.name, s.hidden]), [['Units & lines', false], ['Forecast', false], ['_data', true]]);
    assert.deepEqual(sheets[0].rows[2], ['COA 1', '18S UJ 2348 0648', '1 MRC', 38.8895172, true]);
    assert.deepEqual(sheets[0].rows[3], ['COA 1', '18S UJ 2410 0702', 'Ü & <x> "q"', 38.9, false]);
    assert.equal(sheets[0].rows[4][2], 'rich text');
    assert.deepEqual(sheets[0].rows[6], ['', '', '', '', 'gap']);
    assert.equal(typeof sheets[1].rows[1][0], 'number', 'a date is a serial number (the workbook layer reads it)');
    assert.equal(sheets[2].rows[0][0].length, 32000);
  });

  it('reads the same workbook as LibreOffice saves it (deflated, its own XML), with the formula\'s value', async () => {
    const { sheets } = await readXlsx(fixture('libreoffice.xlsx'));
    assert.deepEqual(sheets[0].rows[2], ['COA 1', '18S UJ 2348 0648', '1 MRC', 38.8895172, true]);
    assert.equal(sheets[0].rows[4][2], 'rich text');
    assert.equal(sheets[0].rows[4][3], 3);
    assert.equal(sheets[2].hidden, true);
  });

  it('refuses what is not a workbook, and sheet names Excel would not take', async () => {
    await assert.rejects(readXlsx(new TextEncoder().encode('date,period\n')), XlsxError);
    const good = await writeXlsx([{ name: 'A', rows: [['x']] }]);
    await assert.rejects(readXlsx(good.subarray(0, good.length - 30)), XlsxError);
    await assert.rejects(writeXlsx([{ name: 'a/b', rows: [] }]), XlsxError);
    await assert.rejects(writeXlsx([{ name: 'A', rows: [] }, { name: 'a', rows: [] }]), XlsxError);
    await assert.rejects(writeXlsx([{ name: 'x'.repeat(32), rows: [] }]), XlsxError);
    assert.throws(() => parseXml('<a><b></a>'), XlsxError);
  });
});
