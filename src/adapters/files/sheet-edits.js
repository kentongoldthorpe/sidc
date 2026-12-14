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
//   findRow(rows, ref, keyColumn)      → { r } | { error }: a row by its name, or its number in the sheet (D146)
//   sheetChanges(before, after, key)   → [{ action: 'add'|'change'|'remove', row, name, cells }]
//   rowsAsText(rows, options)          → the rows as lines of text, columns in line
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

/**
 * The row a person names on the command line (D146): the text of its key column exactly, else its
 * number in the sheet (the heading is row 1), else the only row whose key starts with the text.
 * @returns {{ r: number } | { error: string }}
 */
export function findRow(rows, ref, keyColumn = 0) {
  const want = lower(ref);
  if (!want) return { error: 'name a row' };
  const keys = rows.map((row, r) => (r ? lower(cellText(row[keyColumn])) : null));
  const rowsOf = (test) => keys.flatMap((k, r) => (r && test(k) ? [r] : []));
  const several = (found) => ({ error: `"${ref}" could be rows ${found.slice(0, 8).map((r) => r + 1).join(', ')}${found.length > 8 ? ', …' : ''}: give the row's number` });
  const exact = rowsOf((k) => k === want);
  if (exact.length === 1) return { r: exact[0] };
  if (exact.length > 1) return several(exact);
  if (/^\d+$/.test(want)) { const r = Number(want) - 1; return r >= 1 && r < rows.length ? { r } : { error: `there is no row ${want} (rows 2 to ${rows.length})` }; }
  const starts = rowsOf((k) => k.startsWith(want));
  if (starts.length === 1) return { r: starts[0] };
  return starts.length ? several(starts) : { error: `no row is named "${ref}" (show lists them)` };
}

/**
 * What differs between a sheet as written and as edited. Rows are matched by their id where the
 * sheet has one (a new row has none), else by their place.
 * @returns {{ action: 'add'|'change'|'remove', row: number|null, name: string, cells: { column: string, from: string, to: string }[] }[]}
 */
export function sheetChanges(before, after, keyColumn = 0) {
  const head = (after[0] ?? before[0] ?? []).map(cellText);
  const idAt = head.findIndex((h) => lower(h) === 'id');
  const name = (row) => cellText(row?.[keyColumn]);
  const cellsOf = (was, now) => head.flatMap((column, c) => (cellText(was?.[c]) === cellText(now?.[c]) ? [] : [{ column, from: cellText(was?.[c]), to: cellText(now?.[c]) }]));
  const blank = (row) => !row || row.every((x) => cellText(x) === '');
  const out = [];
  const byId = idAt >= 0 ? new Map(before.slice(1).filter((row) => cellText(row[idAt])).map((row) => [cellText(row[idAt]), row])) : null;
  const seen = new Set();
  after.slice(1).forEach((row, i) => {
    const r = i + 2;
    const was = byId ? byId.get(cellText(row[idAt])) : before[i + 1];
    if (byId && was) seen.add(cellText(row[idAt]));
    if (!was) { if (!blank(row)) out.push({ action: 'add', row: r, name: name(row), cells: cellsOf(null, row).filter((x) => x.to) }); return; }
    const cells = cellsOf(was, row);
    if (cells.length) out.push({ action: 'change', row: r, name: name(row) || name(was), cells });
  });
  const gone = byId ? [...byId.entries()].filter(([id]) => !seen.has(id)).map(([, row]) => row) : before.slice(after.length);
  for (const row of gone) if (!blank(row)) out.push({ action: 'remove', row: null, name: name(row), cells: [] });
  return out;
}

/** The rows as lines of text for the command line: columns in line, empty columns left out, long cells cut. */
export function rowsAsText(rows, { width = 22, most = 60 } = {}) {
  if (!rows.length) return [];
  const body = rows.slice(1);
  const keep = rows[0].map((h, c) => c).filter((c) => !lockedColumn(rows[0][c]) && body.some((row) => cellText(row[c]) !== ''));
  const cut = (x) => (x.length > width ? `${x.slice(0, width - 1)}…` : x);
  const table = [['row', ...keep.map((c) => cellText(rows[0][c]))], ...body.slice(0, most).map((row, i) => [String(i + 2), ...keep.map((c) => cut(cellText(row[c])))])];
  const widths = table[0].map((_, c) => Math.max(...table.map((row) => row[c].length)));
  const lines = table.map((row) => row.map((x, c) => x.padEnd(widths[c])).join('  ').trimEnd());
  if (body.length > most) lines.push(`… and ${body.length - most} more rows`);
  return lines;
}
