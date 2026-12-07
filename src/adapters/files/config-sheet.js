// The Config sheet (D121): settings a person may want to change in a table, one per row:
//   setting | value | what it does
// Two kinds of setting are here. The project's own (the classification marking) are in the project
// and travel with it anyway. The look (symbol size, labels, base map, what slides carry) is kept by
// each browser; written here on save and taken up when the workbook or field desk is opened, so a
// desk looks the same on every machine. Pure: rows out, rows in.
import { DEFAULT_MARKING } from '../../domain/settings.js';

export const CONFIG_COLUMNS = Object.freeze(['setting', 'value', 'what it does']);
const yesNo = Object.freeze(['yes', 'no']);
const YES = Object.freeze({ yes: true, y: true, true: true, x: true, 1: true, no: false, n: false, false: false, 0: false });

/** The look: { name: the setting as written, key: the browser preference, values: what it takes (yes/no for a switch), fallback, note }. */
export const LOOK_SETTINGS = Object.freeze([
  { name: 'symbol size', key: 'symbolScale', values: ['75', '100', '125', '150', '200', '250'], number: true, fallback: 100, note: 'Size of unit symbols on the map and slides, per cent.' },
  { name: 'unit and graphic labels', key: 'mapLabels', values: yesNo, fallback: true, note: 'Names on the selected COA\'s units, lines and areas.' },
  { name: 'task letters', key: 'taskLetters', values: yesNo, fallback: true, note: 'The letter on tactical task symbols (B, T, F, D…). No: drawn as obstacle effects.' },
  { name: 'task names', key: 'taskNames', values: yesNo, fallback: true, note: 'The name typed on a tactical task, after its letter.' },
  { name: 'base map', key: 'baseLayer', values: ['grid', 'osm', 'usgsTopo', 'usgsImagery'], fallback: 'grid', note: 'What is under the map: the offline grid, OpenStreetMap, the USGS topographic map or USGS imagery.' },
  { name: 'shaded relief', key: 'reliefUnder', values: yesNo, fallback: false, note: 'USGS shaded relief under the base map (United States, needs the internet).' },
  { name: 'base map opacity', key: 'baseOpacity', values: ['20', '30', '40', '50', '60', '70', '80', '90', '100'], number: true, fallback: 100, note: 'How solid the base map is drawn, per cent.' },
  { name: 'MGRS grid on the map', key: 'mgrsGrid', values: yesNo, fallback: false, note: 'The MGRS grid drawn over the map.' },
  { name: 'slide grid', key: 'slidesGrid', values: ['latlng', 'mgrs', 'none'], fallback: 'latlng', note: 'The grid on exported map slides: latitude and longitude, MGRS, or none.' },
  { name: 'slide background', key: 'slidesBackground', values: ['plain', 'map', 'osm', 'usgsTopo', 'usgsImagery'], fallback: 'plain', note: 'Under an exported map slide: plain, as on the map, or a map service.' },
  { name: 'slide legend', key: 'slidesLegend', values: yesNo, fallback: true, note: 'The legend box on exported map slides.' },
  { name: 'slide north arrow', key: 'slidesNorthArrow', values: yesNo, fallback: true, note: 'The north arrow on exported map slides.' },
  { name: 'slides as the map shows', key: 'slidesAsOnMap', values: yesNo, fallback: true, note: 'Slides carry the layers and labels switched on in Layers, not everything.' },
]);
export const MARKING_TEXT = 'classification';
export const MARKING_COLOR = 'classification colour';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const written = (setting, value) => (setting.values === yesNo ? (value === false ? 'no' : value === true ? 'yes' : setting.fallback ? 'yes' : 'no') : String(setting.values.includes(String(value)) ? value : setting.fallback));

/** What a look setting's cell means, or undefined when it is not a value it takes. */
function readLook(setting, text) {
  const t = lower(text);
  if (setting.values === yesNo) return YES[t];
  const hit = setting.values.find((v) => v.toLowerCase() === t);
  return hit === undefined ? undefined : setting.number ? Number(hit) : hit;
}

/** The look as the browser holds it now. @param {{ get(key, fallback) }} prefs */
export const lookFrom = (prefs) => Object.fromEntries(LOOK_SETTINGS.map((s) => [s.key, prefs.get(s.key, s.fallback)]));

/**
 * The sheet's rows. @param {object} settings the project's settings @param {object} [look] { preference key: value }; missing: the usual
 * @returns {any[][]}
 */
export function configRows(settings, look = {}) {
  const marking = settings?.marking ?? DEFAULT_MARKING;
  return [
    [...CONFIG_COLUMNS],
    [MARKING_TEXT, marking.text, 'The classification marking on every slide, top and bottom.'],
    [MARKING_COLOR, marking.color, 'Its banner colour, as #rrggbb (green #007a33, red #c8102e, …).'],
    ...LOOK_SETTINGS.map((s) => [s.name, written(s, look[s.key]), `${s.note} ${s.values === yesNo ? 'yes or no' : s.values.join(', ')}.`]),
  ];
}

/** What a setting's value can be, for the Sheets grid to offer; null: anything. */
export function configChoices(settingName) {
  const s = LOOK_SETTINGS.find((x) => x.name === lower(settingName));
  return s ? [...s.values] : null;
}

/**
 * Read a Config sheet's rows ({ line, cells } as readSheet gives them).
 * @returns {{ look: object, marking: { text?: string, color?: string }, problems: { row, column, reason }[] }}
 *   look: every look setting written with a value it takes; marking: the cells as typed (the caller compares and checks them)
 */
export function readConfigRows(rows) {
  const look = {};
  const marking = {};
  const problems = [];
  const seen = new Map();
  for (const { line, cells } of rows) {
    const name = lower(cells.setting);
    if (!name) continue;
    if (seen.has(name)) { problems.push({ row: line, column: 'setting', reason: `"${cells.setting}" is also on row ${seen.get(name)}: keep one` }); continue; }
    seen.set(name, line);
    const value = String(cells.value ?? '').trim();
    if (name === MARKING_TEXT) { marking.text = value; continue; }
    if (name === MARKING_COLOR) { marking.color = value; continue; }
    const setting = LOOK_SETTINGS.find((s) => s.name.toLowerCase() === name);
    if (!setting) { problems.push({ row: line, column: 'setting', reason: `"${cells.setting}" is not a setting (the settings are listed in a newly saved Config sheet)` }); continue; }
    if (value === '') continue; // left empty: as the browser has it
    const read = readLook(setting, value);
    if (read === undefined) problems.push({ row: line, column: 'value', reason: `"${value}" is not one of ${setting.values.join(', ')}` });
    else look[setting.key] = read;
  }
  return { look, marking, problems };
}
