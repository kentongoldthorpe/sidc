// A workbook as a folder (D76): one file per sheet. A sheet is a CSV named after it (Gaps.csv is the
// Gaps sheet), so it can be made and edited in Notepad where there is no Excel; an .xlsx in the folder
// brings all its sheets. Together they are read exactly as a workbook's sheets are (planWorkbook):
// the same names, columns, preview and apply.
//
//   readSheetFiles(files, { newId, fileName })   → { plan } | { problems, plan? }
//   folderFiles(sheets)                          → [{ name: 'Gaps.csv', text }]   (workbookSheets → files)
//   folderZip(files)                             → Uint8Array                      (where a folder cannot be written)
//
// A CSV is read in place of the sheet of the same name in a workbook beside it: the loose file is the
// one being worked on. Two workbooks with the same sheet is a problem (which one is meant?).
import { readXlsx, writeZip, XlsxError } from './xlsx.js';
import { readCsv, writeCsv, undefuse } from './csv.js';
import { planWorkbook, TABS } from './workbook.js';

const NUMERIC = /^-?\d+(?:\.\d+)?$/;
// A number as a sheet would hold it (so a long decimal compares as it was written); a long run of digits (a symbol code) stays text.
export const asWritten = (v) => (typeof v === 'string' && NUMERIC.test(v) && String(Number(v)) === v && !/^-?\d{16,}$/.test(v) ? Number(v) : v);
const key = (name) => name.trim().toLowerCase();
/** The project itself in a field desk: named so that nobody opens it to edit (D122). A desk saved before has _data.csv, read the same. */
export const DATA_FILE = '_do not edit (app data).csv';
const isDataFile = (name) => key(name) === key(DATA_FILE);
const baseName = (name) => name.replace(/^.*[\\/]/, '');

/**
 * @param {{ name: string, bytes: Uint8Array }[]} files the folder's files (others than .csv and .xlsx are left out)
 * @returns {Promise<{ plan: object } | { problems: object[], plan?: object }>}
 */
export async function readSheetFiles(files, { newId, fileName = 'folder' }) {
  const problems = [];
  const notes = [];
  const fromBooks = new Map(); // sheet key → { sheet, file }
  const fromCsv = new Map();
  const skipped = [];
  let dataFrom = null;
  const sorted = [...files].map((f) => ({ ...f, name: baseName(f.name) })).filter((f) => !/^(~\$|\.)/.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  const hasDataFile = sorted.some((f) => isDataFile(f.name));
  for (const file of sorted) {
    if (hasDataFile && key(file.name) === key(`${TABS.data}.csv`)) continue; // left from before the file was renamed: the new one is the project
    if (/\.xlsx$/i.test(file.name)) {
      let sheets;
      try { ({ sheets } = await readXlsx(file.bytes)); } catch (e) {
        if (!(e instanceof XlsxError)) throw e;
        problems.push({ tab: '', row: 0, column: '', reason: `${file.name} is ${e.message}` }); continue;
      }
      const hasData = sheets.some((s) => s.name === TABS.data);
      for (const sheet of sheets) {
        const k = key(sheet.name);
        if (k === key(TABS.data) || k === key(TABS.readme)) { // the project itself: from one workbook only
          if (k === key(TABS.data) && dataFrom && dataFrom !== file.name) { problems.push({ tab: TABS.data, row: 0, column: '', reason: `both ${dataFrom} and ${file.name} are COA Builder workbooks: keep one in the folder` }); continue; }
          if (k === key(TABS.data)) dataFrom = file.name;
          if (!hasData || fromBooks.has(k)) continue;
        } else if (fromBooks.has(k)) { problems.push({ tab: sheet.name, row: 0, column: '', reason: `is in both ${fromBooks.get(k).file} and ${file.name}` }); continue; }
        fromBooks.set(k, { sheet, file: file.name });
      }
    } else if (/\.csv$/i.test(file.name)) {
      const name = isDataFile(file.name) ? TABS.data : file.name.replace(/\.csv$/i, '');
      const read = readCsv(new TextDecoder().decode(file.bytes));
      if (!read.ok) { problems.push({ tab: name, row: read.line, column: '', reason: `${file.name}: ${read.reason}` }); continue; }
      // A number is read as a number, as from a workbook (so a long decimal compares as it was written); a symbol code stays text.
      const rows = read.rows.map((r) => r.cells.map((c) => asWritten(undefuse(c))));
      fromCsv.set(key(name), { sheet: { name, hidden: key(name) === key(TABS.data), rows }, file: file.name });
    } else skipped.push(file.name);
  }
  if (!fromBooks.size && !fromCsv.size) {
    return { problems: [...problems, { tab: '', row: 0, column: '', reason: 'there is no .csv or .xlsx file here' }] };
  }
  const replaced = [...fromCsv.keys()].filter((k) => fromBooks.has(k) && k !== key(TABS.readme));
  if (replaced.length) notes.push(`Read from the CSV file in place of the workbook's sheet: ${replaced.map((k) => fromCsv.get(k).file).join(', ')}.`);
  if (skipped.length) notes.push(`Not read (not .csv or .xlsx): ${skipped.slice(0, 8).join(', ')}${skipped.length > 8 ? ', …' : ''}.`);
  const sheets = [...new Map([...fromBooks, ...fromCsv]).values()].map((x) => x.sheet);
  const plan = planWorkbook(sheets, { newId, fileName });
  plan.notes.unshift(...notes);
  plan.problems.unshift(...problems);
  return plan.problems.length ? { problems: plan.problems, plan } : { plan };
}

/** workbookSheets(project) as one CSV per sheet (the hidden _data too: it is the project, and how edits are told from what was written). */
export function folderFiles(sheets) {
  const cell = asWritten; // a number written as text stays a number (no apostrophe before a minus), when it reads back the same: a 20-digit symbol code does not
  return sheets.map((s) => ({ name: s.name === TABS.data ? DATA_FILE : `${s.name}.csv`, text: writeCsv((s.rows[0] ?? []).map(cell), s.rows.slice(1).map((r) => r.map(cell))) }));
}

/** The folder's files as one zip, for a browser that cannot write a folder. */
export const folderZip = (files) => writeZip(files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) })));
