// Opening a workbook, applying its edited tabs through the app's messages, and saving it again (D51).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { InMemoryDocumentRepository } from '../../../src/adapters/persistence/in-memory-document-repository.js';
import { readXlsx, writeXlsx } from '../../../src/adapters/files/xlsx.js';
import { workbookSheets, TABS, UNIT_COLUMNS, ORBAT_COLUMNS, TYPE_COLUMNS } from '../../../src/adapters/files/workbook.js';
import { readWorkbookFile, previewPlan, applyPlan, workbookBytes } from '../../../src/adapters/files/workbook-apply.js';

const INF = '10031000001211000000';
const clientOf = (h) => ({ send: async (t, p) => (await h.dispatch(t, p)).payload, ask: async (t, p = {}) => (await h.query(t, p)).payload });
let n = 0;
const newId = (p) => `${p}-wb-${++n}`;

/** Open a workbook as the app does: a fresh store, the project from _data, then the edits. */
async function open(bytes, fileName = 'IRON.xlsx') {
  const read = await readWorkbookFile(bytes, { fileName, newId });
  if (read.problems) return { read };
  const repo = new InMemoryDocumentRepository();
  const project = okValue(await createHarness({ documentRepository: repo }).dispatch('project.import', { document: read.plan.project }));
  const h = createHarness({ documentRepository: repo, projectId: project.id });
  const preview = previewPlan(read.plan);
  const result = await applyPlan(clientOf(h), read.plan, { fileName });
  return { read, h, preview, result };
}

async function start() {
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: INF, position: { mgrs: '18S UJ 2348 0648' }, label: '1 MRC' }));
  const f = okValue(await h.dispatch('weather.create', { name: 'Fcst' }));
  okValue(await h.dispatch('weather.import', { forecastId: f.id, expectedRevision: f.revision, periods: [{ date: '2026-11-29', half: '0000-1200', windSpeedKt: 10 }], light: [{ date: '2026-11-29', sunrise: '0645' }] }));
  return { h, coaId: coa.id, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-11-30T10:00:00Z' }) };
}

describe('opening and saving a workbook', () => {
  it('save, open, save again: the same project, nothing to apply', async () => {
    const s = await start();
    const o = await open(s.bytes);
    assert.deepEqual([o.result.applied, o.preview.coas, o.preview.forecasts], [[], [], []]);
    const again = await workbookBytes(clientOf(o.h), { savedAt: '2026-11-30T10:00:00Z' });
    // The same COAs (revision numbers are the open session's own counters, from 1 at each opening).
    const coas = async (bytes) => JSON.parse((await readXlsx(bytes)).sheets.find((x) => x.name === '_data').rows.slice(2).map((r) => r[1]).join('')).coas.map(({ revision, ...c }) => c);
    assert.deepEqual(await coas(again), await coas(s.bytes));
  });

  it('edits in the tabs: previewed by name, applied as one revision per COA with a record, weather replaced', async () => {
    const s = await start();
    const { sheets } = await readXlsx(s.bytes);
    const units = sheets.find((x) => x.name === 'COA_1_units').rows;
    units[1][UNIT_COLUMNS.indexOf('mgrs')] = '18S UJ 2420 0710';
    units.push(['Recon', INF, '', '', '', '', '', '', '', '18S UJ 2500 0700']);
    sheets.push({ name: 'COA_2_units', rows: [UNIT_COLUMNS, ['Scout', INF, '', '', '', '', '', '', '', '18S UJ 2500 0800']] }); // a new sheet: a new COA
    sheets.find((x) => x.name === TABS.light).rows[1][3] = '0650';
    const o = await open(await writeXlsx(sheets.map((x) => ({ ...x }))));
    assert.deepEqual(o.preview.coas.map((c) => [c.name, c.isNew, c.changes.map((x) => `${x.action} ${x.name}: ${x.detail}`)]), [
      ['COA 1', false, ['change 1 MRC: grid 18S UJ 2348 0648 → 18S UJ 2420 0710', 'add Recon: at 18S UJ 2500 0700']],
      ['COA 2', true, ['add Scout: at 18S UJ 2500 0800']]]);
    assert.deepEqual(o.preview.forecasts, [{ name: 'Fcst', isNew: false, periods: null, light: 1 }]);
    assert.deepEqual(o.result, { ok: true, applied: ['COA 1', 'COA 2', 'Fcst'], problems: [] });
    const coa = okValue(await o.h.query('coa.get', { coaId: s.coaId }));
    assert.deepEqual(coa.transfers.map((t) => [t.kind, t.file, t.added, t.changed, t.removed]), [['edit', 'IRON.xlsx', 1, 1, 0]]);
    const f = okValue(await o.h.query('weather.list'))[0];
    const full = okValue(await o.h.query('weather.get', { forecastId: f.id }));
    assert.deepEqual([full.periods.length, full.light[0].sunrise], [1, '0650'], 'the periods kept, the light replaced');
  });

  it('an AO typed into a hand-made AO tab is set (corners pasted as N/W)', async () => {
    const s = await start();
    const { sheets } = await readXlsx(s.bytes);
    sheets.find((x) => x.name === TABS.ao).rows.push(['AO IRON', 1, '38.88N 77.05W'], ['', 2, '18S UJ 3000 1000'], ['', 3, '', 38.95, -76.95]);
    const o = await open(await writeXlsx(sheets));
    assert.deepEqual(o.preview.ao, { action: 'set', name: 'AO IRON', corners: 3, first: '18S UJ 22179 05457' });
    assert.ok(o.result.ok, JSON.stringify(o.result.problems));
    const ao = okValue(await o.h.query('settings.get')).ao;
    assert.deepEqual([ao.name, ao.points.length, ao.points[0]], ['AO IRON', 3, { lat: 38.88, lng: -77.05 }]);
  });

  it('a workbook that is not one, or whose tabs have problems, opens nothing', async () => {
    const bad = await readWorkbookFile(new TextEncoder().encode('hello'), { fileName: 'x.xlsx', newId });
    assert.match(bad.problems[0].reason, /^x\.xlsx is not a workbook/);
    const s = await start();
    const { sheets } = await readXlsx(s.bytes);
    sheets.find((x) => x.name === 'COA_1_units').rows[1][UNIT_COLUMNS.indexOf('sidc')] = 'nope';
    const o = await open(await writeXlsx(sheets));
    assert.deepEqual(o.read.problems.map((p) => [p.tab, p.row, p.column]), [['COA_1_units', 2, 'sidc']]);
  });
});

describe('unit types in the workbook (D66)', () => {
  const APC = '10061000151211005851';
  async function typed() {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    const type = okValue(await h.dispatch('unit-template.create', { name: 'Mech company', sidc: APC, details: { equipment: [{ name: 'IFV, ZBL-08', count: 14 }] } }));
    okValue(await h.dispatch('orbat.create', { name: '21', units: [{ id: 'u-a', sidc: APC, label: '1/2-21', template: 'Mech company' }, { id: 'u-b', sidc: APC, label: '2/2-21', template: 'Mech company', details: { equipment: [{ name: 'IFV, ZBL-08', count: 9 }] } }] }));
    return { h, type, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-01T10:00:00Z' }) };
  }
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;

  it('writes a Types sheet, and each unit’s type with only its own equipment', async () => {
    const { bytes, type } = await typed();
    const { sheets } = await readXlsx(bytes);
    assert.deepEqual(rowsOf(sheets, TABS.types), [TYPE_COLUMNS, ['Mech company', APC, 'IFV, ZBL-08 x14', '', type.id]]);
    const units = rowsOf(sheets, 'ORBAT_21').slice(1).map((r) => [r[0], r[ORBAT_COLUMNS.indexOf('type')], r[ORBAT_COLUMNS.indexOf('equipment')] ?? '']);
    assert.deepEqual(units, [['1/2-21', 'Mech company', ''], ['2/2-21', 'Mech company', 'IFV, ZBL-08 x9']]);
  });

  it('an edit to a type changes every unit of it; a new type and a unit of it are added together', async () => {
    const s = await typed();
    const o = await open(await edit(s.bytes, (sheets) => {
      rowsOf(sheets, TABS.types)[1][2] = 'IFV, ZBL-08 x10; MANPAD, QW-18 x6';
      rowsOf(sheets, TABS.types).push(['Tank company', '10061000151205000000', 'MBT, ZTZ-99 x10']);
      rowsOf(sheets, 'ORBAT_21').push(['3/2-21', '', '', '', '', '', '', 'tank company']);
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.types.map((t) => [t.action, t.name, t.detail]), [['add', 'Tank company', 'new type'], ['change', 'Mech company', 'equipment']]);
    assert.deepEqual(o.result.problems, []);
    const [orbat] = okValue(await o.h.query('orbat.list', { resolved: true }));
    assert.deepEqual(orbat.units.map((u) => [u.label, u.sidc, u.details.equipment.map((e) => `${e.name} x${e.count}`).join('; ')]), [
      ['1/2-21', APC, 'IFV, ZBL-08 x10; MANPAD, QW-18 x6'], ['2/2-21', APC, 'IFV, ZBL-08 x9'], ['3/2-21', '10061000151205000000', 'MBT, ZTZ-99 x10']]);
    const [stored] = okValue(await o.h.query('orbat.list'));
    assert.deepEqual(stored.units.map((u) => [u.template, u.details?.equipment?.length ?? 0]), [['Mech company', 0], ['Mech company', 1], ['Tank company', 0]], 'stored by reference: nothing copied');
  });

  it('names a type that is not there, and removes a type whose row is deleted', async () => {
    const s = await typed();
    const bad = await open(await edit(s.bytes, (sheets) => { rowsOf(sheets, 'ORBAT_21')[1][ORBAT_COLUMNS.indexOf('type')] = 'Mech coy'; }));
    assert.deepEqual(bad.read.problems.map((p) => [p.tab, p.row, p.column]), [['ORBAT_21', 2, 'type']]);
    const o = await open(await edit(s.bytes, (sheets) => { rowsOf(sheets, TABS.types).splice(1, 1); rowsOf(sheets, 'ORBAT_21')[1][ORBAT_COLUMNS.indexOf('type')] = ''; }));
    assert.deepEqual(o.result.problems, []);
    assert.deepEqual(okValue(await o.h.query('unit-template.list')), []);
    assert.equal(okValue(await o.h.query('orbat.list'))[0].units[0].template, undefined);
  });
});
