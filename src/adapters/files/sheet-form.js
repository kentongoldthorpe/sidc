// The entry form of the Sheets workspace (D127): for each column of a sheet, what to call it, an
// example to copy, what it is and what it takes. Pure text and lists: the view draws it, and the row
// it makes is read by the same rules as any other row (planWorkbook), so the form cannot disagree
// with the sheet.
//
//   formFields(sheetName, header)  → [{ column, title, example, what, takes, needed }]  (not the app's own columns)
//   formRow(header, values)        → a row for the sheet from { column: text }
import { TABS, SHEET_TYPES, cellText } from './workbook.js';
import { lockedColumn } from './sheet-edits.js';
import { asWritten } from './sheet-folder.js';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const f = (title, example, what, takes, needed = false) => Object.freeze({ title, example, what, takes, needed });

const SYMBOL = f('Symbol', 'hostile armor platoon', 'What it is drawn as: a side, a kind, a size, and hq if it is one. Leave empty when a type is given.', 'Words, or a 20-digit symbol code');
const UNIT = Object.freeze({
  label: f('Name', '1/A/2-21', 'The unit\'s name, written beside its symbol.', 'Text'),
  sidc: SYMBOL,
  higherformation: f('Higher formation', '2-21 CA BN', 'The unit it belongs to.', 'Text'),
  additionalinformation: f('Additional information', 'Reinforced', 'A short note shown with the symbol.', 'Text'),
  staffcomments: f('Staff comments', 'Reserve', 'Text beside the symbol. Left empty, a short task is written there.', 'Text'),
  quantity: f('Quantity', '3', 'How many, shown above the symbol.', 'Text'),
  hvt: f('High-value target', 'X', 'Marks the unit as a high-value target.', 'X, or empty'),
  type: f('Type', 'Tank platoon', 'A row of the Types sheet: it gives the symbol and the equipment.', 'A name from Types'),
  equipment: f('Equipment', 'Tank gun x3; ATGM x1', 'Its own systems. A name that is in the Systems sheet draws its range ring. Write the name first, then x and the count.', 'NAME xN; NAME xN'),
  task: f('Task', 'Block AA1', 'What the unit is to do. A short one is also written beside the symbol.', 'Text'),
  purpose: f('Purpose', 'Deny the crossing', 'Why: what the task is to achieve.', 'Text'),
  mgrs: f('Grid', '11S NV 4500 2300', 'Where it is. A grid here, or lat and lng below.', 'MGRS grid', true),
  lat: f('Latitude', '35.4495', 'Only when there is no grid.', 'Decimal degrees, north positive'),
  lng: f('Longitude', '-116.5041', 'Only when there is no grid.', 'Decimal degrees, east positive'),
  facing: f('Facing', '270', 'The way its weapons point: turns its range sectors.', 'Degrees true, 0 to 359'),
  direction: f('Direction of movement', '90', 'The arrow from the symbol.', 'Degrees true, 0 to 359'),
  dtg: f('Date-time group', '081200ZDEC26', 'When this was so.', 'Text'),
});
const GRAPHIC = Object.freeze({
  label: f('Name', 'PL RED', 'Written on the line or in the area.', 'Text'),
  kind: f('Kind', 'PL', 'What it is. The list offers the codes this sheet takes.', 'A code from the list', true),
  side: f('Side', 'F', 'Whose it is: sets the colour.', 'F friendly, H hostile, N neutral, U unknown'),
  color: f('Colour', '#cc0000', 'Only to override the side\'s colour.', 'A colour code, or empty'),
  annotation: f('Annotation', 'NLT 0600', 'Text written along the line.', 'Text'),
  points: f('Points', '11S NV 4000 2500; 11S NV 5000 2500', 'The grids it runs through, in order.', 'Grids separated by ;', true),
  mgrs: f('Grid', '11S NV 4500 2400', 'Where it is. A grid here, or lat and lng.', 'MGRS grid', true),
  lat: UNIT.lat, lng: UNIT.lng,
  center: f('Centre', '11S NV 4500 2300', 'The middle of the ring.', 'MGRS grid', true),
  radius: f('Radius', '4000', 'How far out it reaches.', 'Metres', true),
  minradius: f('Inner radius', '400', 'For a sector (kind SECT): where its reach begins, if not at the centre.', 'Metres'),
  bearing: f('Bearing', '270', 'For a sector (kind SECT): the way it points.', 'Degrees true, 0 to 359'),
  arc: f('Arc', '90', 'For a sector (kind SECT): how wide it is.', 'Degrees, 1 to 360'),
});
const SHEETS = Object.freeze({
  [lower(TABS.coas)]: {
    name: f('Name', 'COA 1', 'The COA or layer. A new name here makes a new one, with its own sheets.', 'Text', true),
    type: f('Type', 'COA', 'A COA, or a layer drawn under every COA.', 'COA or layer'),
    slides: f('On slides', 'yes', 'For a layer: whether slides show it.', 'yes or no'),
    description: f('Description', 'Enemy most likely', 'A line about it.', 'Text'),
  },
  [lower(TABS.types)]: {
    name: f('Name', 'Tank platoon', 'What to call the type. Units name it in their type column.', 'Text', true),
    sidc: { ...SYMBOL, needed: true, what: 'What units of this type are drawn as: a side, a kind, a size, and hq if it is one.' },
    equipment: UNIT.equipment, hvt: UNIT.hvt,
  },
  [lower(TABS.systems)]: {
    name: f('Name', 'Tank gun', 'What to call the system. Equipment lists name it.', 'Text', true),
    role: f('Role', 'direct', 'What kind of reach it has: sets the ring\'s colour.', 'direct, indirect, airDefence, sensor or other', true),
    maxrange: f('Maximum range', '4 km', 'How far it reaches: the ring.', 'Metres, or a number and km', true),
    minrange: f('Minimum range', '400', 'Where its reach begins, if not at the unit.', 'Metres, or a number and km'),
    arc: f('Arc', '360', 'How wide it reaches. 360: all round.', 'Degrees, 1 to 360'),
  },
  [lower(TABS.criteria)]: {
    name: f('Set', 'Rotary-wing aviation', 'What the weather is rated for. Rows with the same name are one set.', 'Text', true),
    group: f('Group', 'Aviation', 'A heading the sets are listed under.', 'Text'),
    factor: f('Factor', 'windSpeedKt', 'What is measured. One row per factor.', 'One of the listed factors', true),
    amber: f('Amber at', '30', 'Where it becomes marginal, in the factor\'s own unit (°C, kt, km, ft, mm, %). For precipitation: the types, with a comma between.', 'A number, or precipitation types'),
    red: f('Red at', '40', 'Where it becomes unfavourable. Past amber, in the worse direction.', 'A number, or precipitation types'),
  },
  [lower(TABS.gaps)]: {
    gap: f('Gap', 'The order gives no time for the attack', 'What the order or the data does not say.', 'Text', true),
    why: f('Why it matters', 'Event matrix', 'What cannot be done without it.', 'Text'),
    assumption: f('Assumption', 'H-hour is BMNT', 'What you take to be so meanwhile.', 'Text'),
    status: f('Status', 'open', 'Open until it starts with decided, answered, closed, done or resolved.', 'Text'),
  },
  [lower(TABS.events)]: {
    nai: f('NAI', '1', 'The named area of interest the indicator is watched for in.', 'Text', true),
    indicator: f('Indicator', 'Tanks moving east on RTE 1', 'What is seen there.', 'Text', true),
    earliest: f('Earliest', 'H+2', 'When it could first be seen.', 'A time from H-hour: H+5, H-24'),
    latest: f('Latest', 'H+6', 'When it would last be seen.', 'A time from H-hour: H+5, H-24'),
    coa: f('COA', 'COA 1', 'The enemy COA it points to.', 'Text'),
    dp: f('Decision point', '2', 'The decision it informs.', 'Text'),
    notes: f('Notes', 'Confirm with UAS', 'Anything else.', 'Text'),
  },
  [lower(TABS.ao)]: {
    name: f('Name', 'AO IRON', 'The area of operations. The same on every row.', 'Text'),
    point: f('Point', '1', 'The corner\'s number, in order round the area.', 'A whole number'),
    mgrs: f('Grid', '11S NV 4000 2000', 'The corner. A grid here, or lat and lng.', 'MGRS grid', true),
    lat: UNIT.lat, lng: UNIT.lng,
  },
});
/** Columns the app fills in itself: not asked for. */
const OWN = Object.freeze({ [lower(TABS.coas)]: ['sheet', 'version', 'units', 'graphics'], [lower(TABS.threats)]: ['sheet', 'units'], [lower(TABS.config)]: ['what it does'] });

const helpFor = (sheetName) => {
  const name = lower(sheetName);
  if (SHEETS[name]) return SHEETS[name];
  if (name.startsWith('orbat_')) return UNIT;
  if (name.startsWith('tm_')) return name.endsWith('_units') ? UNIT : {};
  const type = SHEET_TYPES.find((t) => name.endsWith(`_${t}`));
  if (type === 'units') return UNIT;
  if (type === 'polygon') return { ...GRAPHIC, points: { ...GRAPHIC.points, example: '11S NV 4400 2800; 11S NV 4600 2800; 11S NV 4500 2900', what: 'Its corners, in order round the area.' }, label: { ...GRAPHIC.label, example: 'OBJ A' }, kind: { ...GRAPHIC.kind, example: 'OBJ' } };
  if (type === 'point') return { ...GRAPHIC, label: { ...GRAPHIC.label, example: 'CP 1' }, kind: { ...GRAPHIC.kind, example: 'CP' } };
  if (type === 'ring') return { ...GRAPHIC, label: { ...GRAPHIC.label, example: 'Mortars' }, kind: { ...GRAPHIC.kind, example: 'RING' } };
  return type ? GRAPHIC : {};
};

/**
 * The form for a sheet: one field per column a person fills in, in the sheet's order.
 * @param {string} sheetName
 * @param {any[]} header  the sheet's first row
 * @returns {{ column: string, title: string, example: string, what: string, takes: string, needed: boolean }[]}
 */
export function formFields(sheetName, header) {
  const help = helpFor(sheetName);
  const own = OWN[lower(sheetName)] ?? [];
  const isOrbat = lower(sheetName).startsWith('orbat_');
  return header.map((h) => cellText(h)).filter((c) => c && !lockedColumn(c) && !own.includes(lower(c))).map((column) => {
    const known = help[lower(column)];
    const needed = isOrbat && lower(column) === 'label' ? true : known?.needed ?? false;
    return { column, title: known?.title ?? column, example: known?.example ?? '', what: known?.what ?? '', takes: known?.takes ?? 'Text', needed };
  });
}

/** A sheet row from what the form holds: each value under its column, the rest empty. */
export const formRow = (header, values) => header.map((h) => asWritten(String(values[cellText(h)] ?? '').trim())); // a number as a number, as typed in the grid
