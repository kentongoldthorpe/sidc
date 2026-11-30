// The workbook (D51): a project as an Excel workbook. Untouched, it opens to exactly the project;
// edited, only the cells that were changed are applied.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { writeXlsx, readXlsx } from '../../../src/adapters/files/xlsx.js';
import { workbookSheets, planWorkbook, TABS, UNIT_COLUMNS, LINE_COLUMNS } from '../../../src/adapters/files/workbook.js';
import { treeHashes, changesSince } from '../../../src/domain/coa-tree.js';

const INF = '10031000001211000000';

async function project() {
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  let r = 1;
  const add = async (fields) => (okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: r++, sidc: INF, ...fields }))).symbol;
  const u1 = await add({ position: { lat: 38.88951722841328, lng: -77.03522051958214 }, label: '1 MRC', modifiers: { higherFormation: '2 BCT' }, weapons: [{ name: 'M777', role: 'indirect', maxRange: 24000 }] });
  const u2 = await add({ position: { mgrs: '18S UJ 2410 0702' }, label: '2 MRC', hvt: true });
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: r++, kind: 'phaseLine', label: 'PL GOLD', points: [{ mgrs: '18S UJ 2200 0600' }, { mgrs: '18S UJ 2600 0600' }] }));
  okValue(await h.dispatch('graphic.add', { coaId: coa.id, expectedRevision: r++, kind: 'rangeRing', label: 'R1', center: { mgrs: '18S UJ 2300 0650' }, radius: 3000 }));
  const f = okValue(await h.dispatch('weather.create', { name: 'Fcst 1' }));
  okValue(await h.dispatch('weather.import', { forecastId: f.id, expectedRevision: f.revision, periods: [{ date: '2026-11-29', half: '0000-1200', windSpeedKt: 10 }, { date: '2026-11-29', half: '1200-2400', windSpeedKt: 5 }], light: [{ date: '2026-11-29', sunrise: '0645' }] }));
  okValue(await h.dispatch('settings.update', { expectedRevision: 0, ao: { name: 'AO IRON', points: [{ lat: 38.8812345678, lng: -77.05 }, { lat: 38.88, lng: -76.95 }, { lat: 38.95, lng: -76.95 }] } }));
  return { doc: okValue(await h.query('project.export')), coaId: coa.id, u1, u2 };
}
let n = 0;
const newId = (p) => `${p}-new-${++n}`;
async function roundTrip(doc) { return (await readXlsx(await writeXlsx(workbookSheets(doc, { savedAt: '2026-11-30T10:00:00Z' })))).sheets; }
const sheet = (sheets, name) => sheets.find((s) => s.name === name);
const col = (name, columns) => columns.indexOf(name);

describe('the workbook', () => {
  it('opens untouched to exactly the project, with no edits', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    assert.deepEqual(sheets.map((s) => [s.name, s.hidden]), [['README', false], ['COAs', false], ['Units', false], ['Lines', false], ['Weapons', false], ['Forecast', false], ['Light', false], ['AO', false], ['_data', true]]);
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.project, doc);
    assert.deepEqual([plan.edited, plan.coas, plan.forecasts, plan.problems], [[], [], [], []]);
    assert.equal(sheet(sheets, TABS.units).rows[1][col('mgrs', UNIT_COLUMNS)], '18S UJ 2348 0648', 'its grid, beside lat and lng');
    assert.deepEqual(sheet(sheets, TABS.lines).rows.slice(1).map((r) => [r[col('kind', LINE_COLUMNS)], r[col('points', LINE_COLUMNS)]]), [['PL', '18S UJ 2200 0600; 18S UJ 2600 0600'], ['RING', '18S UJ 2300 0650']]);
  });

  it('applies only the cells that were changed: a rename, a new grid, a deleted row, a new row, a line moved', async () => {
    const { doc, coaId, u1, u2 } = await project();
    const sheets = await roundTrip(doc);
    const units = sheet(sheets, TABS.units).rows;
    const row1 = units.find((r) => r.at(-1) === u1.id);
    row1[col('label', UNIT_COLUMNS)] = '1 MRC (-)'; // rename only: its position keeps every digit
    units.splice(units.findIndex((r) => r.at(-1) === u2.id), 1); // deleted
    units.push(['COA 1', INF, '', '', '18S UJ 2500 0700', 'Recon', '', '', '', '', '', '', '', 'x']); // new, by grid, an HVT
    const lines = sheet(sheets, TABS.lines).rows;
    lines[1][col('points', LINE_COLUMNS)] = '18S UJ 2200 0610; 18S UJ 2600 0610';
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['Units', 'Lines']);
    assert.equal(plan.coas.length, 1);
    const { before, after } = plan.coas[0];
    const delta = changesSince(before, after);
    assert.deepEqual(delta.changes.map((c) => [c.theirs ? 'add' : c.fields ? `change ${Object.keys(c.fields)}` : 'remove', c.id === u2.id ? '2 MRC' : c.id === u1.id ? '1 MRC' : c.kind]),
      [['change label', '1 MRC'], ['add', 'unit'], ['remove', '2 MRC'], ['change points', 'line']]);
    const one = after.symbols.find((s) => s.id === u1.id);
    assert.deepEqual([one.position, one.weapons, one.modifiers], [u1.position, u1.weapons, { higherFormation: '2 BCT' }], 'untouched fields keep every digit, and what the tabs do not show');
    const recon = after.symbols.find((s) => s.label === 'Recon');
    assert.deepEqual([recon.hvt, recon.sidc], [true, INF]);
    assert.match(recon.id, /^sym-new-/, 'a new id');
    assert.equal(plan.coas[0].id, coaId);
  });

  it('a new COA row, units for a COA not yet there, a COA renamed, and weather edits', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    const coas = sheet(sheets, TABS.coas).rows;
    coas[1][0] = 'COA 1 Envelopment';
    coas.push(['COA 2', 'The other one']);
    sheet(sheets, TABS.units).rows.push(['COA 3', INF, 38.9, -77, '', 'A']);
    const fc = sheet(sheets, TABS.forecast).rows;
    fc[1][fc[0].indexOf('wind_kt')] = 25;
    fc.push(['Fcst 2', 46355, '0000-1200', '', '', 8]); // a date as Excel stores one: 2026-11-29
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.coas.map((c) => [c.name, c.before ? 'changed' : 'new', c.after.symbols.length]), [['COA 1 Envelopment', 'changed', 2], ['COA 2', 'new', 0], ['COA 3', 'new', 1]]);
    assert.equal(plan.coas[1].after.description, 'The other one');
    assert.deepEqual(plan.forecasts.map((f) => [f.name, Boolean(f.id), f.periods.map((p) => [p.date, p.windSpeedKt])]), [['Fcst 1', true, [['2026-11-29', 25], ['2026-11-29', 5]]], ['Fcst 2', false, [['2026-11-29', 8]]]]);
  });

  it('names every problem by tab, row and column, and refuses a damaged _data', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    const units = sheet(sheets, TABS.units).rows;
    units[1][col('mgrs', UNIT_COLUMNS)] = '18S ZZ 99';
    units[2][col('id', UNIT_COLUMNS)] = 'sym-nope';
    units.push(['', INF, 1, 2]);
    sheet(sheets, TABS.lines).rows[1][col('kind', LINE_COLUMNS)] = 'BLOB';
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual(plan.problems.map((p) => [p.tab, p.row, p.column]), [['Units', 2, 'mgrs'], ['Units', 3, 'id'], ['Units', 4, 'coa'], ['Lines', 2, 'kind']]);
    const damaged = sheets.map((s) => (s.name === '_data' ? { ...s, rows: [s.rows[0], s.rows[1], ['json', '{oops']] } : s));
    assert.match(planWorkbook(damaged, { newId }).problems[0].reason, /damaged/);
  });

  it('a workbook with no _data (made by hand) is all new: a shell to load everything at once', async () => {
    const sheets = [
      { name: 'Units', rows: [['coa', 'sidc', 'mgrs', 'label'], ['COA A', INF, '18S UJ 2348 0648', '1 MRC'], ['COA A', INF, '18S UJ 2410 0702', '2 MRC']] },
      { name: 'Lines', rows: [['coa', 'label', 'kind', 'side', 'points'], ['COA A', 'PL GOLD', 'PL', 'F', '18S UJ 2200 0600; 18S UJ 2600 0600']] },
      { name: 'Light', rows: [['forecast', 'date', 'sunrise', 'sunset'], ['Fcst', '2026-11-29', 0.2708333333, 1700]] },
    ];
    const plan = planWorkbook(sheets, { newId, fileName: 'Exercise IRON.xlsx' });
    assert.deepEqual(plan.problems, []);
    assert.equal(plan.project.name, 'Exercise IRON');
    assert.deepEqual(plan.coas.map((c) => [c.name, c.after.symbols.map((s) => s.label), c.after.graphics.map((g) => g.label)]), [['COA A', ['1 MRC', '2 MRC'], ['PL GOLD']]]);
    assert.deepEqual(plan.forecasts[0].light, [{ date: '2026-11-29', sunrise: '0630', sunset: '1700' }]);
    assert.ok(treeHashes(plan.coas[0].after).root);
  });
});

describe('the AO tab', () => {
  it('shows each corner; a changed grid moves that corner, a new row adds one, the rest keep every digit', async () => {
    const { doc } = await project();
    const sheets = await roundTrip(doc);
    const ao = sheet(sheets, TABS.ao).rows;
    assert.deepEqual(ao[0], ['name', 'point', 'mgrs', 'lat', 'lng']);
    assert.deepEqual(ao[1].slice(0, 2), ['AO IRON', 1]);
    ao[3][2] = '18S UJ 3000 1000';
    ao.push(['', 4, '', 38.95, -77.05]);
    const plan = planWorkbook(sheets, { newId });
    assert.deepEqual([plan.problems, plan.edited], [[], ['AO']]);
    const { name, points } = plan.ao.value;
    assert.equal(name, 'AO IRON');
    assert.deepEqual(points.length, 4);
    assert.deepEqual(points[0], { lat: 38.8812345678, lng: -77.05 }, 'untouched: exact');
    assert.equal(points[3].lat, 38.95);
  });

  it('no rows: no AO; fewer than 3 corners is a problem', async () => {
    const { doc } = await project();
    let sheets = await roundTrip(doc);
    sheet(sheets, TABS.ao).rows.splice(1);
    assert.deepEqual(planWorkbook(sheets, { newId }).ao, { value: null });
    sheets = await roundTrip(doc);
    sheet(sheets, TABS.ao).rows.splice(2);
    assert.match(planWorkbook(sheets, { newId }).problems[0].reason, /3 or more corners/);
  });
});

describe('the workbook, saved by other programs', () => {
  const fixture = async (name) => (await readXlsx(new Uint8Array((await import('node:fs')).readFileSync(new URL(`../../fixtures/xlsx/${name}`, import.meta.url))))).sheets;

  it('saved again by LibreOffice, untouched: no edits (numbers kept at 15 digits are the same numbers)', async () => {
    const plan = planWorkbook(await fixture('workbook-libreoffice.xlsx'), { newId });
    assert.deepEqual([plan.edited, plan.problems, plan.coas, plan.forecasts], [[], [], [], []]);
    assert.equal(plan.project.coas[0].symbols[0].position.lat, 38.88951722841328, 'the project, exactly');
  });

  it('then edited in another program (openpyxl): exactly those edits', async () => {
    const plan = planWorkbook(await fixture('workbook-edited.xlsx'), { newId });
    assert.deepEqual(plan.problems, []);
    assert.deepEqual(plan.edited, ['Units', 'Light']);
    const { before, after } = plan.coas[0];
    assert.deepEqual(changesSince(before, after).changes.map((c) => (c.theirs ? `add ${c.theirs.label}` : `change ${Object.keys(c.fields)}`)), ['change label', 'add Recon']);
    assert.equal(after.symbols[0].position.lat, 38.88951722841328);
    assert.deepEqual(plan.forecasts.map((f) => [f.name, f.light?.[0].sunrise]), [['F', '0650']]);
  });
});
