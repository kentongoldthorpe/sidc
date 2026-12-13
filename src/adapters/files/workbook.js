// The workbook (docs/WORKBOOK.md, D51, D52): a project as an Excel workbook, the file that holds the
// work. The app is the engine; the workbook is the state. Sheets are named by a convention, so the
// name says what a sheet holds, and a sheet added in Excel by that name adds what it names:
//
//   README                 what this is, the marking, how to use the sheets
//   COAs                   the index: every COA and layer (name, sheet, type, slides, description,
//                          version, counts); names and descriptions editable, a new row adds one
//   AO                     the area of operations, one row per corner (no rows: no AO)
//   ORBAT_<NAME>           an order of battle: units with no position, the first columns of a units sheet
//   <CODE>_units           a COA's (or layer's) units: the ORBAT columns, then the grid and the rest
//   <CODE>_line            its lines; _polygon its areas; _point its points; _ring its rings and sectors
//   Weapons                weapons per unit (to read; edited in the app)
//   Forecast, Light        weather, by forecast
//   _data                  hidden: the project file itself, in chunks, and a hash of each sheet as written
//
// A COA's sheets start COA_ (COA_1_units); anything else is a layer (EVENT_TEMP_polygon). Copy rows
// from an ORBAT sheet into a units sheet (the columns line up) and fill in the grids.
//
// Opening: the project comes from _data, exactly. A sheet whose cells differ from what was written is
// an edit: each row with an id changes only the cells that were changed, a row without one is a new
// item, an item whose row was deleted is removed; a sheet deleted is left alone. planWorkbook gives the
// result; nothing is applied here. A workbook with no _data (made by hand) is all new items.
import { taskPurposeOf, withTaskPurpose } from '../../domain/task-purpose.js';
import { symbolFromWords, isSymbolWords } from '../../domain/symbol-words.js';
import { readCsv, writeCsv } from './csv.js';
import { readWeatherCsv, writeForecastCsv, writeLightCsv, FORECAST_CSV_COLUMNS, LIGHT_CSV_COLUMNS } from './weather-csv.js';
import { KIND_CODES, SIDE_CODES } from '../export/worksheets.js';
import { mgrsOf } from '../../domain/mgrs.js';
import { parseSymbolFields, MODIFIER_NAMES, jsonEqual } from '../../domain/map-symbol.js';
import { equipmentText, readEquipmentText } from '../../domain/equipment.js';
import { parseTemplateFields } from '../../domain/unit-template.js';
import { readCatalogueRows } from '../../domain/catalogue.js';
import { WEAPON_ROLES } from '../../domain/weapon.js';
import { parseCriterionFields, RULE_FACTORS, PRECIPITATION_TYPES } from '../../domain/weather.js';
import { configRows, readConfigRows } from './config-sheet.js';
import { parseMarking, DEFAULT_MARKING } from '../../domain/settings.js';
import { leaves, leafName, cellKey, parseGrid, withGrid } from '../../domain/zone-grid.js';
import { parseTemplate } from '../../domain/threat-model.js';
import { parseEventRows } from '../../domain/event-matrix.js';
import { parseGapRows } from '../../domain/gaps.js';
import { parseNewGraphic, shapeOf } from '../../domain/graphic.js';
import { parseCoaContent } from '../../domain/coa.js';
import { coaFingerprint, fnv1a64 } from '../../domain/coa-changes.js';
import { treeHashes } from '../../domain/coa-tree.js';
import { readTypedPoints } from '../../domain/typed-points.js';

export const WORKBOOK_FORMAT = 'coa-builder/workbook';
export const WORKBOOK_VERSION = 2;
export const TABS = Object.freeze({ readme: 'README', coas: 'COAs', ao: 'AO', types: 'Types', systems: 'Systems', threats: 'Threats', threatCoas: 'Threat COAs', phases: 'Phases', events: 'Events', gaps: 'Gaps', weapons: 'Weapons', forecast: 'Forecast', light: 'Light', criteria: 'Critical values', config: 'Config', data: '_data' });
export const SHEET_TYPES = Object.freeze(['units', 'line', 'polygon', 'point', 'ring']);
const TYPE_OF_SHAPE = Object.freeze({ line: 'line', area: 'polygon', point: 'point', circle: 'ring', sector: 'ring' });
const DEFAULT_KIND = Object.freeze({ line: 'line', polygon: 'area', point: 'point', ring: 'rangeRing' });
const SHEET_NAME_MAX = 31;
const CHUNK = 30000; // characters per _data cell (Excel's limit is 32 767)

export const ORBAT_COLUMNS = Object.freeze(['label', 'sidc', 'higherFormation', 'additionalInformation', 'staffComments', 'quantity', 'hvt', 'type', 'equipment', 'id']);
/** Systems (D63, D120): the equipment catalogue. A unit whose equipment names one gets its range rings. Ranges in metres. */
export const SYSTEM_COLUMNS = Object.freeze(['name', 'role', 'maxRange', 'minRange', 'arc', 'id']);
export const systemRow = (s) => [s.name, s.role, s.maxRange, s.minRange ?? '', s.arc ?? 360, s.id];
/** Unit types (D66): what the units of a type are; a unit names one in its `type` column. */
export const TYPE_COLUMNS = Object.freeze(['name', 'sidc', 'equipment', 'hvt', 'id']);
/** A units sheet starts with an ORBAT's columns (in the same order: copy rows across), then the rest. */
export const UNIT_COLUMNS = Object.freeze([...ORBAT_COLUMNS.slice(0, -1), 'task', 'purpose', 'mgrs', 'lat', 'lng', 'facing', 'direction', 'dtg', 'id']);
export const GRAPHIC_COLUMNS = Object.freeze({
  line: Object.freeze(['label', 'kind', 'side', 'color', 'annotation', 'points', 'id']),
  polygon: Object.freeze(['label', 'kind', 'side', 'color', 'points', 'id']),
  point: Object.freeze(['label', 'kind', 'side', 'color', 'mgrs', 'lat', 'lng', 'id']),
  ring: Object.freeze(['label', 'kind', 'side', 'color', 'center', 'radius', 'minRadius', 'bearing', 'arc', 'id']),
});
/** Threat models (D67): the index, each model's zones and lanes, and its units by the zone and lane they are in. */
export const THREAT_COLUMNS = Object.freeze(['name', 'sheet', 'description', 'facing', 'units', 'id']);
export const ZONE_COLUMNS = Object.freeze(['axis', 'name', 'size', 'part of', 'id']);
export const TM_UNIT_COLUMNS = Object.freeze(['label', 'sidc', 'zone', 'lane', 'task', 'purpose', 'hvt', 'higherFormation', 'x', 'y', 'id']);
/** The last five before `id` make a COA a situation template (D68): a threat model laid on the map at an anchor and a bearing. */
/** The event matrix (D69): an NAI, what would be seen there, when from H-hour, the COA it points to, a decision point. */
export const EVENT_COLUMNS = Object.freeze(['nai', 'indicator', 'earliest', 'latest', 'coa', 'dp', 'notes', 'id']);
/** Gaps (D75): what is missing, why it matters, the assumption used meanwhile, and a status as typed (open until decided, answered, closed, done or resolved). */
export const GAP_COLUMNS = Object.freeze(['gap', 'why', 'assumption', 'status', 'id']);
export const COA_COLUMNS = Object.freeze(['name', 'sheet', 'type', 'slides', 'description', 'version', 'units', 'graphics', 'threat model', 'play', 'phase', 'anchor', 'bearing', 'positions', 'id']);
/** Threat COAs (D70): each one's statement; and by phase, the exceptions to the formation. */
export const THREAT_COA_COLUMNS = Object.freeze(['model', 'name', 'rank', 'who', 'what', 'when', 'where', 'why', 'how', 'end state', 'id']);
export const PHASE_COLUMNS = Object.freeze(['model', 'coa', 'phase', 'time', 'unit', 'zone', 'lane', 'x', 'y', 'task', 'purpose', 'out']);
const RANK_WORDS = Object.freeze({ mostLikely: 'most likely', mostDangerous: 'most dangerous', other: 'other' });
export const WEAPON_COLUMNS = Object.freeze(['sheet', 'unit', 'weapon', 'role', 'maxRange', 'minRange', 'arc', 'unit_id']);
export const FORECAST_COLUMNS = Object.freeze(['forecast', ...FORECAST_CSV_COLUMNS]);
export const LIGHT_COLUMNS = Object.freeze(['forecast', ...LIGHT_CSV_COLUMNS]);
// Critical values (D139): one row per rule; rows with the same name are one set. amber and red are numbers in
// the factor's own unit (°C, kt, km, ft, mm, %), or precipitation types with a comma between.
export const CRITERIA_COLUMNS = Object.freeze(['name', 'group', 'factor', 'amber', 'red']);
const levelCell = (v) => (v === undefined ? '' : Array.isArray(v) ? v.join(', ') : v);
export const criterionRows = (c) => (c.rules.length ? c.rules.map((r) => [c.name, c.group ?? '', r.factor, levelCell(r.amber), levelCell(r.red)]) : [[c.name, c.group ?? '', '', '', '']]);
export const AO_COLUMNS = Object.freeze(['name', 'point', 'mgrs', 'lat', 'lng']);
const TEXT_COLUMNS = Object.freeze(['name', 'sheet', 'label', 'sidc', 'mgrs', 'points', 'center', 'dtg', 'quantity', 'type', 'equipment', 'id', 'gap', 'why', 'assumption', 'status', 'zone', 'lane', 'task', 'purpose', 'part of', 'axis', 'threat model', 'play', 'anchor', 'positions', 'phase', 'time', 'unit', 'model', 'rank', 'who', 'what', 'when', 'where', 'why', 'how', 'end state', 'out', 'nai', 'indicator', 'earliest', 'latest', 'coa', 'dp', 'notes', 'forecast', 'group', 'factor', 'date', 'period', 'bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset', 'unit_id']);

/**
 * A cell as text, the way rows are compared: numbers at the 15 significant digits spreadsheets keep
 * (so a workbook saved again by Excel or LibreOffice is not "edited"), true/false, trimmed.
 */
export const cellText = (v) => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE')
  : typeof v === 'number' ? String(Number(v.toPrecision(15))) : String(v).trim());
const hashRows = (rows) => fnv1a64(JSON.stringify(rows.map((r) => r.map(cellText)).map((r) => { while (r.length && r.at(-1) === '') r.pop(); return r; }).filter((r) => r.length))).toString(16);

// ---- sheet names ----

/** "COA 1 Envelopment" → "COA_1_ENVELOPMENT": capitals, digits and underscores. */
const codeOf = (name) => name.normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'X';
const fit = (code, max) => code.slice(0, max).replace(/_+$/, '');
/** A code's words, for the name of something added by a sheet: "EVENT_TEMP" → "EVENT TEMP". */
const nameOfCode = (code) => code.replace(/_+/g, ' ').trim();

/** The sheet code of every COA, layer and ORBAT (unique; a COA's starts COA_, an ORBAT's ORBAT_). */
export function sheetCodes(project) {
  const taken = new Set(Object.values(TABS).map((t) => t.toUpperCase()));
  const codes = new Map();
  const claim = (id, base, max) => {
    let code = fit(base, max);
    for (let n = 2; taken.has(code); n += 1) code = `${fit(base, max - String(n).length - 1)}_${n}`;
    taken.add(code);
    codes.set(id, code);
  };
  const longest = SHEET_NAME_MAX - '_polygon'.length;
  for (const c of project.coas ?? []) {
    let base = codeOf(c.name);
    if (c.layer) { if (/^(COA|ORBAT|TM)(_|$)/.test(base)) base = `L_${base}`; } else if (!/^COA(_|$)/.test(base)) base = `COA_${base}`;
    claim(c.id, base, longest);
  }
  for (const o of project.orbats ?? []) claim(o.id, `ORBAT_${codeOf(o.name).replace(/^ORBAT_/, '')}`, SHEET_NAME_MAX);
  for (const m of project.threatModels ?? []) claim(m.id, `TM_${codeOf(m.name).replace(/^TM_/, '')}`, SHEET_NAME_MAX - '_zones'.length);
  return codes;
}

/** What a sheet's name says it holds: { kind: 'reserved'|'orbat'|'items'|'unknown', code, type? }. */
export function readSheetName(name) {
  const n = name.trim();
  const reserved = Object.values(TABS).find((t) => t.toLowerCase() === n.toLowerCase());
  if (reserved) return { kind: 'reserved', code: reserved };
  if (/^orbat_./i.test(n)) return { kind: 'orbat', code: codeOf(n) };
  const tm = /^(tm_.+)_(units|zones)$/i.exec(n);
  if (tm) return { kind: 'threat', code: codeOf(tm[1]), type: tm[2].toLowerCase() };
  const m = /^(.+)_(units|line|polygon|point|ring)$/i.exec(n);
  if (m) return { kind: 'items', code: codeOf(m[1]), type: m[2].toLowerCase() };
  return { kind: 'unknown', code: codeOf(n) };
}

// ---- writing ----

const SIDE_OF = Object.fromEntries(Object.entries(SIDE_CODES).map(([c, s]) => [s, c]));
const CODE_OF = Object.fromEntries(Object.entries(KIND_CODES).map(([c, k]) => [k, c]));
const pointText = (p) => mgrsOf(p) ?? `${p.lat} ${p.lng}`;

export function orbatRow(u) {
  const cells = { label: u.label ?? '', sidc: u.sidc, ...u.modifiers, hvt: u.hvt ? 'X' : '', type: u.template ?? '', equipment: equipmentText(u.details?.equipment), id: u.id };
  return ORBAT_COLUMNS.map((c) => cells[c] ?? '');
}
/** A grid's zones then lanes, one row per leaf (a part names the band it is part of). */
export function zoneRows(grid) {
  return ['zones', 'lanes'].flatMap((axis) => grid[axis].flatMap((b) => (b.parts?.length
    ? b.parts.map((p) => [axis === 'zones' ? 'zone' : 'lane', p.name, p.size, b.name, p.id])
    : [[axis === 'zones' ? 'zone' : 'lane', b.name, b.size, '', b.id]])));
}
/** A template's units, cell by cell in the grid's order (row order is the order in the cell), then those in no cell. */
export function threatUnitRows(template) {
  const grid = template.grid;
  const zs = grid ? leaves(grid.zones) : []; const ls = grid ? leaves(grid.lanes) : [];
  const order = new Map(zs.flatMap((z, i) => ls.map((l, j) => [cellKey(z.id, l.id), i * 1000 + j])));
  const rank = (u) => (u.cell ? order.get(cellKey(u.cell.zone, u.cell.lane)) ?? 1e9 : 1e9 + 1);
  const name = (list, id) => { const leaf = list.find((x) => x.id === id); return leaf ? leafName(leaf) : ''; };
  return template.units.map((u, i) => ({ u, i })).sort((a, b) => rank(a.u) - rank(b.u) || (a.u.cell?.slot ?? 0) - (b.u.cell?.slot ?? 0) || a.i - b.i)
    .map(({ u }) => [u.label ?? '', u.sidc, u.cell ? name(zs, u.cell.zone) : '', u.cell ? name(ls, u.cell.lane) : '', u.task ?? '', u.purpose ?? '', u.hvt ? 'X' : '', u.modifiers?.higherFormation ?? '', u.cell ? '' : u.x, u.cell ? '' : u.y, u.id]);
}
export const typeRow = (t) => [t.name, t.sidc, equipmentText(t.details?.equipment), t.hvt ? 'X' : '', t.id];
export function unitRow(s) {
  const cells = { label: s.label ?? '', sidc: s.sidc, ...s.modifiers, hvt: s.hvt ? 'X' : '', type: '', equipment: equipmentText(s.details?.equipment), ...taskPurposeOf(s.details?.notes), mgrs: mgrsOf(s.position) ?? '', lat: s.position.lat, lng: s.position.lng, facing: s.facing ?? '', id: s.id };
  return UNIT_COLUMNS.map((c) => cells[c] ?? '');
}
export function graphicRow(g) {
  const type = TYPE_OF_SHAPE[shapeOf(g.kind)];
  const p = g.points?.[0];
  const cells = { label: g.label ?? '', kind: CODE_OF[g.kind] ?? g.kind, side: SIDE_OF[g.side] ?? g.side, color: g.color ?? '', annotation: g.annotation ?? '',
    points: (g.points ?? []).map(pointText).join('; '), mgrs: p ? mgrsOf(p) ?? '' : '', lat: p?.lat ?? '', lng: p?.lng ?? '',
    center: g.center ? pointText(g.center) : '', radius: g.radius ?? '', minRadius: g.minRadius ?? '', bearing: g.bearing ?? '', arc: g.arc ?? '', id: g.id };
  return GRAPHIC_COLUMNS[type].map((c) => cells[c] ?? '');
}
const csvRows = (text) => { const r = readCsv(text.replace(/^﻿/, '')); return r.ok ? r.rows.map((x) => x.cells) : []; };
const forecastRows = (f) => csvRows(writeForecastCsv(f)).slice(1).map((r) => [f.name, ...r]);
const lightRows = (f) => csvRows(writeLightCsv(f)).slice(1).map((r) => [f.name, ...r]);
const aoRows = (ao) => (ao ? ao.points.map((p, i) => [ao.name ?? '', i + 1, mgrsOf(p) ?? '', p.lat, p.lng]) : []);
const NUMERIC = /^-?\d+(?:\.\d+)?$/;

/** Every threat COA's statement, and every phase's exceptions, as rows. */
export function threatCoaRows(models) {
  return models.flatMap((m) => m.coas.map((c) => [m.name, c.name, RANK_WORDS[c.rank] ?? c.rank, c.statement.who, c.statement.what, c.statement.when, c.statement.where, c.statement.why, c.statement.how, c.endState ?? '', c.id]));
}
export function phaseRows(models) {
  return models.flatMap((m) => {
    const grid = m.formation.grid;
    const zs = grid ? leaves(grid.zones) : []; const ls = grid ? leaves(grid.lanes) : [];
    const name = (list, id) => { const leaf = list.find((x) => x.id === id); return leaf ? leafName(leaf) : ''; };
    const label = (id) => m.formation.units.find((u) => u.id === id)?.label || id;
    return m.coas.flatMap((c) => (c.phases ?? []).flatMap((ph) => (ph.units.length ? ph.units : [null]).map((e) => [m.name, c.name, ph.name, ph.time ?? '',
      e ? label(e.unit) : '', e?.cell ? name(zs, e.cell.zone) : '', e?.cell ? name(ls, e.cell.lane) : '', e && 'x' in e ? e.x : '', e && 'y' in e ? e.y : '', e?.task ?? '', e?.purpose ?? '', e?.out ? 'X' : ''])));
  });
}

/** A situation template's threat model, play, anchor, bearing and positions (blank for any other COA). */
function sourceCells(c, project) {
  const src = c.source;
  const model = src ? (project.threatModels ?? []).find((m) => m.id === src.threatModelId) : null;
  if (!src) return ['', '', '', '', '', ''];
  const coa = src.play === 'formation' ? null : model?.coas.find((x) => x.id === src.play);
  const play = src.play === 'formation' ? 'formation' : coa?.name ?? src.play;
  return [model?.name ?? '(deleted)', play, coa?.phases?.find((ph) => ph.id === src.phase)?.name ?? '', mgrsOf(src.anchor) ?? `${src.anchor.lat} ${src.anchor.lng}`, src.bearing, src.positions];
}

/** Every sheet's rows (header first) as written for a project: { sheetName: rows }, in order. */
export function workbookTabs(project) {
  const codes = sheetCodes(project);
  const coas = project.coas ?? [];
  const tabs = {};
  tabs[TABS.coas] = [COA_COLUMNS, ...coas.map((c) => [c.name, codes.get(c.id), c.layer ? 'layer' : 'COA', c.layer ? (c.layer.slides === false ? 'no' : 'yes') : '', c.description ?? '', coaFingerprint(c), c.symbols.length, c.graphics.length, ...sourceCells(c, project), c.id])];
  tabs[TABS.ao] = [AO_COLUMNS, ...aoRows(project.settings?.ao)];
  tabs[TABS.types] = [TYPE_COLUMNS, ...(project.unitTemplates ?? []).map(typeRow)];
  tabs[TABS.systems] = [SYSTEM_COLUMNS, ...(project.systems ?? []).map(systemRow)];
  for (const o of project.orbats ?? []) tabs[codes.get(o.id)] = [ORBAT_COLUMNS, ...o.units.map(orbatRow)];
  const models = project.threatModels ?? [];
  tabs[TABS.threats] = [THREAT_COLUMNS, ...models.map((m) => [m.name, codes.get(m.id), m.description ?? '', m.formation.grid?.facing ?? '', m.formation.units.length, m.id])];
  for (const m of models) {
    if (m.formation.grid) tabs[`${codes.get(m.id)}_zones`] = [ZONE_COLUMNS, ...zoneRows(m.formation.grid)];
    tabs[`${codes.get(m.id)}_units`] = [TM_UNIT_COLUMNS, ...threatUnitRows(m.formation)];
  }
  tabs[TABS.threatCoas] = [THREAT_COA_COLUMNS, ...threatCoaRows(models)];
  tabs[TABS.phases] = [PHASE_COLUMNS, ...phaseRows(models)];
  for (const c of [...coas.filter((x) => !x.layer), ...coas.filter((x) => x.layer)]) {
    const code = codes.get(c.id);
    if (!c.layer || c.symbols.length) tabs[`${code}_units`] = [UNIT_COLUMNS, ...c.symbols.map(unitRow)]; // a COA's, always: a place to paste ORBAT rows
    for (const type of ['line', 'polygon', 'point', 'ring']) {
      const rows = c.graphics.filter((g) => TYPE_OF_SHAPE[shapeOf(g.kind)] === type);
      if (rows.length || type !== 'ring') tabs[`${code}_${type}`] = [GRAPHIC_COLUMNS[type], ...rows.map(graphicRow)]; // lines, areas and points, always: a place to type them (D124; a layer's too, D141)
    }
  }
  tabs[TABS.events] = [EVENT_COLUMNS, ...(project.eventMatrix ?? []).map((r) => EVENT_COLUMNS.map((c) => r[c] ?? ''))];
  tabs[TABS.gaps] = [GAP_COLUMNS, ...(project.gaps ?? []).map((r) => GAP_COLUMNS.map((c) => r[c] ?? ''))];
  tabs[TABS.weapons] = [WEAPON_COLUMNS, ...coas.flatMap((c) => c.symbols.flatMap((s) => (s.weapons ?? []).map((w) => [codes.get(c.id), s.label, w.name ?? '', w.role ?? '', w.maxRange ?? '', w.minRange ?? '', w.arc ?? '', s.id])))];
  tabs[TABS.forecast] = [FORECAST_COLUMNS, ...(project.weatherForecasts ?? []).flatMap(forecastRows)];
  tabs[TABS.light] = [LIGHT_COLUMNS, ...(project.weatherForecasts ?? []).flatMap(lightRows)];
  tabs[TABS.criteria] = [CRITERIA_COLUMNS, ...(project.weatherCriteria ?? []).flatMap(criterionRows)];
  return tabs;
}

/**
 * The workbook's sheets, for writeXlsx.
 * @param {object} project a project file (project.export)
 * @param {{ savedAt: string }} options
 */
export function workbookSheets(project, { savedAt, look = {} }) {
  const marking = project.header?.classification ?? 'UNCLASSIFIED';
  const printHeader = `${marking} // ${project.name}`;
  const tabs = workbookTabs(project);
  const json = JSON.stringify(project);
  const chunks = [];
  for (let i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
  tabs[TABS.config] = configRows(project.settings, look); // D121
  const hashes = Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, hashRows(rows)]));
  const readme = [
    [`COA Builder workbook: ${project.name}`], ['Marking', marking], ['Saved', savedAt], ['Application', project.header?.application ?? ''], [],
    ['This file holds the work. Open it in COA Builder (Open workbook…) to carry on; save it from there.'],
    ['The sheets can be edited here too: change a cell, add a row (leave its id empty) or delete a row. COA Builder shows every change, and applies it only when you say.'],
    ['Do not change the id column. The hidden _data sheet is the project itself: do not edit it.'],
    [],
    ['Sheet', 'Holds'],
    [TABS.coas, 'Every COA and layer: name, its sheets, type (COA or layer), on slides (layers), description, version. A new row adds one. A situation template also has its threat model, play (formation, or a threat COA), anchor (the grid its centre is on), bearing (degrees the front faces) and positions: change the anchor or bearing to move or turn it whole; a new row with a threat model and an anchor places one.'],
    [TABS.ao, 'The area of operations: one row per corner, in order (a grid, or lat and lng). No rows: none.'],
    [TABS.systems, `Systems: the equipment that gives range rings. name, role (${WEAPON_ROLES.join(', ')}), maxRange and minRange in metres (or "18 km"), arc in degrees (360: all round). A unit whose equipment names a system ("SHORAD, HQ-17A x6") gets its rings; change a range here and every ring follows.`],
    [TABS.config, 'Settings, one per row: the classification marking, and the look (symbol size, labels, base map, what slides carry). The look is taken up when the workbook is opened, so it is the same on every machine; change a value and open the workbook again.'],
    [TABS.types, 'Unit types: a name, its symbol and its equipment. A unit of an order of battle that names one in its type column has that equipment (leave its own equipment empty); change it here and every unit of the type follows.'],
    [TABS.threats, 'Threat models: name, its sheets, description, the way its front faces (degrees: 0 up, 90 right). A new row adds one.'],
    ['TM_<NAME>_zones', 'A threat model\'s zones (front to back) and lanes (left to right): axis (zone or lane), name, size in metres; "part of" names the zone or lane a part belongs to.'],
    ['TM_<NAME>_units', 'Its units: the name of an order-of-battle unit (its symbol is filled in), the zone and lane it is in (row order is the order in the cell), its task and purpose. higherFormation: the unit it is under; name another to attach it there (+). No zone: x and y in metres.'],
    [TABS.threatCoas, 'Each threat model\'s COAs: name, rank (most likely, most dangerous, other), the statement (who, what, when, where, why, how) and end state. A new row adds one.'],
    [TABS.phases, 'A threat COA by phase: one row per change in a phase: the unit (its name in the threat model), the zone and lane it goes to, its task and purpose there, or X in out when it is no longer there. A phase starts from the one before; time is from H-hour (H+4).'],
    ['ORBAT_<NAME>', 'An order of battle: units with no position. Its columns are the first columns of a units sheet: copy rows across and fill in the grids.'],
    ['<NAME>_units', 'The units of a COA (COA_…) or layer: symbol (a code, or words: hostile armor platoon), name, text, its task and purpose, then the grid (mgrs) or lat and lng.'],
    ['<NAME>_line', 'Lines. Kind: PL BDY AXIS RTE LN; side F H N U; points: grids separated by ;'],
    ['<NAME>_polygon', 'Areas. Kind: OBJ AA EA AREA NAI TAI'],
    ['<NAME>_point', 'Points. Kind: CP DP KT CTP PT; a grid or lat and lng'],
    ['<NAME>_ring', 'Range rings and sectors: centre (a grid), radius in metres; sectors: bearing and arc in degrees'],
    [TABS.events, 'The event matrix: one row per indicator: the NAI (as labelled on the map), what would be seen there, earliest and latest (from H-hour: H+5, H-24), the threat COA it points to (; between several), a decision point.'],
    [TABS.gaps, 'Gaps: one row per thing the order or the data does not say: the gap, why it matters, the assumption used meanwhile, and a status as you write it (open until it starts with decided, answered, closed, done or resolved).'],
    [TABS.weapons, 'Weapons of each unit (to read: edit them in the app).'],
    [`${TABS.forecast}, ${TABS.light}`, 'Weather, by forecast.'],
    [TABS.criteria, `Critical values: what the weather is rated against. One row per rule: the name of the set (rows with the same name are one set), its group, the factor (${RULE_FACTORS.join(', ')}), and the amber and red values in the factor's own unit (°C, kt, km, ft, mm, %). For precipitation, the types (${PRECIPITATION_TYPES.filter((t) => t !== 'none').join(', ')}) with a comma between. A new name adds a set; a set with no rows left is removed.`],
    [],
    ['A sheet named this way that is not in the workbook yet adds what it names: COA_3_units adds COA 3, EVENT_TEMP_polygon a layer EVENT TEMP, ORBAT_21_APC an order of battle.'],
    ['Threat COAs (the plays), a template\'s lines and areas and slide settings are in the file too (in _data): edit them in the app.'],
  ];
  const sheet = (name, rows) => {
    const columns = rows[0] ?? [];
    const widths = columns.map((c) => ({ name: 24, label: 18, sidc: 22, mgrs: 20, points: 60, center: 20, description: 40, gap: 60, why: 40, assumption: 60, indicator: 60, id: 40, unit_id: 40, sheet: 22 }[c] ?? 12));
    return { name, header: printHeader, freeze: 1, widths, textColumns: columns.map((c, i) => (TEXT_COLUMNS.includes(c) ? i : -1)).filter((i) => i >= 0),
      rows: [rows[0], ...rows.slice(1).map((row) => row.map((v, i) => (typeof v === 'string' && NUMERIC.test(v) && !TEXT_COLUMNS.includes(columns[i]) ? Number(v) : v)))] };
  };
  return [
    { name: TABS.readme, header: printHeader, widths: [18, 110], rows: readme },
    ...Object.entries(tabs).map(([name, rows]) => sheet(name, rows)),
    { name: TABS.data, hidden: true, rows: [[WORKBOOK_FORMAT, WORKBOOK_VERSION], ['tabs', JSON.stringify(hashes)], ...chunks.map((c) => ['json', c])] },
  ];
}

// ---- reading ----

/** The project and sheet hashes from _data, or null when there is no _data. Throws Error for a damaged one. */
function readData(sheet) {
  if (!sheet) return null;
  const [head, tabs, ...rest] = sheet.rows;
  if (head?.[0] !== WORKBOOK_FORMAT) throw new Error('its _data sheet is not a COA Builder workbook\'s');
  if (head[1] !== 1 && head[1] !== WORKBOOK_VERSION) throw new Error(`it is workbook version ${head[1]}; this app reads versions 1 and ${WORKBOOK_VERSION}`);
  try {
    return { version: head[1], hashes: JSON.parse(tabs[1]), project: JSON.parse(rest.filter((r) => r[0] === 'json').map((r) => r[1]).join('')) };
  } catch {
    throw new Error('its _data sheet is damaged (was it edited?)');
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
const TIME_COLUMNS = ['bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset'];

/** A sheet as { name, columns, rows: [{ line, cells: { column: text } }], hash }. */
function readSheet(sheet, problems) {
  const [head = [], ...body] = sheet.rows;
  const asWritten = head.map((h) => cellText(h));
  let columns = asWritten;
  if (columns.includes('template') && !columns.includes('type')) columns = columns.map((c) => (c === 'template' ? 'type' : c)); // the column's name before D66
  const rows = [];
  body.forEach((r, i) => {
    if (!r.some((v) => cellText(v) !== '')) return;
    const cells = {};
    columns.forEach((c, j) => {
      if (!c) return;
      const v = r[j];
      cells[c] = c === 'date' ? dateCell(v) : TIME_COLUMNS.includes(c) ? timeCell(v) : cellText(v);
      if (c === 'sidc' && isSymbolWords(cells[c])) { // a symbol in plain words (D125)
        const read = symbolFromWords(cells[c]);
        if (read.ok) cells[c] = read.sidc;
        else problems.push({ tab: sheet.name, row: i + 2, column: 'sidc', reason: read.reason });
      }
    });
    if (r.length > columns.length && r.slice(columns.length).some((v) => cellText(v) !== '')) problems.push({ tab: sheet.name, row: i + 2, column: '', reason: 'has cells past the last column' });
    rows.push({ line: i + 2, cells });
  });
  return { name: sheet.name, columns, rows, hash: hashRows([asWritten, ...body]) };
}

/** One problem for a symbol cell: words that could not be read (D125) are also not a code, and saying so twice helps nobody. */
const onePerSymbol = (problems) => { const seen = new Set(); return problems.filter((p) => { if (p.column !== 'sidc') return true; const k = `${p.tab}\n${p.row}`; if (seen.has(k)) return false; seen.add(k); return true; }); };

const BOOL = { x: true, '✓': true, true: true, yes: true, y: true, 1: true, '': false, false: false, no: false, n: false, 0: false };
const numberOrText = (t) => (NUMERIC.test(t) || /^-?\d*\.\d+(?:e[-+]?\d+)?$/i.test(t) ? Number(t) : t);

/** A position from grid / lat / lng cells (only the `changed` ones count): the grid wins when given. */
function positionFrom(cells, changed) {
  const has = (c) => changed.includes(c);
  if (has('mgrs') && cells.mgrs) return { mgrs: cells.mgrs };
  if ((has('lat') || has('lng')) && ((cells.lat ?? '') !== '' || (cells.lng ?? '') !== '')) return { lat: numberOrText(cells.lat ?? ''), lng: numberOrText(cells.lng ?? '') };
  if (has('mgrs') || has('lat') || has('lng')) return { mgrs: '' };
  return undefined;
}

/**
 * A unit's (or ORBAT unit's) fields from a row's changed cells. Its type fills the symbol the row
 * leaves blank. An ORBAT unit (`reference`) then IS one of the type: its equipment is looked up, not
 * copied (D66); a COA unit has no type of its own, so the type's weapons and details are copied.
 */
function unitFields(cells, changed, original, templates, { reference = false } = {}) {
  const f = {};
  const has = (c) => changed.includes(c);
  if (has('sidc')) f.sidc = cells.sidc;
  const position = positionFrom(cells, changed);
  if (position) f.position = position;
  if (has('label')) f.label = cells.label;
  const mods = MODIFIER_NAMES.filter(has);
  if (mods.length) {
    f.modifiers = { ...(original?.modifiers ?? {}), ...Object.fromEntries(mods.map((m) => [m, m === 'direction' && (cells[m] ?? '') !== '' ? numberOrText(cells[m]) : cells[m] ?? ''])) };
    for (const m of Object.keys(f.modifiers)) if (f.modifiers[m] === '') delete f.modifiers[m];
  }
  if (has('facing')) f.facing = cells.facing === '' ? null : numberOrText(cells.facing);
  if (has('hvt')) f.hvt = BOOL[(cells.hvt ?? '').toLowerCase()] ?? cells.hvt;
  if (has('type') && cells.type) {
    const t = templates.find((x) => x.name.toLowerCase() === cells.type.toLowerCase());
    if (!t) return { problem: { field: 'type', reason: `"${cells.type}" is not a unit type in this workbook (see the ${TABS.types} sheet)` } };
    if (!f.sidc && !(reference && original?.sidc)) f.sidc = t.sidc;
    if (!f.label && !original?.label && t.label) f.label = t.label;
    if (!has('hvt') && t.hvt) f.hvt = true;
    if (!reference) for (const k of ['weapons', 'details']) if (t[k]) f[k] = t[k];
    if (t.facing !== undefined && !has('facing')) f.facing = t.facing;
    f.template = t.name;
  } else if (has('type') && reference) f.template = undefined; // the type cleared: no longer one of it
  if (has('equipment')) { // the unit's own equipment, "NAME xN; …" (D55): replaces the list, keeps the other details
    const { equipment: _old, ...rest } = f.details ?? original?.details ?? {};
    const equipment = readEquipmentText(cells.equipment);
    f.details = { ...rest, ...(equipment.length ? { equipment } : {}) };
  }
  if (!reference && (has('task') || has('purpose'))) { // the unit's task and purpose (D126): the head of its notes, the task beside the symbol
    const { notes: before = '', ...rest } = f.details ?? original?.details ?? {};
    const was = taskPurposeOf(before);
    const now = { task: has('task') ? cells.task ?? '' : was.task, purpose: has('purpose') ? cells.purpose ?? '' : was.purpose };
    const notes = withTaskPurpose(before, now).slice(0, 1000);
    f.details = { ...rest, ...(notes ? { notes } : {}) };
    const mods = f.modifiers ?? original?.modifiers ?? {};
    const task = taskPurposeOf(notes).task;
    if (!has('staffComments') && (!mods.staffComments || mods.staffComments === was.task)) { // beside the symbol, unless something else is written there
      const { staffComments: _old, ...others } = mods;
      f.modifiers = { ...others, ...(task && task.length <= 50 ? { staffComments: task } : {}) };
    }
  }
  return { fields: f };
}
const unitColumn = (field) => (field.startsWith('position.lat') ? 'lat' : field.startsWith('position.lng') ? 'lng' : field.startsWith('position') ? 'mgrs' : field.startsWith('modifiers.') ? field.split('.')[1] : field.split('.')[0]);

function graphicFields(cells, changed, type) {
  const f = {};
  const has = (c) => changed.includes(c);
  if (has('kind')) f.kind = KIND_CODES[(cells.kind || '').toUpperCase()] ?? (cells.kind || DEFAULT_KIND[type]);
  if (has('side')) f.side = SIDE_CODES[(cells.side || '').toUpperCase()] ?? (cells.side || 'friendly');
  for (const c of ['label', 'annotation']) if (has(c)) f[c] = cells[c];
  if (has('color') && cells.color !== '') f.color = cells.color;
  for (const c of ['radius', 'minRadius', 'bearing', 'arc']) if (has(c) && cells[c] !== '') f[c] = numberOrText(cells[c]);
  const read = (text, column) => { const r = readTypedPoints(text); return r.problem ? { problem: { field: column, reason: `point ${r.problem.index + 1} ("${r.problem.text}") ${r.problem.reason}` } } : r.points; };
  if (has('points')) { const p = read(cells.points, 'points'); if (p.problem) return p; f.points = p; }
  if (type === 'point') {
    const position = positionFrom(cells, changed);
    if (position?.mgrs !== undefined) { const p = read(position.mgrs, 'mgrs'); if (p.problem) return p; f.points = p; } else if (position) f.points = [position];
  }
  if (has('center')) { const p = read(cells.center, 'center'); if (p.problem) return p; if (p.length !== 1) return { problem: { field: 'center', reason: 'needs one point' } }; f.center = p[0]; }
  return { fields: f };
}
const graphicColumn = (type) => (field) => (/^points/.test(field) ? (type === 'point' ? 'mgrs' : 'points') : field.split('.')[0]);

/**
 * What a workbook holds, and what its edited sheets change.
 * @param {{ name: string, hidden?: boolean, rows: any[][] }[]} sheets from readXlsx
 * @param {{ newId: (prefix: string) => string, fileName?: string }} options
 * @returns {{ project: object, edited: string[],
 *             coas: { id, name, before: object|null, after: object, layer: { before, after } }[],
 *             orbats: { id: string|null, name: string, before: object|null, after: { name, units } }[],
 *             forecasts: object[], ao?: { value }, problems: { tab, row, column, reason }[], notes: string[] }}
 *   coas: COAs and layers whose content (or layer setting) changes; before null: a new one.
 */
export function planWorkbook(sheets, { newId, fileName = 'workbook' }) {
  const problems = [];
  const notes = [];
  let data;
  try { data = readData(sheets.find((s) => s.name === TABS.data)); } catch (e) {
    return { project: null, edited: [], coas: [], orbats: [], threatModels: [], placements: [], replaces: [], forecasts: [], problems: [{ tab: TABS.data, row: 1, column: '', reason: e.message }], notes };
  }
  const project = data?.project ?? emptyProject(sheets, fileName);
  if (!data) notes.push('This workbook has no _data sheet: everything in its sheets is added as new.');
  if (data?.version === 1) {
    notes.push('This workbook was saved before sheets were named by the convention (COA_1_units…): its data is opened; edits made in its old Units and Lines tabs are not read. Save it to get the new sheets.');
  }
  const written = data?.version === 1 ? {} : workbookTabs(project);
  /** Edited: its cells differ from what was written; a sheet that was not written is new when it has rows. */
  const isEdited = (sheet) => {
    if (!data) return sheet.rows.length > 0;
    if (data.version === 1) return false;
    const key = Object.keys(data.hashes ?? {}).find((k) => k.toLowerCase() === sheet.name.toLowerCase());
    return key === undefined ? sheet.rows.length > 0 : sheet.hash !== data.hashes[key];
  };
  const edited = [];
  const byName = (name) => sheets.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());

  // Unit types (D66): the Types sheet. A row with no id adds a type; a row gone removes it.
  const typesBefore = project.unitTemplates ?? [];
  let types = null;
  const typeSheet = byName(TABS.types);
  const typeTab = typeSheet ? readSheet(typeSheet, problems) : null;
  if (typeTab && isEdited(typeTab)) {
    edited.push(TABS.types);
    const writtenRows = new Map(typesBefore.map((t) => [t.id, Object.fromEntries(TYPE_COLUMNS.map((c, i) => [c, cellText(typeRow(t)[i])]))]));
    types = { added: [], changed: [], removed: [] };
    const seen = new Set();
    const names = new Map();
    for (const { line, cells } of typeTab.rows) {
      const where = { tab: TABS.types, row: line };
      const original = cells.id ? typesBefore.find((t) => t.id === cells.id) : null;
      if (cells.id && !original) { problems.push({ ...where, column: 'id', reason: 'is not a unit type in this workbook (leave it empty for a new one)' }); continue; }
      const name = (cells.name ?? '').trim();
      if (names.has(name.toLowerCase())) { problems.push({ ...where, column: 'name', reason: `is the name of another type (row ${names.get(name.toLowerCase())}): names must differ` }); continue; }
      names.set(name.toLowerCase(), line);
      if (original) seen.add(original.id);
      const before = original ? writtenRows.get(original.id) : null;
      const changedCols = TYPE_COLUMNS.filter((c) => c !== 'id' && typeTab.columns.includes(c) && (cells[c] ?? '') !== (before ? before[c] : ''));
      if (original && !changedCols.length) continue;
      const fields = {};
      if (changedCols.includes('name')) fields.name = name;
      if (changedCols.includes('sidc')) fields.sidc = cells.sidc ?? '';
      if (changedCols.includes('hvt')) fields.hvt = BOOL[(cells.hvt ?? '').toLowerCase()] ?? cells.hvt;
      if (changedCols.includes('equipment')) {
        const { equipment: _old, ...rest } = original?.details ?? {};
        const equipment = readEquipmentText(cells.equipment ?? '');
        fields.details = { ...rest, ...(equipment.length ? { equipment } : {}) };
      }
      if (!original) for (const need of ['name', 'sidc']) if (!fields[need]) { problems.push({ ...where, column: need, reason: 'is required for a new type' }); }
      if (!original && !(fields.name && fields.sidc)) continue;
      const checked = parseTemplateFields(fields);
      if (checked.problems.length) { problems.push(...checked.problems.map((q) => ({ ...where, column: q.field.startsWith('details') ? 'equipment' : q.field, reason: q.reason }))); continue; }
      (original ? types.changed : types.added).push({ id: original?.id ?? null, name: fields.name ?? original.name, fields, line });
    }
    if (data) types.removed = typesBefore.filter((t) => !seen.has(t.id)).map((t) => ({ id: t.id, name: t.name }));
    if (!types.added.length && !types.changed.length && !types.removed.length) types = null;
  }
  // Config (D121): the look is read whenever the sheet is there (a browser's own, not the project's);
  // the classification marking only where its cells differ from the project's.
  let look = null;
  let config = null;
  const configSheet = byName(TABS.config);
  const configTab = configSheet ? readSheet(configSheet, problems) : null;
  if (configTab) {
    const read = readConfigRows(configTab.rows);
    problems.push(...read.problems.map((q) => ({ tab: TABS.config, ...q })));
    if (Object.keys(read.look).length) look = read.look;
    const was = project.settings?.marking ?? { ...DEFAULT_MARKING };
    const next = { text: read.marking.text ?? was?.text, color: read.marking.color ?? was?.color };
    if (was && (next.text !== was.text || next.color !== was.color)) {
      const checked = parseMarking(next);
      if (checked.problems?.length) problems.push(...checked.problems.map((q) => ({ tab: TABS.config, row: (configTab.rows.find((r) => (r.cells.setting ?? '').trim().toLowerCase() === (q.field.endsWith('color') ? 'classification colour' : 'classification'))?.line) ?? 0, column: 'value', reason: q.reason })));
      else { config = { marking: checked.value ?? next, before: was }; edited.push(TABS.config); }
    }
  }
  // Systems (D120): the Systems sheet. A row with no id adds a system; a row gone removes it.
  const systemsBefore = project.systems ?? [];
  let systems = null;
  const systemSheet = byName(TABS.systems);
  const systemTab = systemSheet ? readSheet(systemSheet, problems) : null;
  if (systemTab && isEdited(systemTab)) {
    edited.push(TABS.systems);
    systems = { added: [], changed: [], removed: [] };
    const seen = new Set();
    const names = new Map();
    for (const { line, cells } of systemTab.rows) {
      const where = { tab: TABS.systems, row: line };
      const original = cells.id ? systemsBefore.find((s) => s.id === cells.id) : null;
      if (cells.id && !original) { problems.push({ ...where, column: 'id', reason: 'is not a system in this workbook (leave it empty for a new one)' }); continue; }
      const name = (cells.name ?? '').trim();
      if (!name) { problems.push({ ...where, column: 'name', reason: 'is required' }); continue; }
      if (names.has(name.toLowerCase())) { problems.push({ ...where, column: 'name', reason: `is the name of another system (row ${names.get(name.toLowerCase())}): names must differ` }); continue; }
      names.set(name.toLowerCase(), line);
      if (original) seen.add(original.id);
      const read = readCatalogueRows([{ line, cells }]);
      if (read.problems.length) { problems.push(...read.problems.map((q) => ({ ...where, column: q.column, reason: q.reason }))); continue; }
      const now = read.systems[0];
      const bad = [];
      if (!WEAPON_ROLES.includes(now.role)) bad.push({ column: 'role', reason: `must be one of ${WEAPON_ROLES.join(', ')}` });
      if ((cells.minRange ?? '').trim() && !now.minRange) bad.push({ column: 'minRange', reason: `"${cells.minRange}" is not a range (metres, or 2 km)` });
      if (now.minRange && now.minRange >= now.maxRange) bad.push({ column: 'minRange', reason: 'must be less than maxRange' });
      if (!(Number.isFinite(now.arc) && now.arc > 0 && now.arc <= 360)) bad.push({ column: 'arc', reason: 'must be 1 to 360 degrees' });
      if (bad.length) { problems.push(...bad.map((q) => ({ ...where, ...q }))); continue; }
      const was = original ? { name: original.name, role: original.role, maxRange: original.maxRange, ...(original.minRange ? { minRange: original.minRange } : {}), arc: original.arc ?? 360 } : null;
      if (was && JSON.stringify(was) === JSON.stringify({ name: now.name, role: now.role, maxRange: now.maxRange, ...(now.minRange ? { minRange: now.minRange } : {}), arc: now.arc })) continue;
      (original ? systems.changed : systems.added).push({ id: original?.id ?? null, name, fields: { ...now, ...(original?.minRange && !now.minRange ? { minRange: null } : {}) }, line });
    }
    if (data) systems.removed = systemsBefore.filter((s) => !seen.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
    if (!systems.added.length && !systems.changed.length && !systems.removed.length) systems = null;
  }
  // The types as they will be: what a unit's type column is checked against.
  const gone = new Set((types?.removed ?? []).map((t) => t.id));
  const templates = [
    ...typesBefore.filter((t) => !gone.has(t.id)).map((t) => { const c = types?.changed.find((x) => x.id === t.id); return c ? { ...t, ...c.fields } : t; }),
    ...(types?.added ?? []).map((t) => ({ ...t.fields })),
  ];

  // Every COA and layer, by id and by sheet code.
  const codes = sheetCodes(project);
  const entries = new Map((project.coas ?? []).map((c) => [c.id, {
    id: c.id, before: c, code: codes.get(c.id), layerBefore: c.layer ?? null, layerAfter: c.layer ?? null,
    after: { name: c.name, description: c.description ?? '', ...(c.frame ? { frame: c.frame } : {}), symbols: [...c.symbols], graphics: [...c.graphics] },
  }]));
  const byCode = new Map([...entries.values()].map((e) => [e.code, e]));
  const addContainer = (code, name, layer) => {
    const e = { id: newId('coa'), before: null, code, layerBefore: null, layerAfter: layer ? { slides: true } : null, after: { name, description: '', symbols: [], graphics: [] } };
    entries.set(e.id, e); byCode.set(code, e);
    return e;
  };

  // The index: names, descriptions, types, slides; a new row adds a COA or layer.
  const index = byName(TABS.coas) ? readSheet(byName(TABS.coas), problems) : null;
  const placements = []; // new situation templates: a threat model laid on the map (D68)
  const replaces = []; // situation templates moved or turned as one piece
  const SOURCE_COLUMNS = ['threat model', 'play', 'phase', 'anchor', 'bearing', 'positions'];
  const writtenIndex = new Map((written[TABS.coas] ?? []).slice(1).map((r) => [cellText(r.at(-1)), Object.fromEntries(COA_COLUMNS.map((c, i) => [c, cellText(r[i])]))]));
  /** The anchor, bearing and positions typed in a row: { georef } or { problem }. Blank cells are left out. */
  const georefOf = (cells, only = SOURCE_COLUMNS) => {
    const georef = {};
    if (only.includes('anchor') && cells.anchor) {
      const read = readTypedPoints(cells.anchor);
      if (read.problem || read.points.length !== 1) return { problem: { column: 'anchor', reason: read.problem?.reason ?? 'needs one point: a grid' } };
      georef.anchor = read.points[0];
    }
    if (only.includes('bearing') && (cells.bearing ?? '') !== '') {
      const b = Number(cells.bearing);
      if (!(b >= 0 && b < 360)) return { problem: { column: 'bearing', reason: 'must be degrees from true north, 0 to less than 360 (the way the template\'s front faces)' } };
      georef.bearing = b;
    }
    if (only.includes('positions') && cells.positions) {
      const pos = { start: 'start', end: 'end', endwithmoves: 'endWithMoves' }[cells.positions.toLowerCase()];
      if (!pos) return { problem: { column: 'positions', reason: 'must be start, end or endWithMoves' } };
      georef.positions = pos;
    }
    if (only.includes('phase') && cells.phase) georef.phaseName = cells.phase.trim();
    return { georef };
  };
  if (index && isEdited(index)) {
    edited.push(TABS.coas);
    for (const { line, cells } of index.rows) {
      const where = { tab: TABS.coas, row: line };
      if (!cells.id && cells['threat model']) { // a new situation template: placed when applied
        if (!cells.name) { problems.push({ ...where, column: 'name', reason: 'is required for a new situation template' }); continue; }
        if (!cells.anchor) { problems.push({ ...where, column: 'anchor', reason: 'is required: the grid the threat model\'s centre goes on' }); continue; }
        const g = georefOf(cells);
        if (g.problem) { problems.push({ ...where, ...g.problem }); continue; }
        placements.push({ name: cells.name.trim(), model: cells['threat model'].trim(), play: (cells.play ?? '').trim() || 'formation', bearing: 0, positions: 'start', ...g.georef, line });
        continue;
      }
      if (cells.id && writtenIndex.has(cells.id)) {
        const was = writtenIndex.get(cells.id);
        const changedSource = SOURCE_COLUMNS.filter((c) => index.columns.includes(c) && (cells[c] ?? '') !== was[c]);
        const fixed = changedSource.filter((c) => c === 'threat model' || c === 'play' || !was['threat model'] || (c === 'phase' && !cells.phase));
        if (fixed.length) { problems.push({ ...where, column: fixed[0], reason: was['threat model'] ? 'cannot be changed here: add a new row to place another threat model or play' : 'is for a situation template: add a new row (no id) to place a threat model' }); continue; }
        if (changedSource.length) {
          const g = georefOf(cells, changedSource);
          if (g.problem) { problems.push({ ...where, ...g.problem }); continue; }
          if (Object.keys(g.georef).length) replaces.push({ id: cells.id, name: cells.name || was.name, georef: g.georef });
        }
      }
      let e = cells.id ? entries.get(cells.id) : null;
      if (cells.id && !e) { problems.push({ ...where, column: 'id', reason: 'is not a COA or layer in this workbook (leave it empty for a new one)' }); continue; }
      const type = (cells.type ?? '').toLowerCase();
      if (type && type !== 'coa' && type !== 'layer') { problems.push({ ...where, column: 'type', reason: 'must be COA or layer' }); continue; }
      if (!e) {
        if (!cells.name) { problems.push({ ...where, column: 'name', reason: 'is required for a new COA or layer' }); continue; }
        const layer = type === 'layer';
        let code = codeOf(cells.sheet || cells.name);
        if (!layer && !/^COA(_|$)/.test(code)) code = `COA_${code}`;
        if (byCode.has(code)) { problems.push({ ...where, column: 'sheet', reason: `${code} is the sheet name of another COA or layer` }); continue; }
        e = addContainer(code, cells.name.trim(), layer);
      } else {
        if (cells.name && cells.name.trim() !== e.after.name) e.after.name = cells.name.trim();
        if (type) e.layerAfter = type === 'layer' ? (e.layerAfter ?? { slides: true }) : null;
      }
      if (cells.description !== undefined) e.after.description = cells.description;
      if (e.layerAfter && cells.slides !== undefined && cells.slides !== '') {
        const slides = BOOL[cells.slides.toLowerCase()];
        if (slides === undefined) problems.push({ ...where, column: 'slides', reason: 'must be yes or no' }); else e.layerAfter = { slides };
      }
    }
  }

  // Items sheets: <CODE>_units / _line / _polygon / _point / _ring. Rows by id change only their edited
  // cells; rows without one are new; rows deleted from a sheet are removed. A new code adds a COA (COA_…) or a layer.
  const writtenItems = new Map(); // id → { code, type, cells }
  for (const [name, rows] of Object.entries(written)) {
    const parsed = readSheetName(name);
    if (parsed.kind !== 'items') continue;
    const columns = rows[0];
    for (const r of rows.slice(1)) writtenItems.set(cellText(r.at(-1)), { code: parsed.code, type: parsed.type, cells: Object.fromEntries(columns.map((c, i) => [c, cellText(r[i])])) });
  }
  const seen = new Set();
  const itemSheets = sheets.map((s) => ({ sheet: s, name: readSheetName(s.name) })).filter((x) => x.name.kind === 'items');
  for (const { sheet, name: { code, type } } of itemSheets) {
    const t = readSheet(sheet, problems);
    if (!isEdited(t)) { for (const [id, w] of writtenItems) if (w.code === code && w.type === type) seen.add(id); continue; }
    edited.push(sheet.name);
    const e = byCode.get(code) ?? addContainer(code, nameOfCode(code), !/^COA(_|$)/.test(code));
    const columns = type === 'units' ? UNIT_COLUMNS : GRAPHIC_COLUMNS[type];
    if (!columns.some((c) => c !== 'id' && t.columns.includes(c))) { problems.push({ tab: sheet.name, row: 1, column: '', reason: `has none of the columns ${columns.join(', ')}` }); continue; }
    const key = type === 'units' ? 'symbols' : 'graphics';
    for (const { line, cells } of t.rows) {
      const where = { tab: sheet.name, row: line };
      const id = cells.id ?? '';
      const w = id ? writtenItems.get(id) : null;
      if (id && !w) { problems.push({ ...where, column: 'id', reason: 'is not an item in this workbook (leave it empty for a new one)' }); continue; }
      if (id && seen.has(id)) { problems.push({ ...where, column: 'id', reason: 'appears twice (copy a row without its id for a new item)' }); continue; }
      if (id) seen.add(id);
      const home = w ? byCode.get(w.code) : null;
      const original = home?.before?.[key].find((it) => it.id === id) ?? null;
      const changed = original ? t.columns.filter((c) => columns.includes(c) && c !== 'id' && cells[c] !== w.cells[c]) : t.columns.filter((c) => columns.includes(c) && c !== 'id' && (cells[c] ?? '') !== '');
      if (original && home !== e) home.after[key] = home.after[key].filter((it) => it.id !== id); // moved to this sheet's COA or layer
      if (original && home === e && changed.length === 0) continue;
      let item;
      if (type === 'units') {
        const f = unitFields(cells, changed, original, templates);
        if (f.problem) { problems.push({ ...where, column: f.problem.field, reason: f.problem.reason }); continue; }
        const { template, ...fields } = f.fields;
        if (!original) for (const need of ['sidc', 'position']) if (!(need in fields)) { problems.push({ ...where, column: need === 'sidc' ? 'sidc' : 'mgrs', reason: need === 'sidc' ? 'is required for a new unit (or a template)' : 'is required for a new unit: a grid (mgrs), or lat and lng' }); }
        if (!original && !('sidc' in fields && 'position' in fields)) continue;
        const base = original ? { sidc: original.sidc, position: original.position, label: original.label, modifiers: original.modifiers } : {};
        const parsed = parseSymbolFields({ ...base, ...fields });
        if (parsed.problems.length) { problems.push(...parsed.problems.map((p) => ({ ...where, column: unitColumn(p.field), reason: p.reason }))); continue; }
        const { id: _id, link, ...rest } = original ?? {};
        // A unit of a situation template given a grid here is fitted to the ground: template updates keep it there (D30, D68).
        const fitted = link && 'position' in fields ? { ...link, moved: true } : link;
        item = { ...rest, ...parsed.value, ...(fitted ? { link: fitted } : {}) };
        for (const k of ['facing', 'hvt']) if (item[k] === null || item[k] === false) delete item[k];
      } else {
        const f = graphicFields(cells, changed, type);
        if (f.problem) { problems.push({ ...where, column: f.problem.field, reason: f.problem.reason }); continue; }
        const { id: _id, link, ...rest } = original ?? {};
        const merged = { ...(original ? {} : { kind: DEFAULT_KIND[type] }), ...rest, ...f.fields };
        const shapeType = TYPE_OF_SHAPE[shapeOf(merged.kind)];
        if (!shapeType) { problems.push({ ...where, column: 'kind', reason: `"${cells.kind}" is not a kind: on a _${type} sheet write one of ${Object.entries(KIND_CODES).filter(([, k]) => TYPE_OF_SHAPE[shapeOf(k)] === type).map(([c]) => c).join(', ')}` }); continue; }
        if (shapeType && shapeType !== type) { problems.push({ ...where, column: 'kind', reason: `${cells.kind} is a ${shapeType === 'polygon' ? 'n area' : ` ${shapeType}`} kind: put it on a _${shapeType} sheet` }); continue; }
        const parsed = parseNewGraphic(merged);
        if (parsed.problems.length) { problems.push(...parsed.problems.map((p) => ({ ...where, column: graphicColumn(type)(p.field), reason: p.reason }))); continue; }
        item = { ...parsed.value, ...(link ? { link } : {}) };
      }
      item.id = original && home === e ? id : newId(type === 'units' ? 'sym' : 'gfx');
      const list = e.after[key];
      const i = list.findIndex((it) => it.id === item.id);
      if (i >= 0) list[i] = item; else list.push(item);
    }
  }
  // Rows deleted from an edited sheet: removed. (Items whose sheet is not in the workbook are kept.)
  const editedSheets = new Set(itemSheets.filter((x) => edited.includes(x.sheet.name)).map((x) => `${x.name.code}|${x.name.type}`));
  for (const [id, w] of writtenItems) {
    if (seen.has(id) || !editedSheets.has(`${w.code}|${w.type}`)) continue;
    const e = byCode.get(w.code);
    const key = w.type === 'units' ? 'symbols' : 'graphics';
    if (e) e.after[key] = e.after[key].filter((it) => it.id !== id);
  }

  // Every changed COA or layer must be valid.
  const changedCoas = [];
  for (const e of entries.values()) {
    const checked = parseCoaContent(e.after);
    if (checked.problems.length) { problems.push(...checked.problems.map((p) => ({ tab: `${e.code}_…`, row: 0, column: '', reason: `${e.after.name}: ${p.field.replace(/^content\./, '')} ${p.reason}` }))); continue; }
    const sameContent = e.before && treeHashes(contentOf(e.before)).root === treeHashes(checked.value).root;
    const sameLayer = JSON.stringify(e.layerBefore) === JSON.stringify(e.layerAfter);
    if (!sameContent || !sameLayer || !e.before) changedCoas.push({ id: e.id, name: checked.value.name, before: e.before ? contentOf(e.before) : null, after: checked.value, contentChanged: !sameContent, layer: { before: e.layerBefore, after: e.layerAfter } });
  }

  // Orders of battle: ORBAT_<NAME> sheets; a new one adds an order of battle.
  const orbats = [];
  const orbatByCode = new Map((project.orbats ?? []).map((o) => [codes.get(o.id), o]));
  for (const s of sheets.filter((x) => readSheetName(x.name).kind === 'orbat')) {
    const t = readSheet(s, problems);
    if (!isEdited(t)) continue;
    edited.push(s.name);
    const code = readSheetName(s.name).code;
    const o = orbatByCode.get(code);
    const writtenRows = new Map((written[code] ?? []).slice(1).map((r) => [cellText(r.at(-1)), Object.fromEntries(ORBAT_COLUMNS.map((c, i) => [c, cellText(r[i])]))]));
    const units = [];
    for (const { line, cells } of t.rows) {
      const where = { tab: s.name, row: line };
      const original = cells.id ? o?.units.find((u) => u.id === cells.id) : null;
      if (cells.id && !original) { problems.push({ ...where, column: 'id', reason: 'is not a unit of this order of battle (leave it empty for a new one)' }); continue; }
      const before = original ? writtenRows.get(cells.id) : null;
      const changed = original ? t.columns.filter((c) => ORBAT_COLUMNS.includes(c) && c !== 'id' && cells[c] !== before[c]) : t.columns.filter((c) => ORBAT_COLUMNS.includes(c) && c !== 'id' && (cells[c] ?? '') !== '');
      if (original && !changed.length) { units.push(original); continue; }
      const f = unitFields(cells, changed, original, templates, { reference: true });
      if (f.problem) { problems.push({ ...where, column: f.problem.field, reason: f.problem.reason }); continue; }
      const { position, facing, ...fields } = f.fields;
      const merged = { ...(original ?? {}), ...fields };
      if (merged.template === undefined) delete merged.template;
      if (!merged.sidc) { problems.push({ ...where, column: 'sidc', reason: 'is required (or a type)' }); continue; }
      const parsed = parseSymbolFields({ sidc: merged.sidc, label: merged.label ?? '', modifiers: merged.modifiers ?? {}, ...(merged.hvt !== undefined ? { hvt: merged.hvt } : {}) });
      if (parsed.problems.length) { problems.push(...parsed.problems.map((p) => ({ ...where, column: unitColumn(p.field), reason: p.reason }))); continue; }
      const unit = { ...merged, ...parsed.value };
      if (!unit.hvt) delete unit.hvt;
      units.push(unit);
    }
    orbats.push({ id: o?.id ?? null, name: o?.name ?? nameOfCode(code.replace(/^ORBAT_/, '')), before: o ?? null, after: { name: o?.name ?? nameOfCode(code.replace(/^ORBAT_/, '')), units } });
  }

  // Threat models (D67): the Threats index, and each model's TM_<NAME>_zones and TM_<NAME>_units.
  // The formation is rebuilt from the rows: a unit is in the zone and lane it names, in row order.
  const threatModels = [];
  {
    const modelsBefore = project.threatModels ?? [];
    const tmByCode = new Map(modelsBefore.map((m) => [codes.get(m.id), { id: m.id, before: m, code: codes.get(m.id), name: m.name, description: m.description ?? '', facing: undefined }]));
    const tmIndex = byName(TABS.threats) ? readSheet(byName(TABS.threats), problems) : null;
    if (tmIndex && isEdited(tmIndex)) {
      edited.push(TABS.threats);
      for (const { line, cells } of tmIndex.rows) {
        const where = { tab: TABS.threats, row: line };
        let e = cells.id ? [...tmByCode.values()].find((x) => x.id === cells.id) : null;
        if (cells.id && !e) { problems.push({ ...where, column: 'id', reason: 'is not a threat model in this workbook (leave it empty for a new one)' }); continue; }
        if (!e) {
          if (!cells.name) { problems.push({ ...where, column: 'name', reason: 'is required for a new threat model' }); continue; }
          let code = codeOf(cells.sheet || `TM_${codeOf(cells.name).replace(/^TM_/, '')}`);
          if (!/^TM_./.test(code)) code = `TM_${code}`;
          if (tmByCode.has(code)) { problems.push({ ...where, column: 'sheet', reason: `${code} is the sheet name of another threat model` }); continue; }
          e = { id: null, before: null, code, name: cells.name, description: '', facing: undefined };
          tmByCode.set(code, e);
        }
        if (cells.name) e.name = cells.name;
        if (tmIndex.columns.includes('description')) e.description = cells.description ?? '';
        if ((cells.facing ?? '') !== '') {
          const f = Number(cells.facing);
          if (!(f >= 0 && f < 360)) { problems.push({ ...where, column: 'facing', reason: 'must be degrees from 0 to less than 360 (0: the front faces up)' }); continue; }
          e.facing = f;
        }
      }
    }
    const tmSheets = sheets.map((x) => ({ sheet: x, name: readSheetName(x.name) })).filter((x) => x.name.kind === 'threat');
    for (const { name: { code } } of tmSheets) if (!tmByCode.has(code)) tmByCode.set(code, { id: null, before: null, code, name: nameOfCode(code.replace(/^TM_/, '')), description: '', facing: undefined });
    const orbatUnits = new Map(); // by label: the units a threat model's rows may name
    for (const o of project.orbats ?? []) for (const u of (orbats.find((x) => x.id === o.id)?.after.units ?? o.units)) if (u.label && !orbatUnits.has(u.label.toLowerCase())) orbatUnits.set(u.label.toLowerCase(), u);
    for (const o of orbats.filter((x) => !x.id)) for (const u of o.after.units) if (u.label && !orbatUnits.has(u.label.toLowerCase())) orbatUnits.set(u.label.toLowerCase(), u);

    for (const e of tmByCode.values()) {
      const was = e.before?.formation ?? { units: [], graphics: [] };
      const find = (type) => { const x = tmSheets.find((y) => y.name.code === e.code && y.name.type === type); return x ? readSheet(x.sheet, problems) : null; };
      const zoneTab = find('zones'); const unitTab = find('units');
      const zonesEdited = zoneTab && isEdited(zoneTab); const unitsEdited = unitTab && isEdited(unitTab);
      if (zonesEdited) edited.push(zoneTab.name);
      if (unitsEdited) edited.push(unitTab.name);
      const before = problems.length;
      // The grid: from the zones sheet when it was edited, else as it was.
      let grid = was.grid ?? null;
      if (zonesEdited) {
        const known = new Map(grid ? ['zones', 'lanes'].flatMap((a) => grid[a].flatMap((b) => [b, ...(b.parts ?? [])]).map((b) => [b.id, a])) : []);
        const axes = { zones: [], lanes: [] };
        const used = new Set();
        for (const { line, cells } of zoneTab.rows) {
          const where = { tab: zoneTab.name, row: line };
          const axis = { zone: 'zones', zones: 'zones', lane: 'lanes', lanes: 'lanes' }[(cells.axis ?? '').toLowerCase()];
          if (!axis) { problems.push({ ...where, column: 'axis', reason: 'must be zone or lane' }); continue; }
          if (cells.id && (known.get(cells.id) !== axis || used.has(cells.id))) { problems.push({ ...where, column: 'id', reason: used.has(cells.id) ? 'appears twice (copy a row without its id for a new one)' : `is not a ${axis === 'zones' ? 'zone' : 'lane'} of this threat model (leave it empty for a new one)` }); continue; }
          if (cells.id) used.add(cells.id);
          const size = Number(cells.size);
          if (!(size > 0)) { problems.push({ ...where, column: 'size', reason: 'must be its size in metres' }); continue; }
          const leaf = { id: cells.id || newId(axis === 'zones' ? 'z' : 'l'), name: cells.name ?? '', size };
          const parent = (cells['part of'] ?? '').trim();
          if (!parent) { axes[axis].push(leaf); continue; }
          const last = axes[axis].at(-1);
          if (last?.parts && last.name.toLowerCase() === parent.toLowerCase()) { last.parts.push(leaf); continue; }
          const old = grid?.[axis].find((b) => b.parts?.length && b.name.toLowerCase() === parent.toLowerCase() && !used.has(b.id));
          if (old) used.add(old.id);
          axes[axis].push({ id: old?.id ?? newId(axis === 'zones' ? 'z' : 'l'), name: parent, parts: [leaf] });
        }
        if (problems.length === before) {
          const keys = new Set(leaves(axes.zones).flatMap((z) => leaves(axes.lanes).map((l) => cellKey(z.id, l.id))));
          const cellsKept = Object.fromEntries(Object.entries(grid?.cells ?? {}).filter(([k]) => keys.has(k)));
          const parsed = parseGrid({ facing: grid?.facing ?? 0, zones: axes.zones, lanes: axes.lanes, ...(Object.keys(cellsKept).length ? { cells: cellsKept } : {}) });
          if (parsed.problems.length) problems.push(...parsed.problems.map((q) => ({ tab: zoneTab.name, row: 0, column: '', reason: `${q.field.replace(/^grid\.?/, '')} ${q.reason}`.trim() })));
          else grid = parsed.value;
        }
      }
      if (e.facing !== undefined) {
        if (grid) grid = { ...grid, facing: e.facing };
      }
      if (problems.length > before) continue;
      // The units: from the units sheet when it was edited, else as they were (leaving cells that are gone).
      let template = grid === (was.grid ?? null) ? was : withGrid({ ...was, grid: was.grid ?? grid }, () => grid);
      const lines = [];
      if (unitsEdited) {
        const zs = grid ? leaves(grid.zones) : []; const ls = grid ? leaves(grid.lanes) : [];
        const pick = (list, text) => { const t = text.trim().toLowerCase(); const hits = list.filter((x) => leafName(x).toLowerCase() === t); return hits.length === 1 ? hits[0] : (list.filter((x) => x.name.toLowerCase() === t).length === 1 ? list.find((x) => x.name.toLowerCase() === t) : null); };
        const wasUnits = new Map(was.units.map((u) => [u.id, u]));
        const seenIds = new Set();
        const slots = new Map();
        const units = [];
        for (const { line, cells } of unitTab.rows) {
          const where = { tab: unitTab.name, row: line };
          const original = cells.id ? wasUnits.get(cells.id) : null;
          if (cells.id && (!original || seenIds.has(cells.id))) { problems.push({ ...where, column: 'id', reason: original ? 'appears twice (copy a row without its id for a new unit)' : 'is not a unit of this threat model (leave it empty for a new one)' }); continue; }
          if (cells.id) seenIds.add(cells.id);
          const named = !original ? orbatUnits.get((cells.label ?? '').toLowerCase()) : null;
          const sidc = cells.sidc || original?.sidc || named?.sidc;
          if (!sidc) { problems.push({ ...where, column: 'sidc', reason: 'is required (or, in label, the name of a unit of an order of battle)' }); continue; }
          const { cell: _c, task: _t, purpose: _p, ...kept } = original ?? {};
          const u = { ...kept, sidc, label: cells.label ?? '', x: original?.x ?? 0, y: original?.y ?? 0, hvt: unitTab.columns.includes('hvt') ? (BOOL[(cells.hvt ?? '').toLowerCase()] ?? cells.hvt) : (original?.hvt ?? named?.hvt ?? false),
            ...(named?.modifiers && Object.keys(named.modifiers).length ? { modifiers: named.modifiers } : {}),
            ...(cells.task ? { task: cells.task } : {}), ...(cells.purpose ? { purpose: cells.purpose } : {}) };
          // higherFormation (D85): the unit it is under here; another unit than its order of battle's attaches it (D60).
          const higher = (cells.higherFormation ?? '').trim();
          if (unitTab.columns.includes('higherFormation') && (higher || original)) { // a new row left empty takes its order of battle's
            const { higherFormation: _h, ...others } = u.modifiers ?? {};
            const next = { ...others, ...(higher ? { higherFormation: higher } : {}) };
            if (Object.keys(next).length) u.modifiers = next; else delete u.modifiers;
          }
          if (cells.zone || cells.lane) {
            if (!grid) { problems.push({ ...where, column: 'zone', reason: `needs zones and lanes: a ${e.code}_zones sheet` }); continue; }
            const z = pick(zs, cells.zone ?? ''); const l = pick(ls, cells.lane ?? '');
            if (!z) { problems.push({ ...where, column: 'zone', reason: `"${cells.zone ?? ''}" is not one zone of this threat model (${zs.map(leafName).join(', ')})` }); continue; }
            if (!l) { problems.push({ ...where, column: 'lane', reason: `"${cells.lane ?? ''}" is not one lane of this threat model (${ls.map(leafName).join(', ')})` }); continue; }
            const k = cellKey(z.id, l.id);
            slots.set(k, (slots.get(k) ?? -1) + 1);
            u.cell = { zone: z.id, lane: l.id, slot: slots.get(k) };
          } else {
            for (const c of ['x', 'y']) if ((cells[c] ?? '') !== '') { if (NUMERIC.test(cells[c])) u[c] = Number(cells[c]); else problems.push({ ...where, column: c, reason: 'must be metres from the reference point' }); }
          }
          units.push(u); lines.push(line);
        }
        template = { ...template, units };
      }
      if (problems.length > before) continue;
      if (!e.before || unitsEdited || zonesEdited || template !== was) {
        const parsed = parseTemplate({ units: template.units, graphics: template.graphics, ...(grid ? { grid } : {}) }, { newId });
        if (parsed.problems.length) {
          problems.push(...parsed.problems.map((q) => { const m = /^template\.units\[(\d+)\]\.?(.*)$/.exec(q.field); return { tab: m ? unitTab?.name ?? e.code : zoneTab?.name ?? e.code, row: m ? lines[Number(m[1])] ?? 0 : 0, column: m ? m[2].replace(/^cell.*/, 'zone') : '', reason: m ? q.reason : `${q.field.replace(/^template\.?/, '')} ${q.reason}`.trim() }; }));
          continue;
        }
        template = parsed.value;
      }
      const templateChanged = !e.before || !jsonEqual(template, was);
      const metaChanged = !e.before || e.name !== e.before.name || e.description !== (e.before.description ?? '');
      if (templateChanged || metaChanged) threatModels.push({ id: e.id, name: e.name, description: e.description, before: e.before, metaChanged, ...(templateChanged ? { template } : {}) });
    }
  }

  // Threat COAs (D70): the statement sheet, and the phases sheet (rows of exceptions, by name: resolved when applied).
  let threatCoas; let phases;
  const RANKS = { 'most likely': 'mostLikely', mostlikely: 'mostLikely', 'most dangerous': 'mostDangerous', mostdangerous: 'mostDangerous', other: 'other', '': 'other' };
  const tcTab = byName(TABS.threatCoas) ? readSheet(byName(TABS.threatCoas), problems) : null;
  if (tcTab && isEdited(tcTab)) {
    edited.push(TABS.threatCoas);
    const known = new Map((project.threatModels ?? []).flatMap((m) => m.coas.map((c) => [c.id, { m, c }])));
    const writtenRows = new Map(threatCoaRows(project.threatModels ?? []).map((r) => [cellText(r.at(-1)), Object.fromEntries(THREAT_COA_COLUMNS.map((c, i) => [c, cellText(r[i])]))]));
    threatCoas = { added: [], changed: [] };
    for (const { line, cells } of tcTab.rows) {
      const where = { tab: TABS.threatCoas, row: line };
      const found = cells.id ? known.get(cells.id) : null;
      if (cells.id && !found) { problems.push({ ...where, column: 'id', reason: 'is not a threat COA in this workbook (leave it empty for a new one)' }); continue; }
      const before = found ? writtenRows.get(cells.id) : null;
      const changedCols = THREAT_COA_COLUMNS.filter((c) => c !== 'id' && c !== 'model' && tcTab.columns.includes(c) && (cells[c] ?? '') !== (before ? before[c] : ''));
      if (found && !changedCols.length) continue;
      const fields = {};
      if (changedCols.includes('name')) fields.name = cells.name ?? '';
      if (changedCols.includes('rank')) { const rank = RANKS[(cells.rank ?? '').toLowerCase()]; if (!rank) { problems.push({ ...where, column: 'rank', reason: 'must be most likely, most dangerous or other' }); continue; } fields.rank = rank; }
      const statement = Object.fromEntries(['who', 'what', 'when', 'where', 'why', 'how'].filter((c) => changedCols.includes(c)).map((c) => [c, cells[c] ?? '']));
      if (Object.keys(statement).length) fields.statement = statement;
      if (changedCols.includes('end state')) fields.endState = cells['end state'] ?? '';
      if (found) { threatCoas.changed.push({ modelId: found.m.id, coaId: found.c.id, name: cells.name || found.c.name, fields, line }); continue; }
      if (!cells.model || !cells.name) { problems.push({ ...where, column: cells.model ? 'name' : 'model', reason: 'is required for a new threat COA' }); continue; }
      threatCoas.added.push({ model: cells.model.trim(), name: cells.name.trim(), fields, line });
    }
    if (!threatCoas.added.length && !threatCoas.changed.length) threatCoas = undefined;
  }
  const phaseTab = byName(TABS.phases) ? readSheet(byName(TABS.phases), problems) : null;
  if (phaseTab && isEdited(phaseTab)) {
    edited.push(TABS.phases);
    const groupKey = (model, coa) => `${model.trim().toLowerCase()}|${coa.trim().toLowerCase()}`;
    const asWritten = new Map();
    for (const r of phaseRows(project.threatModels ?? [])) { const k = groupKey(cellText(r[0]), cellText(r[1])); asWritten.set(k, [...(asWritten.get(k) ?? []), r.slice(2).map(cellText)]); }
    const groups = new Map();
    const before = problems.length;
    for (const { line, cells } of phaseTab.rows) {
      const where = { tab: TABS.phases, row: line };
      const missing = ['model', 'coa', 'phase'].find((c) => !cells[c]);
      if (missing) { problems.push({ ...where, column: missing, reason: 'is required' }); continue; }
      const k = groupKey(cells.model, cells.coa);
      if (!groups.has(k)) groups.set(k, { model: cells.model.trim(), coa: cells.coa.trim(), phases: [], cells: [] });
      const g = groups.get(k);
      g.cells.push(PHASE_COLUMNS.slice(2).map((c) => cells[c] ?? ''));
      let ph = g.phases.find((x) => x.name.toLowerCase() === cells.phase.trim().toLowerCase());
      if (!ph) { ph = { name: cells.phase.trim(), time: '', rows: [] }; g.phases.push(ph); }
      if (cells.time) ph.time = cells.time;
      for (const c of ['x', 'y']) if ((cells[c] ?? '') !== '' && !NUMERIC.test(cells[c])) problems.push({ ...where, column: c, reason: 'must be metres from the reference point' });
      const out = BOOL[(cells.out ?? '').toLowerCase()];
      if (out === undefined) problems.push({ ...where, column: 'out', reason: 'must be X (the unit is no longer there) or empty' });
      if (cells.unit) ph.rows.push({ line, unit: cells.unit.trim(), zone: (cells.zone ?? '').trim(), lane: (cells.lane ?? '').trim(), ...((cells.x ?? '') !== '' || (cells.y ?? '') !== '' ? { x: Number(cells.x || 0), y: Number(cells.y || 0) } : {}), task: cells.task ?? '', purpose: cells.purpose ?? '', out: out === true });
    }
    if (problems.length === before) {
      phases = [...groups.entries()].filter(([k, g]) => JSON.stringify(g.cells) !== JSON.stringify(asWritten.get(k) ?? null)).map(([, g]) => ({ model: g.model, coa: g.coa, phases: g.phases }));
      for (const [k] of asWritten) if (!groups.has(k)) { const [model, coa] = k.split('|'); phases.push({ model, coa, phases: [] }); }
      if (!phases.length) phases = undefined;
    }
  }

  // The event matrix (D69): the Events sheet is the matrix, row for row.
  let events;
  const eventTab = byName(TABS.events) ? readSheet(byName(TABS.events), problems) : null;
  if (eventTab && isEdited(eventTab)) {
    edited.push(TABS.events);
    const was = new Set((project.eventMatrix ?? []).map((r) => r.id));
    const rows = []; const lines = [];
    for (const { line, cells } of eventTab.rows) {
      if (cells.id && !was.has(cells.id)) { problems.push({ tab: TABS.events, row: line, column: 'id', reason: 'is not a row of the event matrix (leave it empty for a new one)' }); continue; }
      rows.push({ ...(cells.id ? { id: cells.id } : {}), ...Object.fromEntries(EVENT_COLUMNS.filter((c) => c !== 'id' && cells[c]).map((c) => [c, cells[c]])) });
      lines.push(line);
    }
    const parsed = parseEventRows(rows, newId);
    if (parsed.problems.length) problems.push(...parsed.problems.map((q) => { const m = /^rows\[(\d+)\]\.?(.*)$/.exec(q.field); return { tab: TABS.events, row: m ? lines[Number(m[1])] ?? 0 : 0, column: m?.[2] ?? '', reason: q.reason }; }));
    else events = { before: project.eventMatrix ?? [], rows: parsed.value };
  }

  // Gaps (D75): the Gaps sheet is the list, row for row.
  let gaps;
  const gapTab = byName(TABS.gaps) ? readSheet(byName(TABS.gaps), problems) : null;
  if (gapTab && isEdited(gapTab)) {
    edited.push(TABS.gaps);
    const was = new Set((project.gaps ?? []).map((r) => r.id));
    const rows = []; const lines = [];
    for (const { line, cells } of gapTab.rows) {
      if (cells.id && !was.has(cells.id)) { problems.push({ tab: TABS.gaps, row: line, column: 'id', reason: 'is not a row of the gaps (leave it empty for a new one)' }); continue; }
      rows.push({ ...(cells.id ? { id: cells.id } : {}), ...Object.fromEntries(GAP_COLUMNS.filter((c) => c !== 'id' && cells[c]).map((c) => [c, cells[c]])) });
      lines.push(line);
    }
    const parsed = parseGapRows(rows, newId);
    if (parsed.problems.length) problems.push(...parsed.problems.map((q) => { const m = /^rows\[(\d+)\]\.?(.*)$/.exec(q.field); return { tab: TABS.gaps, row: m ? lines[Number(m[1])] ?? 0 : 0, column: m?.[2] ?? '', reason: q.reason }; }));
    else gaps = { before: project.gaps ?? [], rows: parsed.value };
  }

  // Weather: a forecast whose rows changed is replaced by them; a new name is a new forecast.
  const forecasts = new Map();
  const existing = new Map((project.weatherForecasts ?? []).map((f) => [f.name.toLowerCase(), f]));
  for (const [tabName, columns, rowsOf, kind] of [[TABS.forecast, FORECAST_COLUMNS, forecastRows, 'periods'], [TABS.light, LIGHT_COLUMNS, lightRows, 'light']]) {
    const s = byName(tabName);
    if (!s) continue;
    const t = readSheet(s, problems);
    if (!isEdited(t)) continue;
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

  // Critical values (D139): rows of one name are one set; a set whose rows differ is replaced by them.
  let criteria = null;
  const criteriaSheet = byName(TABS.criteria);
  const criteriaTab = criteriaSheet ? readSheet(criteriaSheet, problems) : null;
  if (criteriaTab && isEdited(criteriaTab)) {
    edited.push(TABS.criteria);
    criteria = { added: [], changed: [], removed: [] };
    const before = new Map((project.weatherCriteria ?? []).map((c) => [c.name.toLowerCase(), c]));
    const sets = new Map();
    for (const { line, cells } of criteriaTab.rows) {
      const name = (cells.name ?? '').trim();
      if (!name) { problems.push({ tab: TABS.criteria, row: line, column: 'name', reason: 'is required (the set this rule belongs to)' }); continue; }
      const key = name.toLowerCase();
      if (!sets.has(key)) sets.set(key, { name, group: '', line, rules: [], lines: [], bad: false });
      const set = sets.get(key);
      if ((cells.group ?? '').trim() && !set.group) set.group = cells.group.trim();
      const factor = (cells.factor ?? '').trim();
      if (!factor && !(cells.amber ?? '').trim() && !(cells.red ?? '').trim()) continue; // a set with no rules yet
      const level = (column) => {
        const text = (cells[column] ?? '').trim();
        if (!text) return undefined;
        if (factor === 'precipitation') return text.split(/[,;]/).map((t) => t.trim()).filter(Boolean).map((t) => PRECIPITATION_TYPES.find((k) => k.toLowerCase() === t.toLowerCase()) ?? t);
        if (NUMERIC.test(text)) return Number(text);
        problems.push({ tab: TABS.criteria, row: line, column, reason: `"${text}" is not a number` }); set.bad = true;
        return undefined;
      };
      const amber = level('amber'); const red = level('red');
      set.rules.push({ factor: RULE_FACTORS.find((f) => f.toLowerCase() === factor.toLowerCase()) ?? factor, ...(amber === undefined ? {} : { amber }), ...(red === undefined ? {} : { red }) });
      set.lines.push(line);
    }
    for (const [key, set] of sets) {
      if (set.bad) continue;
      const fields = { name: set.name, group: set.group, rules: set.rules };
      const checked = parseCriterionFields(fields);
      if (checked.problems.length) {
        problems.push(...checked.problems.map((q) => { const m = /^rules\[(\d+)\]\.?(.*)$/.exec(q.field); return { tab: TABS.criteria, row: m ? set.lines[Number(m[1])] ?? set.line : set.line, column: m ? m[2] : q.field, reason: q.reason }; }));
        continue;
      }
      const was = before.get(key);
      if (!was) criteria.added.push({ name: set.name, fields: checked.value, line: set.line });
      else if (JSON.stringify({ name: was.name, group: was.group, rules: was.rules }) !== JSON.stringify({ name: checked.value.name, group: checked.value.group ?? '', rules: checked.value.rules })) criteria.changed.push({ id: was.id, name: set.name, fields: checked.value, line: set.line });
    }
    criteria.removed = [...before.entries()].filter(([key]) => !sets.has(key)).map(([, c]) => ({ id: c.id, name: c.name }));
  }

  // The area of operations: corners in row order; an unchanged row keeps its exact point.
  let ao;
  const aoSheet = byName(TABS.ao);
  const aoTab = aoSheet ? readSheet(aoSheet, problems) : null;
  if (aoTab && isEdited(aoTab)) {
    edited.push(TABS.ao);
    const was = project.settings?.ao ?? null;
    const writtenRows = (written[TABS.ao] ?? [AO_COLUMNS, ...aoRows(was)]).slice(1).map((r) => Object.fromEntries(AO_COLUMNS.map((c, i) => [c, cellText(r[i])])));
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
    else if (points.length < 3) problems.push({ tab: TABS.ao, row: aoTab.rows[0]?.line ?? 2, column: '', whole: true, reason: `needs 3 or more corners (${points.length} given), or no rows for no area of operations` }); // of the sheet, not of a row: the form adds corners one at a time
    else ao = { value: { name, points } };
  }

  const unknown = sheets.filter((s) => readSheetName(s.name).kind === 'unknown' && !/^(units|lines)$/i.test(s.name.trim()));
  if (unknown.length) notes.push(`Sheets not read (their names do not follow the convention NAME_units, NAME_line, NAME_polygon, NAME_point, NAME_ring or ORBAT_NAME): ${unknown.map((s) => s.name).join(', ')}.`);
  return { project, edited, coas: changedCoas, orbats, threatModels, placements, replaces, ...(threatCoas ? { threatCoas } : {}), ...(phases ? { phases } : {}), ...(events ? { events } : {}), ...(gaps ? { gaps } : {}), ...(types ? { types } : {}), ...(systems ? { systems } : {}), ...(criteria ? { criteria } : {}), ...(config ? { config } : {}), ...(look ? { look } : {}), typesAfter: templates, forecasts: [...forecasts.values()], ...(ao ? { ao } : {}), problems: onePerSymbol(problems), notes };
}

const contentOf = ({ name, description, frame, symbols, graphics }) => ({ name, description: description ?? '', ...(frame ? { frame } : {}), symbols, graphics });

function emptyProject(sheets, fileName) {
  const readme = sheets.find((s) => s.name === TABS.readme);
  const title = /^COA Builder workbook: (.+)$/.exec(cellText(readme?.rows?.[0]?.[0]))?.[1];
  return { format: 'coa-builder/project', version: 1, name: (title ?? fileName.replace(/\.xlsx$/i, '')).slice(0, 120) || 'Workbook', coas: [] };
}
