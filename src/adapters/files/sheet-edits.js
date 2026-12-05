// Editing a workbook's sheets in the app (D103): the grid of the Sheets workspace works on the same
// rows a workbook holds, so its edits are read, shown and applied as a workbook's are (planWorkbook).
// Pure: rows in, new rows out (a row that did not change is the same array).
//
//   editableSheets(sheets)             → the sheets a person edits (not README, not _data), with readOnly
//   lockedColumn(name)                 → true for the columns the app owns (id, unit_id)
//   setCell(rows, r, c, text)          → rows with that cell typed
//   insertRow(rows, at) / deleteRow(rows, r) / moveRow(rows, r, by)
//   pasteCells(rows, r, c, text)       → rows with a block (tabs between cells, lines between rows) put there
//   cellsChanged(before, after)        → how many cells differ, as a workbook compares them
import { TABS, cellText } from './workbook.js';
import { asWritten } from './sheet-folder.js';

const LOCKED = Object.freeze(['id', 'unit_id']);
const READ_ONLY = Object.freeze([TABS.weapons]);
const lower = (s) => String(s ?? '').trim().toLowerCase();

export const lockedColumn = (name) => LOCKED.includes(lower(name));

/** @param {{ name: string, hidden?: boolean, rows: any[][] }[]} sheets as workbookSheets gives them */
export function editableSheets(sheets) {
  return sheets.filter((s) => !s.hidden && lower(s.name) !== lower(TABS.readme) && lower(s.name) !== lower(TABS.data))
    .map((s) => ({ name: s.name, rows: s.rows, readOnly: READ_ONLY.some((n) => lower(n) === lower(s.name)) }));
}

/** What a person typed, as a sheet would hold it: trimmed; a number as a number; a long symbol code as text. */
const typed = (text) => asWritten(String(text ?? '').replace(/\r/g, '').trim());
const widthOf = (rows) => rows[0]?.length ?? 0;
const editable = (rows, r, c) => r >= 1 && c >= 0 && c < widthOf(rows) && !lockedColumn(rows[0][c]);

export function setCell(rows, r, c, text) {
  if (!editable(rows, r, c) || r > rows.length) return rows;
  const value = typed(text);
  const row = rows[r] ?? [];
  if (cellText(row[c]) === cellText(value) && r < rows.length) return rows;
  const next = Array.from({ length: Math.max(widthOf(rows), row.length) }, (_, i) => row[i] ?? '');
  next[c] = value;
  return r < rows.length ? rows.map((x, i) => (i === r ? next : x)) : [...rows, next];
}

/** A new empty row before row `at` (after the last when `at` is past it). Its id is empty: a new item. */
export function insertRow(rows, at) {
  if (!rows.length) return rows;
  const i = Math.max(1, Math.min(at, rows.length));
  return [...rows.slice(0, i), Array.from({ length: widthOf(rows) }, () => ''), ...rows.slice(i)];
}

export const deleteRow = (rows, r) => (r >= 1 && r < rows.length ? rows.filter((_, i) => i !== r) : rows);

/** Row r one place up (by -1) or down (by 1): the two rows change places. Never the header. */
export function moveRow(rows, r, by) {
  const to = r + by;
  if (r < 1 || to < 1 || r >= rows.length || to >= rows.length || to === r) return rows;
  const next = [...rows];
  [next[r], next[to]] = [next[to], next[r]];
  return next;
}

/** Clipboard text as cells: lines are rows, tabs are cells; a quoted cell (as Excel copies one with a line break) is read whole. */
export function clipboardCells(text) {
  const out = [];
  let row = []; let cell = ''; let quoted = false;
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** Put a copied block with its top-left cell at (r, c): rows are added as needed; cells past the last column, and the app's own columns, are left out. */
export function pasteCells(rows, r, c, text) {
  let next = rows;
  clipboardCells(text).forEach((cells, i) => {
    while (r + i > next.length) next = insertRow(next, next.length);
    cells.forEach((value, j) => { next = setCell(next, r + i, c + j, value); });
  });
  return next;
}

const meaningful = (rows) => rows.map((r) => r.map(cellText)).map((r) => { while (r.length && r.at(-1) === '') r.pop(); return r; }).filter((r) => r.length);

/** Cells that differ, as a workbook compares them (empty rows and trailing empty cells do not count). */
export function cellsChanged(before, after) {
  const a = meaningful(before); const b = meaningful(after);
  let n = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? []; const y = b[i] ?? [];
    for (let j = 0; j < Math.max(x.length, y.length); j += 1) if ((x[j] ?? '') !== (y[j] ?? '')) n += 1;
  }
  return n;
}
