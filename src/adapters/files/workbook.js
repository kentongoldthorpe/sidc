// The workbook (docs/WORKBOOK.md, D51): a project as an Excel workbook, the file that holds the work.
// The app is the engine; the workbook is the state.
//
//   README     what this is, the marking, how to use the tabs
//   COAs       one row per COA: name and description (editable), version, counts
//   Units      one row per unit, the CSV import columns, and its id (editable)
//   Lines      one row per line, area, ring or sector, the worksheet columns, and its id (editable)
//   Weapons    weapons per unit (to read; edited in the app)
//   Forecast   weather periods, one forecast after another (editable)
//   Light      light data (editable)
//   AO         the area of operations, one row per corner (editable; no rows: no AO)
//   _data      hidden: the project file itself (docs/PROJECT-FORMAT.md), in chunks, and a hash of each
//              tab as written. Do not edit.
//
// Opening: the project comes from _data, exactly. A tab whose cells differ from what was written is an
// edit: each row with an id changes only the cells that were changed, a row without one is a new
// item, an item whose row was deleted is removed. planWorkbook gives the result per COA (as content,
// for a sync package and its preview) and per forecast; nothing is applied here. A workbook with no
// _data (made by hand, or from the empty one) is all new items.
import { readCsv, writeCsv } from './csv.js';
import { CSV_COLUMNS } from './coa-data.js';
import { readWeatherCsv, writeForecastCsv, writeLightCsv, FORECAST_CSV_COLUMNS, LIGHT_CSV_COLUMNS } from './weather-csv.js';
import { KIND_CODES, SIDE_CODES } from '../export/worksheets.js';
import { mgrsOf } from '../../domain/mgrs.js';
import { parseSymbolFields, MODIFIER_NAMES } from '../../domain/map-symbol.js';
import { parseNewGraphic } from '../../domain/graphic.js';
import { parseCoaContent } from '../../domain/coa.js';
import { coaFingerprint, fnv1a64 } from '../../domain/coa-changes.js';
import { treeHashes } from '../../domain/coa-tree.js';
import { readTypedPoints } from '../../domain/typed-points.js';

export const WORKBOOK_FORMAT = 'coa-builder/workbook';
export const WORKBOOK_VERSION = 1;
export const TABS = Object.freeze({ readme: 'README', coas: 'COAs', units: 'Units', lines: 'Lines', weapons: 'Weapons', forecast: 'Forecast', light: 'Light', ao: 'AO', data: '_data' });
const CHUNK = 30000; // characters per _data cell (Excel's limit is 32 767)

export const COA_COLUMNS = Object.freeze(['coa', 'description', 'version', 'units', 'lines', 'id']);
export const UNIT_COLUMNS = Object.freeze([...CSV_COLUMNS, 'id']);
export const LINE_COLUMNS = Object.freeze(['coa', 'label', 'kind', 'side', 'color', 'annotation', 'points', 'radius', 'minRadius', 'bearing', 'arc', 'id']);
export const WEAPON_COLUMNS = Object.freeze(['coa', 'unit', 'weapon', 'role', 'maxRange', 'minRange', 'arc', 'unit_id']);
export const FORECAST_COLUMNS = Object.freeze(['forecast', ...FORECAST_CSV_COLUMNS]);
export const LIGHT_COLUMNS = Object.freeze(['forecast', ...LIGHT_CSV_COLUMNS]);
export const AO_COLUMNS = Object.freeze(['name', 'point', 'mgrs', 'lat', 'lng']);
const TEXT_COLUMNS = Object.freeze({ // kept as text when typed into (Excel would make numbers or dates of them)
  [TABS.coas]: ['coa', 'id'], [TABS.units]: ['coa', 'sidc', 'mgrs', 'label', 'dtg', 'quantity', 'id'], [TABS.lines]: ['coa', 'label', 'points', 'id'],
  [TABS.forecast]: ['forecast', 'date', 'period'], [TABS.ao]: ['name', 'mgrs'], [TABS.light]: ['forecast', 'date', 'bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset'],
});

/**
 * A cell as text, the way rows are compared: numbers at the 15 significant digits spreadsheets keep
 * (so a workbook saved again by Excel or LibreOffice is not "edited"), true/false, trimmed.
 */
export const cellText = (v) => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE')
  : typeof v === 'number' ? String(Number(v.toPrecision(15))) : String(v).trim());
const hashRows = (rows) => fnv1a64(JSON.stringify(rows.map((r) => r.map(cellText)).map((r) => { while (r.length && r.at(-1) === '') r.pop(); return r; }).filter((r) => r.length))).toString(16);

// ---- writing ----

const SIDE_OF = Object.fromEntries(Object.entries(SIDE_CODES).map(([c, s]) => [s, c]));
const CODE_OF = Object.fromEntries(Object.entries(KIND_CODES).map(([c, k]) => [k, c]));
const pointText = (p) => mgrsOf(p) ?? `${p.lat} ${p.lng}`;

export function unitRow(coaName, s) {
  const cells = { coa: coaName, sidc: s.sidc, lat: s.position.lat, lng: s.position.lng, mgrs: mgrsOf(s.position) ?? '', label: s.label ?? '', ...s.modifiers, facing: s.facing ?? '', hvt: s.hvt ? 'X' : '', id: s.id };
  return UNIT_COLUMNS.map((c) => cells[c] ?? '');
}
export function lineRow(coaName, g) {
  const where = g.points ?? (g.center ? [g.center] : []);
  const cells = { coa: coaName, label: g.label ?? '', kind: CODE_OF[g.kind] ?? g.kind, side: SIDE_OF[g.side] ?? g.side, color: g.color ?? '', annotation: g.annotation ?? '',
    points: where.map(pointText).join('; '), radius: g.radius ?? '', minRadius: g.minRadius ?? '', bearing: g.bearing ?? '', arc: g.arc ?? '', id: g.id };
  return LINE_COLUMNS.map((c) => cells[c] ?? '');
}
const csvRows = (text) => { const r = readCsv(text.replace(/^﻿/, '')); return r.ok ? r.rows.map((x) => x.cells) : []; };
const forecastRows = (f) => csvRows(writeForecastCsv(f)).slice(1).map((r) => [f.name, ...r]);
const lightRows = (f) => csvRows(writeLightCsv(f)).slice(1).map((r) => [f.name, ...r]);
const NUMERIC = /^-?\d+(?:\.\d+)?$/;
/** Numbers as numbers in the sheet (except in text columns), so Excel shows them as numbers. */
const typed = (tab, columns) => (row) => row.map((v, i) => (typeof v === 'string' && NUMERIC.test(v) && !TEXT_COLUMNS[tab]?.includes(columns[i]) ? Number(v) : v));

const aoRows = (ao) => (ao ? ao.points.map((p, i) => [ao.name ?? '', i + 1, mgrsOf(p) ?? '', p.lat, p.lng]) : []);

/** The tabs as rows (header first), from a project file. */
export function workbookTabs(project) {
  const coas = project.coas ?? [];
  const forecasts = project.weatherForecasts ?? [];
  return {
    [TABS.coas]: [COA_COLUMNS, ...coas.map((c) => [c.name, c.description ?? '', coaFingerprint(c), c.symbols.length, c.graphics.length, c.id])],
    [TABS.units]: [UNIT_COLUMNS, ...coas.flatMap((c) => c.symbols.map((s) => unitRow(c.name, s)))],
    [TABS.lines]: [LINE_COLUMNS, ...coas.flatMap((c) => c.graphics.map((g) => lineRow(c.name, g)))],
    [TABS.weapons]: [WEAPON_COLUMNS, ...coas.flatMap((c) => c.symbols.flatMap((s) => (s.weapons ?? []).map((w) => [c.name, s.label, w.name ?? '', w.role ?? '', w.maxRange ?? '', w.minRange ?? '', w.arc ?? '', s.id])))],
    [TABS.forecast]: [FORECAST_COLUMNS, ...forecasts.flatMap(forecastRows)],
    [TABS.light]: [LIGHT_COLUMNS, ...forecasts.flatMap(lightRows)],
    [TABS.ao]: [AO_COLUMNS, ...aoRows(project.settings?.ao)],
  };
}
const EDITABLE = Object.freeze([TABS.coas, TABS.units, TABS.lines, TABS.forecast, TABS.light]);

/**
 * The workbook's sheets, for writeXlsx.
 * @param {object} project a project file (project.export)
 * @param {{ savedAt: string }} options
 */
export function workbookSheets(project, { savedAt }) {
  const marking = project.header?.classification ?? 'UNCLASSIFIED';
  const printHeader = `${marking} // ${project.name}`;
  const tabs = workbookTabs(project);
  const json = JSON.stringify(project);
  const chunks = [];
  for (let i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
  const hashes = Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, hashRows(rows.map((r) => r.map(cellText)))]));
  const readme = [
    [`COA Builder workbook: ${project.name}`], ['Marking', marking], ['Saved', savedAt], ['Application', project.header?.application ?? ''], [],
    ['This file holds the work. Open it in COA Builder (Open workbook…) to carry on; save it from there.'],
    ['The tabs can be edited here too: change a cell, add a row (leave its id empty) or delete a row. COA Builder shows every change, and applies it only when you say.'],
    ['Do not rename the tabs or the columns, and do not change the id column. The hidden _data tab is the project itself: do not edit it.'],
    [],
    ['Tab', 'Holds', 'Edit here?'],
    [TABS.coas, 'One row per COA: name, description; its version (as on paper) and counts', 'Name and description; a new row adds a COA'],
    [TABS.units, 'One row per unit: grid (mgrs) or lat/lng, symbol code, name and text', 'Yes'],
    [TABS.lines, 'One row per line or area. Kind: PL BDY AXIS RTE LN OBJ AA EA AREA RING SECT; side F H N U; points: grids separated by ; (a ring or sector: its centre)', 'Yes'],
    [TABS.weapons, 'Weapons of each unit', 'No: in the app'],
    [TABS.forecast, 'Weather periods, by forecast', 'Yes'],
    [TABS.light, 'Light data, by forecast', 'Yes'],
    [TABS.ao, 'The area of operations: one row per corner, in order (grid, or lat and lng)', 'Yes; delete every row for none'],
    [],
    ['Threat models, unit templates, critical values and slide settings are in the file too (in _data): edit them in the app.'],
  ];
  const sheet = (name, rows, widths) => {
    const columns = rows[0] ?? [];
    return { name, header: printHeader, freeze: 1, widths, textColumns: (TEXT_COLUMNS[name] ?? []).map((c) => columns.indexOf(c)).filter((i) => i >= 0), rows: [rows[0], ...rows.slice(1).map(typed(name, columns))] };
  };
  return [
    { name: TABS.readme, header: printHeader, widths: [16, 90, 30], rows: readme },
    sheet(TABS.coas, tabs[TABS.coas], [24, 40, 12, 8, 8, 40]),
    sheet(TABS.units, tabs[TABS.units], [16, 22, 12, 12, 20, 16, ...Array(CSV_COLUMNS.length - 6).fill(12), 40]),
    sheet(TABS.lines, tabs[TABS.lines], [16, 16, 8, 6, 10, 16, 60, 10, 10, 10, 10, 40]),
    sheet(TABS.weapons, tabs[TABS.weapons], [16, 16, 16, 12, 10, 10, 8, 40]),
    sheet(TABS.forecast, tabs[TABS.forecast], [16, 12, 8]),
    sheet(TABS.light, tabs[TABS.light], [16, 12]),
    sheet(TABS.ao, tabs[TABS.ao], [20, 8, 22, 14, 14]),
    { name: TABS.data, hidden: true, rows: [[WORKBOOK_FORMAT, WORKBOOK_VERSION], ['tabs', JSON.stringify(hashes)], ...chunks.map((c) => ['json', c])] },
  ];
}

// ---- reading ----

/** The project and tab hashes from _data, or null when there is no _data. Throws Error for a damaged one. */
function readData(sheet) {
  if (!sheet) return null;
  const [head, tabs, ...rest] = sheet.rows;
  if (head?.[0] !== WORKBOOK_FORMAT) throw new Error('its _data tab is not a COA Builder workbook\'s');
  if (head[1] !== WORKBOOK_VERSION) throw new Error(`it is workbook version ${head[1]}; this app reads version ${WORKBOOK_VERSION}`);
  try {
    return { hashes: JSON.parse(tabs[1]), project: JSON.parse(rest.filter((r) => r[0] === 'json').map((r) => r[1]).join('')) };
  } catch {
    throw new Error('its _data tab is damaged (was it edited?)');
  }
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
/** A date typed into Excel arrives as a serial number; a time as a fraction of a day. */
const dateCell = (v) => (typeof v === 'number' && v > 20000 && v < 80000 ? new Date(EXCEL_EPOCH + Math.round(v) * 86400000).toISOString().slice(0, 10) : cellText(v));
const timeCell = (v) => {
  if (typeof v === 'number' && v >= 0 && v < 1) { const m = Math.round(v * 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`; }
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 2400) return String(v).padStart(4, '0');
  return cellText(v);
};

/** A tab as { columns, rows: [{ line, cells: { column: text } }] }, or null when it is not there. */
function tabOf(sheets, name, problems) {
  const sheet = sheets.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  if (!sheet) return null;
  const [head = [], ...body] = sheet.rows;
  const columns = head.map((h) => cellText(h));
  const rows = [];
  body.forEach((r, i) => {
    if (!r.some((v) => cellText(v) !== '')) return;
    const cells = {};
    columns.forEach((c, j) => {
      if (!c) return;
      const v = r[j];
      cells[c] = c === 'date' ? dateCell(v) : ['bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset'].includes(c) ? timeCell(v) : cellText(v);
    });
    if (r.length > columns.length && r.slice(columns.length).some((v) => cellText(v) !== '')) problems.push({ tab: name, row: i + 2, column: '', reason: 'has cells past the last column' });
    rows.push({ line: i + 2, cells });
  });
  return { columns, rows, hash: hashRows([columns, ...body]) };
}

const BOOL = { x: true, '✓': true, true: true, yes: true, 1: true, '': false, false: false, no: false, 0: false };
const numberOrText = (t) => (NUMERIC.test(t) || /^-?\d*\.\d+(?:e[-+]?\d+)?$/i.test(t) ? Number(t) : t);
const readPoints = (text) => text.split(/\s*[;\n]\s*/).filter(Boolean).map((part) => {
  const ll = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(part);
  return ll ? { lat: Number(ll[1]), lng: Number(ll[2]) } : { mgrs: part };
});

/** A unit's fields from a row's cells (only `columns`), for parseSymbolFields. */
function unitFields(cells, columns, original) {
  const f = {};
  const has = (c) => columns.includes(c);
  if (has('sidc')) f.sidc = cells.sidc;
  // The grid wins when it was given (or changed); lat and lng otherwise. `columns` are the changed ones.
  const grid = has('mgrs') && cells.mgrs !== '';
  const latLng = (has('lat') || has('lng')) && ((cells.lat ?? '') !== '' || (cells.lng ?? '') !== '');
  if (grid) f.position = { mgrs: cells.mgrs };
  else if (latLng) f.position = { lat: numberOrText(cells.lat ?? ''), lng: numberOrText(cells.lng ?? '') };
  else if (has('mgrs') || has('lat') || has('lng')) f.position = { mgrs: '' };
  if (has('label')) f.label = cells.label;
  const mods = MODIFIER_NAMES.filter(has);
  if (mods.length) f.modifiers = { ...(original?.modifiers ?? {}), ...Object.fromEntries(mods.map((m) => [m, cells[m] ?? ''])) };
  if (f.modifiers) for (const m of Object.keys(f.modifiers)) if (f.modifiers[m] === '') delete f.modifiers[m];
  if (has('facing')) f.facing = cells.facing === '' ? null : numberOrText(cells.facing);
  if (has('hvt')) f.hvt = BOOL[(cells.hvt ?? '').toLowerCase()] ?? cells.hvt;
  return f;
}
const unitColumn = (field) => (field.startsWith('position.lat') ? 'lat' : field.startsWith('position.lng') ? 'lng' : field.startsWith('position') ? 'mgrs' : field.startsWith('modifiers.') ? field.split('.')[1] : field.split('.')[0]);

function lineFields(cells, columns) {
  const f = {};
  const has = (c) => columns.includes(c);
  if (has('kind')) f.kind = KIND_CODES[cells.kind.toUpperCase()] ?? cells.kind;
  if (has('side')) f.side = SIDE_CODES[cells.side.toUpperCase()] ?? (cells.side || 'friendly');
  for (const c of ['label', 'annotation']) if (has(c)) f[c] = cells[c];
  if (has('color') && cells.color !== '') f.color = cells.color;
  for (const c of ['radius', 'minRadius', 'bearing', 'arc']) if (has(c) && cells[c] !== '') f[c] = numberOrText(cells[c]);
  if (has('points')) f.points = readPoints(cells.points);
  return f;
}
const lineColumn = (field) => (/^(points|center)/.test(field) ? 'points' : field.split('.')[0]);

/**
 * What a workbook holds, and what its edited tabs change.
 * @param {{ name: string, hidden?: boolean, rows: any[][] }[]} sheets from readXlsx
 * @param {{ newId: (prefix: string) => string, fileName?: string }} options
 * @returns {{ project: object, edited: string[], coas: { id: string, name: string, before: object|null, after: object }[],
 *             forecasts: { name: string, id: string|null, periods?: object[], light?: object[] }[],
 *             problems: { tab: string, row: number, column: string, reason: string }[], notes: string[] }}
 *   coas: only those whose content changes; before null: a new COA. project: from _data (or an empty one).
 */
export function planWorkbook(sheets, { newId, fileName = 'workbook' }) {
  const problems = [];
  const notes = [];
  let data;
  try { data = readData(sheets.find((s) => s.name === TABS.data)); } catch (e) {
    return { project: null, edited: [], coas: [], forecasts: [], problems: [{ tab: TABS.data, row: 1, column: '', reason: e.message }], notes };
  }
  const project = data?.project ?? emptyProject(sheets, fileName);
  if (!data) notes.push('This workbook has no _data tab: everything in its tabs is added as new.');
  const written = workbookTabs(project);
  const tab = (name) => tabOf(sheets, name, problems);
  const isEdited = (name, t) => t && (!data || t.hash !== data.hashes?.[name]) && (data || t.rows.length > 0);
  const edited = [];

  // COAs: names and descriptions; new rows are new COAs.
  const byId = new Map((project.coas ?? []).map((c) => [c.id, { id: c.id, before: c, after: { name: c.name, description: c.description ?? '', ...(c.frame ? { frame: c.frame } : {}), symbols: [...c.symbols], graphics: [...c.graphics] } }]));
  const byName = new Map([...byId.values()].map((e) => [e.before.name.toLowerCase(), e]));
  const coaFor = (name, where) => {
    const key = name.trim().toLowerCase();
    if (!key) { problems.push({ ...where, column: 'coa', reason: 'is required (the COA this row belongs to)' }); return null; }
    if (byName.has(key)) return byName.get(key);
    const e = { id: newId('coa'), before: null, after: { name: name.trim(), description: '', symbols: [], graphics: [] } };
    byId.set(e.id, e); byName.set(key, e);
    return e;
  };
  const coas = tab(TABS.coas);
  if (isEdited(TABS.coas, coas)) {
    edited.push(TABS.coas);
    for (const { line, cells } of coas.rows) {
      const e = cells.id ? byId.get(cells.id) : null;
      if (cells.id && !e) { problems.push({ tab: TABS.coas, row: line, column: 'id', reason: 'is not a COA in this workbook (leave it empty for a new COA)' }); continue; }
      if (e) {
        if (cells.coa !== undefined && cells.coa.trim() && cells.coa.trim() !== e.after.name) { byName.set(cells.coa.trim().toLowerCase(), e); e.after.name = cells.coa.trim(); }
        if (cells.description !== undefined) e.after.description = cells.description;
      } else {
        const n = coaFor(cells.coa ?? '', { tab: TABS.coas, row: line });
        if (n && cells.description) n.after.description = cells.description;
      }
    }
  }

  // Units and lines: rows by id change only their edited cells; rows without one are new; missing ones are removed.
  const items = (tabName, kind, columns, fieldsOf, parse, columnOf, prefix) => {
    const t = tab(tabName);
    if (!isEdited(tabName, t)) return;
    edited.push(tabName);
    const key = kind === 'unit' ? 'symbols' : 'graphics';
    const writtenById = new Map(written[tabName].slice(1).map((r) => [cellText(r.at(-1)), Object.fromEntries(columns.map((c, i) => [c, cellText(r[i])]))]));
    const seen = new Set();
    const missingColumns = columns.filter((c) => c !== 'id' && !t.columns.includes(c));
    if (missingColumns.length === columns.length - 1) { problems.push({ tab: tabName, row: 1, column: '', reason: `has none of the columns ${columns.join(', ')}` }); return; }
    for (const { line, cells } of t.rows) {
      const where = { tab: tabName, row: line };
      const e = coaFor(cells.coa ?? '', where);
      if (!e) continue;
      const id = cells.id ?? '';
      const before = id ? writtenById.get(id) : null;
      if (id && !before) { problems.push({ ...where, column: 'id', reason: 'is not an item in this workbook (leave it empty for a new one)' }); continue; }
      if (id && seen.has(id)) { problems.push({ ...where, column: 'id', reason: 'appears twice (copy a row without its id for a new item)' }); continue; }
      if (id) seen.add(id);
      const home = id ? [...byId.values()].find((x) => x.before?.[key].some((it) => it.id === id)) : null;
      const original = home?.before[key].find((it) => it.id === id) ?? null;
      const changed = original ? t.columns.filter((c) => columns.includes(c) && c !== 'id' && c !== 'coa' && cells[c] !== before[c]) : t.columns.filter((c) => columns.includes(c) && c !== 'id');
      // Moved to another COA: removed there, added here.
      if (original && home !== e) home.after[key] = home.after[key].filter((it) => it.id !== id);
      if (original && home === e && changed.length === 0) continue;
      const fields = fieldsOf(cells, changed, original);
      const parsed = parse(original, fields);
      if (parsed.problems.length) { problems.push(...parsed.problems.map((p) => ({ ...where, column: columnOf(p.field), reason: p.reason }))); continue; }
      const item = { ...parsed.value, id: original && home === e ? id : newId(prefix) };
      const list = e.after[key];
      const i = list.findIndex((it) => it.id === item.id);
      if (i >= 0) list[i] = item; else list.push(item);
    }
    // Deleted rows: removed.
    for (const e of byId.values()) if (e.before) e.after[key] = e.after[key].filter((it) => !writtenById.has(it.id) || seen.has(it.id) || !e.before[key].some((x) => x.id === it.id));
  };
  const unitParse = (original, fields) => {
    const base = original ? { sidc: original.sidc, position: original.position, label: original.label, modifiers: original.modifiers } : {};
    if (!original) for (const f of ['sidc', 'position']) if (!(f in fields)) return { problems: [{ field: f, reason: 'is required for a new unit' }] };
    const parsed = parseSymbolFields({ ...base, ...fields });
    if (parsed.problems.length) return parsed;
    const { id, link, ...rest } = original ?? {};
    const value = { ...rest, ...parsed.value };
    for (const k of ['facing', 'hvt']) if (value[k] === null || value[k] === false) delete value[k];
    return { problems: [], value: { ...value, ...(link ? { link } : {}) } };
  };
  const lineParse = (original, fields) => {
    const { id, link, ...rest } = original ?? {};
    const merged = { ...rest, ...fields };
    if ('points' in fields && ['rangeRing', 'sector'].includes(merged.kind)) { merged.center = fields.points[0]; delete merged.points; if (fields.points.length !== 1) return { problems: [{ field: 'points', reason: 'a ring or sector has one point: its centre' }] }; }
    if ('kind' in fields && !['rangeRing', 'sector'].includes(merged.kind) && merged.center && !merged.points) { merged.points = [merged.center]; delete merged.center; }
    const parsed = parseNewGraphic(merged);
    return parsed.problems.length ? parsed : { problems: [], value: { ...parsed.value, ...(link ? { link } : {}) } };
  };
  items(TABS.units, 'unit', UNIT_COLUMNS, unitFields, unitParse, unitColumn, 'sym');
  items(TABS.lines, 'line', LINE_COLUMNS, lineFields, lineParse, lineColumn, 'gfx');

  // Every changed COA must be a valid COA.
  const changedCoas = [];
  for (const e of byId.values()) {
    const checked = parseCoaContent(e.after);
    if (checked.problems.length) { problems.push(...checked.problems.map((p) => ({ tab: TABS.coas, row: 0, column: '', reason: `${e.after.name}: ${p.field.replace(/^content\./, '')} ${p.reason}` }))); continue; }
    const same = e.before && treeHashes(contentOf(e.before)).root === treeHashes(checked.value).root;
    if (!same) changedCoas.push({ id: e.id, name: checked.value.name, before: e.before ? contentOf(e.before) : null, after: checked.value });
  }

  // Weather: a forecast whose rows changed is replaced by them; a new name is a new forecast.
  const forecasts = new Map();
  const existing = new Map((project.weatherForecasts ?? []).map((f) => [f.name.toLowerCase(), f]));
  for (const [tabName, columns, rowsOf, kind] of [[TABS.forecast, FORECAST_COLUMNS, forecastRows, 'periods'], [TABS.light, LIGHT_COLUMNS, lightRows, 'light']]) {
    const t = tab(tabName);
    if (!isEdited(tabName, t)) continue;
    edited.push(tabName);
    const groups = new Map();
    for (const r of t.rows) {
      const name = (r.cells.forecast ?? '').trim();
      if (!name) { problems.push({ tab: tabName, row: r.line, column: 'forecast', reason: 'is required (the forecast this row belongs to)' }); continue; }
      if (!groups.has(name.toLowerCase())) groups.set(name.toLowerCase(), { name, rows: [] });
      groups.get(name.toLowerCase()).rows.push(r);
    }
    for (const [key, g] of groups) {
      const f = existing.get(key);
      const own = columns.slice(1).filter((c) => t.columns.includes(c));
      const now = g.rows.map((r) => own.map((c) => r.cells[c] ?? ''));
      const was = f ? rowsOf(f).map((r) => own.map((c) => cellText(r[columns.indexOf(c)]))) : null;
      if (was && JSON.stringify(was) === JSON.stringify(now)) continue;
      const read = readWeatherCsv(writeCsv(own, now));
      const rowOf = (csvRow) => g.rows[csvRow - 2]?.line ?? 1; // CSV row 2 is the group's first row
      if (!read.ok) {
        problems.push(...(read.error.details?.problems ?? []).map((p) => ({ tab: tabName, row: rowOf(Number(/row (\d+)/.exec(p.field)?.[1] ?? 1)), column: /column (\S+)/.exec(p.field)?.[1] ?? '', reason: `${g.name}: ${p.reason}` })));
        continue;
      }
      const entry = forecasts.get(key) ?? { name: g.name, id: f?.id ?? null, lines: {} };
      entry[kind] = read.value[kind];
      entry.lines[kind] = g.rows.map((r) => r.line); // to name the row of a problem found when applying
      forecasts.set(key, entry);
    }
  }
  // The area of operations: corners in row order; an unchanged row keeps its exact point.
  let ao;
  const aoTab = tab(TABS.ao);
  if (isEdited(TABS.ao, aoTab)) {
    edited.push(TABS.ao);
    const was = project.settings?.ao ?? null;
    const writtenRows = written[TABS.ao].slice(1).map((r) => Object.fromEntries(AO_COLUMNS.map((c, i) => [c, cellText(r[i])])));
    const points = [];
    for (const [i, { line, cells }] of aoTab.rows.entries()) {
      const before = writtenRows[i];
      const same = (c) => before && (cells[c] ?? '') === before[c];
      if (before && was && same('mgrs') && same('lat') && same('lng')) { points.push(was.points[i]); continue; }
      const text = cells.mgrs && !(before && same('mgrs') && !(same('lat') && same('lng'))) ? cells.mgrs : `${cells.lat ?? ''}, ${cells.lng ?? ''}`;
      const read = readTypedPoints(text);
      if (read.problem || read.points.length !== 1) { problems.push({ tab: TABS.ao, row: line, column: cells.mgrs ? 'mgrs' : 'lat', reason: read.problem?.reason ?? 'needs one point: a grid (mgrs), or lat and lng' }); continue; }
      points.push(read.points[0]);
    }
    const name = (aoTab.rows.find((r) => r.cells.name)?.cells.name ?? '').trim();
    if (points.length === 0) ao = { value: null };
    else if (points.length < 3) problems.push({ tab: TABS.ao, row: aoTab.rows[0]?.line ?? 2, column: '', reason: `needs 3 or more corners (${points.length} given), or no rows for no area of operations` });
    else ao = { value: { name, points } };
  }
  return { project, edited, coas: changedCoas, forecasts: [...forecasts.values()], ...(ao ? { ao } : {}), problems, notes };
}

const contentOf = ({ name, description, frame, symbols, graphics }) => ({ name, description: description ?? '', ...(frame ? { frame } : {}), symbols, graphics });

function emptyProject(sheets, fileName) {
  const readme = sheets.find((s) => s.name === TABS.readme);
  const title = /^COA Builder workbook: (.+)$/.exec(cellText(readme?.rows?.[0]?.[0]))?.[1];
  return { format: 'coa-builder/project', version: 1, name: (title ?? fileName.replace(/\.xlsx$/i, '')).slice(0, 120) || 'Workbook', coas: [] };
}
