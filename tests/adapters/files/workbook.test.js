// The workbook (D51, D52): a project as an Excel workbook whose sheets are named by a convention.
// Untouched, it opens to exactly the project; edited, only the cells that were changed are applied;
// a sheet added by the convention adds what it names.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHarness, okValue } from '../../support/app-harness.js';
import { writeXlsx, readXlsx } from '../../../src/adapters/files/xlsx.js';
import { workbookSheets, planWorkbook, readSheetName, sheetCodes, TABS, UNIT_COLUMNS, ORBAT_COLUMNS, GRAPHIC_COLUMNS } from '../../../src/adapters/files/workbook.js';
import { treeHashes, changesSince } from '../../../src/domain/coa-tree.js';

const INF = '10031000001211000000';
const APC = '10061000001211020000';

async function project() {
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  let r = 1;
  const add = async (fields) => (okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: r++, sidc: INF, ...fields }))).symbol;
  const u1 = await add({ position: { lat: 38.88951722841328, lng: -77.03522051958214 }, label: '1 MRC', modifiers: { higherFormation: '2 BCT' }, weapons: [{ name: 'M777', role: 'indirect', maxRange: 24000 }] });
  const u2 = await add({ position: { mgrs: '18S UJ 2410 0702' }, label: '2 MRC', hvt: true });
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: r++, kind: 'phaseLine', label: 'PL GOLD', points: [{ mgrs: '18S UJ 2200 0600' }, { mgrs: '18S UJ 2600 0600' }] }));
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: r++, kind: 'rangeRing', label: 'R1', center: { mgrs: '18S UJ 2300 0650' }, radius: 3000 }));
  const layer = okValue(await h.dispatch('coa.create', { name: 'EVENT TEMP', layer: { slides: true } }));
  okValue(await h.dispatch('graphic.add', { coaId: layer.id, expectedRevision: 1, kind: 'nai', label: '1', points: [{ mgrs: '18S UJ 2300 0600' }, { mgrs: '18S UJ 2400 0600' }, { mgrs: '18S UJ 2400 0700' }] }));
  okValue(await h.dispatch('graphic.add', { coaId: layer.id, expectedRevision: 2, kind: 'decisionPoint', label: '2', points: [{ mgrs: '18S UJ 2500 0650' }] }));
  okValue(await h.dispatch('orbat.create', { name: '21 APC', units: [{ sidc: APC, label: '1/21', modifiers: { higherFormation: '21 APC', quantity: '10' } }, { sidc: APC, label: '2/21' }] }));
  okValue(await h.dispatch('unit-template.create', { name: 'BMP-2 Coy', sidc: APC, label: 'MRC', weapons: [{ name: '30 mm', role: 'direct', maxRange: 2000 }] }));
  const f = okValue(await h.dispatch('weather.create', { name: 'Fcst 1' }));
  okValue(await h.dispatch('weather.import', { forecastId: f.id, expectedRevision: f.revision, periods: [{ date: '2026-11-29', half: '0000-1200', windSpeedKt: 10 }], light: [{ date: '2026-11-29', sunrise: '0645' }] }));
  okValue(await h.dispatch('settings.update', { expectedRevision: 0, ao: { name: 'AO IRON', points: [{ lat: 38.8812345678, lng: -77.05 }, { lat: 38.88, lng: -76.95 }, { lat: 38.95, lng: -76.95 }] } }));
  return { doc: okValue(await h.query('project.export')), coaId: coa.id, layerId: layer.id, u1, u2 };
}
let n = 0;
const newId = (p) => `${p}-new-${++n}`;
async function roundTrip(doc) { return (await readXlsx(await writeXlsx(workbookSheets(doc, { savedAt: '2026-11-30T10:00:00Z' })))).sheets; }
const sheet = (sheets, name) => sheets.find((s) => s.name === name);
const col = (name, columns) => columns.indexOf(name);

describe('the sheet convention', () => {
  it('names sheets NAME_type, COAs COA_…, ORBATs ORBAT_…, within 31 characters, unique', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    assert.deepEqual(sheets.map((s) => s.name), ['README', 'COAs', 'AO', 'Types', 'Systems', 'ORBAT_21_APC', 'Threats', 'Threat COAs', 'Phases', 'COA_1_units', 'COA_1_line', 'COA_1_polygon', 'COA_1_point', 'COA_1_ring', 'EVENT_TEMP_line', 'EVENT_TEMP_polygon', 'EVENT_TEMP_point', 'Events', 'Gaps', 'Weapons', 'Forecast', 'Light', 'Critical values', 'Config', '_data']);
    assert.equal(sheets.at(-1).hidden, true);
    assert.deepEqual(readSheetName('EVENT_TEMP_polygon'), { kind: 'items', code: 'EVENT_TEMP', type: 'polygon' });
    assert.deepEqual(readSheetName('orbat_21_apc'), { kind: 'orbat', code: 'ORBAT_21_APC' });
    assert.deepEqual(readSheetName('Notes'), { kind: 'unknown', code: 'NOTES' });
    const codes = sheetCodes({ coas: [{ id: 'a', name: 'Envelopment, main effort north of the river' }, { id: 'b', name: 'envelopment main effort north of the river!' }, { id: 'c', name: 'COA_1', layer: { slides: true } }], orbats: [] });
    assert.deepEqual([...codes.values()], ['COA_ENVELOPMENT_MAIN_EF', 'COA_ENVELOPMENT_MAIN_2', 'L_COA_1']);
    for (const c of codes.values()) assert.ok(`${c}_polygon`.length <= 31);
  });

  it('the units sheet starts with the ORBAT sheet\'s columns, in the same order, so rows copy across', () => {
    assert.deepEqual(UNIT_COLUMNS.slice(0, ORBAT_COLUMNS.length - 1), ORBAT_COLUMNS.slice(0, -1));
  });
});

describe('the workbook', () => {
  it('carries the customised legend and a turned frame with the slide settings (D110, D113)', async () => {
    const { doc } = await project();
    const settings = { ...doc.settings, frame: { aspect: '16:9', center: { lat: 38.9, lng: -77 }, width: 0.4, rotation: 250 }, legend: { hidden: ['1 MRC'], added: [{ text: 'Obstacle belt', color: '#00882e', mark: 'dashed' }] } };
    const plan = planWorkbook(await roundTrip({ ...doc, settings }), { newId });
    assert.deepEqual(plan.project.settings, settings);
    assert.deepEqual(plan.problems, []);
  });

  it('opens untouched to exactly the project, with no edits', async () => {
    const { doc } = await project();
    const plan = planWorkbook(await roundTrip(doc), { newId });
    assert.deepEqual(plan.project, doc);
    assert.deepEqual([plan.edited, plan.coas, plan.orbats, plan.forecasts, plan.problems], [[], [], [], [], []]);
  });

  it('applies only the cells changed: a rename, a new grid, a deleted row, a new row, an area moved, a point added', async () => {
    const { doc, coaId, layerId, u1, u2 } = await project();
    const sheets = await roundTrip(doc);
    const units = sheet(sheets, 'COA_1_units').rows;
    units.find((r) => r.at(-1) === u1.id)[col('label', UNIT_COLUMNS)] = '1 MRC (-)';
    units.splice(units.findIndex((r) => r.at(-1) === u2.id), 1);
    units.push(['Recon', INF, '', '', '', '', 'x', '', '', '', '', '18S UJ 2500 0700']);
    const naiRow = sheet(sheets, 'EVENT_TEMP_polygon').rows[1];
    naiRow[col('points', GRAPHIC_COLUMNS.polygon)] = '18S UJ 2300 0610; 18S UJ 2400 0610; 18S UJ 2400 0710';
    sheet(sheets, 'EVENT_TEMP_point').rows.push(['3', 'KT', 'N', '', '38.9N 77.02W']);
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['COA_1_units', 'EVENT_TEMP_polygon', 'EVENT_TEMP_point']);
    const coa = plan.coas.find((c) => c.id === coaId);
    assert.deepEqual(changesSince(coa.before, coa.after).changes.map((c) => (c.theirs ? `add ${c.theirs.label}` : c.fields ? `change ${Object.keys(c.fields)}` : `remove ${c.id === u2.id ? '2 MRC' : c.id}`)), ['change label', 'add Recon', 'remove 2 MRC']);
    const one = coa.after.symbols.find((s) => s.id === u1.id);
    assert.deepEqual([one.position, one.weapons, one.modifiers], [u1.position, u1.weapons, { higherFormation: '2 BCT' }], 'untouched fields keep every digit');
    assert.equal(coa.after.graphics.length, 2, 'the line and ring sheets were not edited: kept');
    const layer = plan.coas.find((c) => c.id === layerId);
    assert.deepEqual(changesSince(layer.before, layer.after).changes.map((c) => (c.theirs ? `add ${c.theirs.kind} ${c.theirs.label}` : `change ${Object.keys(c.fields)}`)), ['change points', 'add keyTerrain 3']);
    assert.deepEqual(layer.after.graphics.at(-1).points, [{ lat: 38.9, lng: -77.02 }]);
  });

  it('a sheet added by the convention adds a COA, a layer or an order of battle', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    sheets.splice(5, 0,
      { name: 'COA_2_units', rows: [UNIT_COLUMNS, ['A', INF, '', '', '', '', '', '', '', '', '', '18S UJ 2348 0648']] },
      { name: 'OBSTACLES_line', rows: [GRAPHIC_COLUMNS.line, ['Wire', 'LN', 'H', '', '', '18S UJ 2200 0600; 18S UJ 2300 0600']] },
      { name: 'ORBAT_3_MRB', rows: [ORBAT_COLUMNS, ['1/3', APC], ['2/3', '', '', '', '', '', '', 'BMP-2 Coy']] });
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.coas.map((c) => [c.name, c.before ? 'changed' : 'new', c.layer.after ? 'layer' : 'COA', c.after.symbols.length + c.after.graphics.length]), [['COA 2', 'new', 'COA', 1], ['OBSTACLES', 'new', 'layer', 1]]);
    assert.deepEqual(plan.orbats.map((o) => [o.name, o.id, o.after.units.map((u) => [u.label, u.sidc, u.template ?? '', u.weapons?.length ?? 0])]), [['3 MRB', null, [['1/3', APC, '', 0], ['2/3', APC, 'BMP-2 Coy', 0]]]], 'a unit of a type: its symbol filled in, its weapons and equipment looked up, not copied (D66)');
  });

  it('a unit\'s task and purpose are columns: written from its notes, changed there, the task beside the symbol unless something else is (D126)', async () => {
    const { doc, coaId, u1, u2 } = await project();
    const sheets = await roundTrip(doc);
    const units = sheet(sheets, 'COA_1_units').rows;
    const [task, purpose, staff] = ['task', 'purpose', 'staffComments'].map((c) => col(c, UNIT_COLUMNS));
    const r1 = units.find((r) => r.at(-1) === u1.id);
    const r2 = units.find((r) => r.at(-1) === u2.id);
    r1[task] = 'Block AA1'; r1[purpose] = 'Deny the crossing.';
    r2[task] = 'Fix the lead battalion in EA RED so that it cannot reinforce the main effort'; r2[staff] = 'Reserve';
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    const after = plan.coas.find((c) => c.id === coaId).after;
    const [a, b] = [u1, u2].map((u) => after.symbols.find((s) => s.id === u.id));
    assert.deepEqual([a.details.notes, a.modifiers.staffComments, a.weapons], ['Task: Block AA1. Purpose: Deny the crossing.', 'Block AA1', u1.weapons]);
    assert.deepEqual([b.details.notes, b.modifiers.staffComments], ['Task: Fix the lead battalion in EA RED so that it cannot reinforce the main effort.', 'Reserve']);
    // written back in its columns; a changed task moves the text beside the symbol with it, an emptied one takes both away
    const again = workbookSheets({ ...doc, coas: doc.coas.map((c) => (c.id === coaId ? { ...c, ...after } : c)) }, { savedAt: '2026-12-08T10:00:00Z' });
    const rows = sheet(again, 'COA_1_units').rows;
    const w1 = rows.find((r) => r.at(-1) === u1.id);
    assert.deepEqual([w1[task], w1[purpose], w1[staff]], ['Block AA1', 'Deny the crossing', 'Block AA1']);
    w1[task] = 'Delay'; w1[purpose] = '';
    const plan2 = planWorkbook(again, { newId });
    assert.deepEqual([plan2.problems, plan2.edited], [[], ['COA_1_units']]);
    const next = plan2.coas.find((c) => c.id === coaId).after.symbols.find((s) => s.id === u1.id);
    assert.deepEqual([next.details.notes, next.modifiers.staffComments], ['Task: Delay.', 'Delay']);
  });

  it('ORBAT rows pasted into a units sheet, with grids filled in, become units', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    const orbat = sheet(sheets, 'ORBAT_21_APC').rows.slice(1);
    const units = sheet(sheets, 'COA_1_units').rows;
    orbat.forEach((r, i) => units.push([...r.slice(0, ORBAT_COLUMNS.length - 1), 'Block AA1', 'Deny the crossing', `18S UJ 25${i}0 0700`])); // columns A–I, then task, purpose and the grid
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    const added = plan.coas[0].after.symbols.slice(-2);
    assert.deepEqual(added.map((s) => [s.label, s.sidc, s.modifiers]), [['1/21', APC, { higherFormation: '21 APC', quantity: '10', staffComments: 'Block AA1' }], ['2/21', APC, { staffComments: 'Block AA1' }]]);
    assert.equal(added[0].details.notes, 'Task: Block AA1. Purpose: Deny the crossing.', 'task and purpose head the notes (D126)');
  });

  it('the index renames, describes, makes a layer, and adds; problems are named by sheet, row and column', async () => {
    const { doc, coaId, layerId } = await project();
    let sheets = await roundTrip(doc);
    const index = sheet(sheets, 'COAs').rows;
    index.find((r) => r.at(-1) === coaId)[0] = 'COA 1 Envelopment';
    index.find((r) => r.at(-1) === layerId)[3] = 'no';
    index.push(['MCOO', '', 'layer', 'yes', 'Obstacles and corridors']);
    let plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.coas.map((c) => [c.name, c.before ? 'changed' : 'new', c.layer.after]), [['COA 1 Envelopment', 'changed', null], ['EVENT TEMP', 'changed', { slides: false }], ['MCOO', 'new', { slides: true }]]);
    sheets = await roundTrip(doc);
    sheet(sheets, 'COA_1_units').rows[1][col('mgrs', UNIT_COLUMNS)] = '18S ZZ 99';
    sheet(sheets, 'COA_1_line').rows[1][1] = 'OBJ';
    sheet(sheets, 'COA_1_units').rows.push(['X', '', '', '', '', '', '', 'Nope', '', '18S UJ 2348 0648']);
    plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems.map((p) => [p.tab, p.row, p.column]), [['COA_1_units', 2, 'mgrs'], ['COA_1_units', 4, 'type'], ['COA_1_line', 2, 'kind']]);
    assert.match(plan.problems[2].reason, /put it on a _polygon sheet/);
  });

  it('a COA with nothing drawn has its line, area and point sheets all the same: a place to type control measures (D124)', async () => {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    const empty = okValue(await h.query('project.export'));
    const names = workbookSheets(empty, { savedAt: '2026-12-07T10:00:00Z' }).map((s) => s.name);
    assert.deepEqual(names.filter((n) => n.startsWith('COA_1')), ['COA_1_units', 'COA_1_line', 'COA_1_polygon', 'COA_1_point']);
    const sheets = workbookSheets(empty, { savedAt: '2026-12-07T10:00:00Z' });
    const line = sheets.find((s) => s.name === 'COA_1_line');
    const row = line.rows[0].map((c) => ({ label: 'PL RED', kind: 'PL', points: '18S UJ 2200 0600; 18S UJ 2600 0600' })[c] ?? '');
    line.rows.push(row);
    const plan = planWorkbook(sheets, { newId, fileName: 'x' });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['COA_1_line']);
  });

  it('reads a symbol written in words, and names a word it does not know (D125)', async () => {
    const sheets = [
      { name: 'Types', rows: [['name', 'sidc', 'equipment'], ['Tank platoon', 'hostile armor platoon', '']] },
      { name: 'COA_A_units', rows: [UNIT_COLUMNS, ['1 MRC', 'Hostile Mech Infantry Company', '', '', '', '', '', '', '', '', '', '18S UJ 2348 0648']] },
    ];
    const plan = planWorkbook(sheets, { newId, fileName: 'x.xlsx' });
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.types.added[0].fields.sidc, '10061000141205000000');
    const bad = planWorkbook([{ name: 'COA_A_units', rows: [UNIT_COLUMNS, ['1 MRC', 'hostile tnak', '', '', '', '', '', '', '', '', '', '18S UJ 2348 0648']] }], { newId, fileName: 'x.xlsx' });
    assert.match(bad.problems.map((q) => `${q.tab} ${q.row} ${q.column}: ${q.reason}`).join('|'), /COA_A_units 2 sidc: "tnak" is not a word for a symbol/);
    assert.equal(bad.problems.length, 1, 'said once');
    const kind = planWorkbook([{ name: 'COA_A_line', rows: [GRAPHIC_COLUMNS.line, ['x', 'wall', 'F', '', '', '18S UJ 2200 0600; 18S UJ 2600 0600']] }], { newId, fileName: 'x.xlsx' });
    assert.match(kind.problems[0].reason, /"wall" is not a kind: on a _line sheet write one of PL, BDY, AXIS/);
  });

  it('a workbook with no _data (made by hand) is all new: a shell to load everything at once', async () => {
    const sheets = [
      { name: 'COA_A_units', rows: [UNIT_COLUMNS, ['1 MRC', INF, '', '', '', '', '', '', '', '', '', '18S UJ 2348 0648']] },
      { name: 'COA_A_line', rows: [GRAPHIC_COLUMNS.line, ['PL GOLD', 'PL', 'F', '', '', '18S UJ 2200 0600; 18S UJ 2600 0600']] },
      { name: 'ORBAT_ENEMY', rows: [ORBAT_COLUMNS, ['1/21', APC]] },
      { name: 'Light', rows: [['forecast', 'date', 'sunrise', 'sunset'], ['Fcst', '2026-11-29', 0.2708333333, 1700]] },
    ];
    const plan = planWorkbook(sheets, { newId, fileName: 'Exercise IRON.xlsx' });
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.project.name, 'Exercise IRON');
    assert.deepEqual(plan.coas.map((c) => [c.name, c.after.symbols.map((s) => s.label), c.after.graphics.map((g) => g.label)]), [['COA A', ['1 MRC'], ['PL GOLD']]]);
    assert.deepEqual(plan.orbats.map((o) => o.name), ['ENEMY']);
    assert.deepEqual(plan.forecasts[0].light, [{ date: '2026-11-29', sunrise: '0630', sunset: '1700' }]);
    assert.ok(treeHashes(plan.coas[0].after).root);
  });
});

describe('the AO sheet', () => {
  it('a changed grid moves that corner, a new row adds one, the rest keep every digit; no rows: no AO', async () => {
    const { doc } = await project();
    let sheets = await roundTrip(doc);
    const ao = sheet(sheets, TABS.ao).rows;
    ao[3][2] = '18S UJ 3000 1000';
    ao.push(['', 4, '', 38.95, -77.05]);
    let plan = planWorkbook(sheets, { newId });
    assert.deepEqual([plan.problems, plan.edited], [[], ['AO']]);
    assert.deepEqual(plan.ao.value.points[0], { lat: 38.8812345678, lng: -77.05 });
    assert.equal(plan.ao.value.points.length, 4);
    sheets = await roundTrip(doc);
    sheet(sheets, TABS.ao).rows.splice(1);
    plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.ao, { value: null });
  });
});

describe('the workbook, saved by other programs', () => {
  const fixture = async (name) => (await readXlsx(new Uint8Array(readFileSync(new URL(`../../fixtures/xlsx/${name}`, import.meta.url))))).sheets;

  it('saved again by LibreOffice, untouched: no edits (numbers kept at 15 digits are the same numbers)', async () => {
    const plan = planWorkbook(await fixture('workbook-libreoffice.xlsx'), { newId });
    assert.deepEqual([plan.edited, plan.problems, plan.coas, plan.forecasts], [[], [], [], []]);
    assert.equal(plan.project.coas[0].symbols[0].position.lat, 38.88951722841328, 'the project, exactly');
  });

  it('then edited in another program (openpyxl): exactly those edits', async () => {
    const plan = planWorkbook(await fixture('workbook-edited.xlsx'), { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['COA_1_units', 'Light']);
    const { before, after } = plan.coas[0];
    assert.deepEqual(changesSince(before, after).changes.map((c) => (c.theirs ? `add ${c.theirs.label}` : `change ${Object.keys(c.fields)}`)), ['change label', 'add Recon']);
    assert.equal(after.symbols[0].position.lat, 38.88951722841328);
    assert.deepEqual(plan.forecasts.map((f) => [f.name, f.light?.[0].sunrise]), [['F', '0650']]);
  });

  it('a version 1 workbook (before the convention) still opens, with its data and a note', async () => {
    const plan = planWorkbook(await fixture('workbook-v1.xlsx'), { newId });
    assert.deepEqual([plan.problems, plan.edited], [[], []]);
    assert.equal(plan.project.coas[0].name, 'COA 1');
    assert.match(plan.notes[0], /saved before sheets were named by the convention/);
  });
});

describe('the equipment column (D55)', () => {
  it('writes a unit’s own equipment as text, and reads an edit back keeping its other details', async () => {
    const h = createHarness();
    okValue(await h.dispatch('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '2-21', details: { strength: '57 veh', equipment: [{ name: 'ZBL-08C ACV', count: 2 }] } },
      { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' } },
    ] }));
    const doc = okValue(await h.query('project.export'));
    const sheets = await roundTrip(doc);
    const rows = sheet(sheets, 'ORBAT_21_BDE').rows;
    const e = col('equipment', ORBAT_COLUMNS);
    assert.equal(rows[1][e], 'ZBL-08C ACV x2');
    rows[1][e] = 'ZBL-08C ACV x2; QW-18 x6';
    rows[2][e] = 'ZBL-08 IFV x14';
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    const [u1, u2] = plan.orbats[0].after.units;
    assert.deepEqual(u1.details, { strength: '57 veh', equipment: [{ name: 'ZBL-08C ACV', count: 2 }, { name: 'QW-18', count: 6 }] });
    assert.deepEqual(u2.details, { equipment: [{ name: 'ZBL-08 IFV', count: 14 }] });
    assert.equal(col('equipment', UNIT_COLUMNS), e, 'the same column in every units sheet');
  });
});
