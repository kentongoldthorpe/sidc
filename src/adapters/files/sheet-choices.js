// What can go in a cell of a workbook sheet (D118): the values a column takes, to offer while typing
// in the Sheets workspace. Suggestions only: what is typed is still read and checked by planWorkbook,
// the one set of rules. Pure: the sheets as they stand (drafts included) in, a list of texts out.
import { TABS, SHEET_TYPES, cellText } from './workbook.js';
import { KIND_CODES, SIDE_CODES } from '../export/worksheets.js';
import { GRAPHIC_KINDS } from '../../domain/graphic.js';
import { WEAPON_ROLES } from '../../domain/weapon.js';
import { RULE_FACTORS } from '../../domain/weather.js';
import { configChoices } from './config-sheet.js';
import { SYMBOL_WORDS } from '../../domain/symbol-words.js';

/** Symbols in words to pick from (D125): the two sides that are drawn most, each kind, at the sizes a COA is built of. A code can still be typed. */
const SYMBOL_CHOICES = Object.freeze(['hostile', 'friendly'].flatMap((side) => SYMBOL_WORDS.kinds.flatMap((kind) => ['platoon', 'company', 'battalion'].map((size) => `${side} ${kind} ${size}`))));

const lower = (s) => String(s ?? '').trim().toLowerCase();
const SHAPES_ON = Object.freeze({ line: ['line'], polygon: ['area'], point: ['point'], ring: ['circle', 'sector'] });
const MAX = 400;

/** The texts in a named column of a sheet, without blanks or repeats, in sheet order. */
function columnOf(sheet, column) {
  const at = (sheet?.rows?.[0] ?? []).findIndex((h) => lower(cellText(h)) === lower(column));
  if (at < 0) return [];
  return [...new Set(sheet.rows.slice(1).map((row) => cellText(row[at]).trim()).filter(Boolean))];
}
const typeOf = (name) => SHEET_TYPES.find((t) => lower(name).endsWith(`_${t}`)) ?? null;
const isOrbat = (name) => lower(name).startsWith('orbat_');

/**
 * @param {string} sheetName
 * @param {string} column  the column's heading
 * @param {{ name: string, rows: any[][] }[]} sheets  every sheet as it stands
 * @param {any[] | null} [row]  the row being typed in (the Config sheet's choices depend on its setting)
 * @returns {string[] | null}  null: anything goes
 */
export function columnChoices(sheetName, column, sheets, row = null) {
  const col = lower(column);
  const named = (name) => sheets.find((s) => lower(s.name) === lower(name)) ?? null;
  const orbatUnits = () => sheets.filter((s) => isOrbat(s.name)).flatMap((s) => columnOf(s, 'label'));
  const cap = (list) => { const out = [...new Set(list)].slice(0, MAX); return out.length ? out : null; };
  const type = typeOf(sheetName);
  if (col === 'sidc') return [...SYMBOL_CHOICES];
  if (type === 'units' || isOrbat(sheetName)) {
    if (col === 'type') return cap(columnOf(named(TABS.types), 'name'));
    if (col === 'hvt') return ['X'];
    if (col === 'highformation' || col === 'higherformation') return cap([...columnOf(named(sheetName), 'label'), ...orbatUnits()]);
    if (col === 'label' && !isOrbat(sheetName)) return cap(orbatUnits()); // a unit called like an order-of-battle unit is that unit
    return null;
  }
  if (type) {
    if (col === 'kind') return Object.entries(KIND_CODES).filter(([, kind]) => SHAPES_ON[type].includes(GRAPHIC_KINDS[kind])).map(([code]) => code);
    if (col === 'side') return Object.keys(SIDE_CODES);
    return null;
  }
  const sheet = lower(sheetName);
  if (sheet === lower(TABS.coas)) {
    if (col === 'type') return ['COA', 'layer'];
    if (col === 'slides') return ['yes', 'no'];
    if (col === 'threat model') return cap(columnOf(named(TABS.threats), 'name'));
  }
  if ((sheet === lower(TABS.threatCoas) || sheet === lower(TABS.phases)) && col === 'model') return cap(columnOf(named(TABS.threats), 'name'));
  if (sheet === lower(TABS.types) && col === 'hvt') return ['X'];
  if (sheet === lower(TABS.config) && col === 'value' && row) { // what this row's setting takes
    const at = (named(sheetName)?.rows?.[0] ?? []).findIndex((h) => lower(cellText(h)) === 'setting');
    return at < 0 ? null : configChoices(cellText(row[at]));
  }
  if (sheet === lower(TABS.systems) && col === 'role') return [...WEAPON_ROLES];
  if (sheet === lower(TABS.criteria)) {
    if (col === 'factor') return [...RULE_FACTORS];
    if (col === 'name') return cap(columnOf(named(TABS.criteria), 'name'));
    if (col === 'group') return cap(columnOf(named(TABS.criteria), 'group'));
  }
  if (sheet === lower(TABS.gaps) && col === 'status') return ['open', 'decided', 'answered', 'closed'];
  return null;
}
