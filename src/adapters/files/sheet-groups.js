// Sheets that belong to one thing are one group (D141): a COA's or a layer's units, lines, areas, points and
// rings; a threat model's zones and units; the weather's forecast, light data and critical values. The sheet
// drop-down lists the groups; the Sheet quadrant has a tab for each sheet of the group shown. Pure.
//
//   sheetGroups(names) → { key, label, sheets: { name, label }[] }[]   in the order the sheets come
//   groupOf(names, name) → the group that holds the sheet, or null
import { TABS, readSheetName } from './workbook.js';

const WEATHER = [TABS.forecast, TABS.light, TABS.criteria];
const TYPE_ORDER = ['zones', 'units', 'line', 'polygon', 'point', 'ring'];
const TYPE_LABELS = Object.freeze({ zones: 'Zones', units: 'Units', line: 'Lines', polygon: 'Areas', point: 'Points', ring: 'Rings' });

function place(name) {
  if (WEATHER.some((w) => w.toLowerCase() === name.trim().toLowerCase())) return { key: 'weather', label: 'Weather', tab: name.trim() };
  const read = readSheetName(name);
  if (read.kind === 'items' || read.kind === 'threat') return { key: read.code.toLowerCase(), label: name.trim().slice(0, name.trim().length - read.type.length - 1), tab: TYPE_LABELS[read.type], type: read.type };
  return { key: name.trim(), label: name.trim(), tab: name.trim() }; // a sheet on its own: its name
}

export function sheetGroups(names) {
  const groups = new Map();
  for (const name of names) {
    const p = place(name);
    if (!groups.has(p.key)) groups.set(p.key, { key: p.key, label: p.label, sheets: [] });
    groups.get(p.key).sheets.push({ name, label: p.tab, type: p.type ?? '' });
  }
  return [...groups.values()].map((g) => ({ ...g, sheets: g.sheets.map((s, i) => ({ ...s, i })).sort((a, b) => (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)) || a.i - b.i).map(({ name, label }) => ({ name, label })) }));
}

export const groupOf = (names, name) => sheetGroups(names).find((g) => g.sheets.some((s) => s.name === name)) ?? null;
