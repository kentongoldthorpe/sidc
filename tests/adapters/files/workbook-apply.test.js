// Opening a workbook, applying its edited tabs through the app's messages, and saving it again (D51).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { InMemoryDocumentRepository } from '../../../src/adapters/persistence/in-memory-document-repository.js';
import { readXlsx, writeXlsx } from '../../../src/adapters/files/xlsx.js';
import { workbookSheets, TABS, UNIT_COLUMNS, ORBAT_COLUMNS, TYPE_COLUMNS, SYSTEM_COLUMNS, CRITERIA_COLUMNS, TM_UNIT_COLUMNS, ZONE_COLUMNS, EVENT_COLUMNS, GAP_COLUMNS, PHASE_COLUMNS, THREAT_COA_COLUMNS } from '../../../src/adapters/files/workbook.js';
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
    units.push(['Recon', INF, '', '', '', '', '', '', '', '', '', '18S UJ 2500 0700']);
    sheets.push({ name: 'COA_2_units', rows: [UNIT_COLUMNS, ['Scout', INF, '', '', '', '', '', '', '', '', '', '18S UJ 2500 0800']] }); // a new sheet: a new COA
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

describe('systems in the workbook (D120)', () => {
  async function withSystems() {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    const ifv = okValue(await h.dispatch('system.create', { name: 'IFV, ZBL-08', role: 'direct', maxRange: 4000 }));
    const mortar = okValue(await h.dispatch('system.create', { name: 'Mortar, PP-87', role: 'indirect', maxRange: 5600, minRange: 120 }));
    return { h, ifv, mortar, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-07T10:00:00Z' }) };
  }
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  const listed = async (h) => okValue(await h.query('system.list')).map((s) => [s.name, s.role, s.maxRange, s.minRange ?? null, s.arc ?? 360]).sort();

  it('writes a Systems sheet; opened unchanged it changes nothing', async () => {
    const s = await withSystems();
    const { sheets } = await readXlsx(s.bytes);
    assert.deepEqual(rowsOf(sheets, TABS.systems), [SYSTEM_COLUMNS, ['IFV, ZBL-08', 'direct', 4000, '', 360, s.ifv.id], ['Mortar, PP-87', 'indirect', 5600, 120, 360, s.mortar.id]]);
    const o = await open(s.bytes);
    assert.equal(o.read.plan.systems, undefined);
    assert.deepEqual(o.preview.systems, []);
  });

  it('a new row adds a system, an edited row changes it, a deleted row removes it; ranges can be typed in km', async () => {
    const s = await withSystems();
    const o = await open(await edit(s.bytes, (sheets) => {
      const rows = rowsOf(sheets, TABS.systems);
      rows[1][2] = '4.5 km';
      rows.splice(2, 1);
      rows.push(['SHORAD, HQ-17A', 'airDefence', '15 km', '1500', 360]);
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.systems.map((x) => [x.action, x.name]), [['add', 'SHORAD, HQ-17A'], ['change', 'IFV, ZBL-08'], ['remove', 'Mortar, PP-87']]);
    assert.deepEqual(o.result.problems, []);
    assert.deepEqual(await listed(o.h), [['IFV, ZBL-08', 'direct', 4500, null, 360], ['SHORAD, HQ-17A', 'airDefence', 15000, 1500, 360]]);
  });

  it('clears a minimum range that is emptied, and names what is wrong by row and column', async () => {
    const s = await withSystems();
    const cleared = await open(await edit(s.bytes, (sheets) => { rowsOf(sheets, TABS.systems)[2][3] = ''; }));
    assert.deepEqual(cleared.result.problems, []);
    assert.deepEqual((await listed(cleared.h))[1], ['Mortar, PP-87', 'indirect', 5600, null, 360]);
    const bad = await open(await edit(s.bytes, (sheets) => {
      const rows = rowsOf(sheets, TABS.systems);
      rows[1][1] = 'cannon';
      rows[2][2] = 'far';
      rows.push(['IFV, ZBL-08', 'direct', 100], ['', 'direct', 100], ['Gun', 'direct', 500, 900], ['Radar', 'sensor', 9000, '', 400]);
    }));
    assert.deepEqual(bad.read.problems.map((p) => [p.tab, p.row, p.column]), [['Systems', 2, 'role'], ['Systems', 3, 'maxRange'], ['Systems', 4, 'name'], ['Systems', 5, 'name'], ['Systems', 6, 'minRange'], ['Systems', 7, 'arc']]);
  });
});

describe('settings in the workbook (D121)', () => {
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const config = (sheets) => sheets.find((x) => x.name === TABS.config).rows;
  const set = (sheets, name, value) => { config(sheets).find((r) => r[0] === name)[1] = value; };
  async function saved(look) {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    return workbookBytes(clientOf(h), { savedAt: '2026-12-07T10:00:00Z', look });
  }

  it('saves the look, and gives it back on open without calling the workbook edited', async () => {
    const o = await open(await saved({ symbolScale: 150, slidesGrid: 'mgrs' }));
    assert.equal(o.read.plan.look.symbolScale, 150);
    assert.equal(o.read.plan.look.slidesGrid, 'mgrs');
    assert.equal(o.read.plan.look.taskLetters, true);
    assert.deepEqual(o.read.plan.edited, []);
    assert.equal(o.read.plan.config, undefined);
  });

  it('changes the classification marking from its rows, shown first; a bad colour is named', async () => {
    const bytes = await saved({});
    const o = await open(await edit(bytes, (sheets) => { set(sheets, 'classification', 'SECRET'); set(sheets, 'classification colour', '#C8102E'); set(sheets, 'slide grid', 'none'); }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.config.map((c) => c.detail), ['UNCLASSIFIED → SECRET, colour #c8102e']);
    assert.deepEqual(o.result.problems, []);
    assert.deepEqual(okValue(await o.h.query('settings.get')).marking, { text: 'SECRET', color: '#c8102e' });
    assert.equal(o.read.plan.look.slidesGrid, 'none');
    const bad = await open(await edit(bytes, (sheets) => { set(sheets, 'classification colour', 'red'); set(sheets, 'symbol size', 'huge'); }));
    assert.deepEqual(bad.read.problems.map((p) => [p.tab, p.column]).sort(), [['Config', 'value'], ['Config', 'value']]);
    assert.ok(bad.read.problems.every((p) => p.row > 1));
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

describe('threat models in the workbook (D67)', () => {
  const APC = '10061000151211005851';
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  const col = (c) => TM_UNIT_COLUMNS.indexOf(c);
  async function model() {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    okValue(await h.dispatch('orbat.create', { name: '21', units: [{ id: 'o1', sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' } }, { id: 'o2', sidc: APC, label: '2/2-21' }, { id: 'o3', sidc: APC, label: '3/2-21' }] }));
    const m = okValue(await h.dispatch('threat-model.create', { name: 'Area defense' }));
    const grid = { facing: 0, zones: [{ id: 'z1', name: 'Disruption zone', size: 4000 }, { id: 'z2', name: 'Battle zone', size: 6000 }], lanes: [{ id: 'l1', name: 'North', size: 3000 }, { id: 'l2', name: 'South', size: 3000 }] };
    const set = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: { grid, graphics: [],
      units: [{ id: 'u1', sidc: APC, label: '1/2-21', x: 0, y: 0, cell: { zone: 'z2', lane: 'l1', slot: 0 }, task: 'Block', purpose: 'Deny the northern approach' }, { id: 'u2', sidc: APC, label: '2/2-21', x: 0, y: 0, cell: { zone: 'z2', lane: 'l1', slot: 1 } }] } }));
    return { h, m: set, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-01T10:00:00Z' }) };
  }

  it('writes the index, the zones and lanes, and each unit by its zone and lane, with task and purpose', async () => {
    const { bytes, m } = await model();
    const { sheets } = await readXlsx(bytes);
    assert.deepEqual(rowsOf(sheets, TABS.threats)[1], ['Area defense', 'TM_AREA_DEFENSE', '', 0, 2, m.id]);
    assert.deepEqual(rowsOf(sheets, 'TM_AREA_DEFENSE_zones').slice(1).map((r) => r.slice(0, 3)), [['zone', 'Disruption zone', 4000], ['zone', 'Battle zone', 6000], ['lane', 'North', 3000], ['lane', 'South', 3000]]);
    assert.deepEqual(rowsOf(sheets, 'TM_AREA_DEFENSE_units').slice(1).map((r) => r.slice(0, 6)), [['1/2-21', APC, 'Battle zone', 'North', 'Block', 'Deny the northern approach'], ['2/2-21', APC, 'Battle zone', 'North', '', '']]);
    const o = await open(bytes);
    assert.deepEqual([o.result.applied, o.preview.threatModels], [[], []], 'untouched: nothing to apply');
  });

  it('typing a zone moves a unit, a name of an order-of-battle unit adds it, a task is set; the app lays them out', async () => {
    const s = await model();
    const o = await open(await edit(s.bytes, (sheets) => {
      const units = rowsOf(sheets, 'TM_AREA_DEFENSE_units');
      units[2][col('zone')] = 'disruption zone'; units[2][col('lane')] = 'South'; units[2][col('task')] = 'Screen';
      units.push(['3/2-21', '', 'Battle zone', 'South', 'Defend']);
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.threatModels.map((m) => [m.name, m.added, m.moved, m.removed]), [['Area defense', ['3/2-21'], ['2/2-21'], []]]);
    assert.deepEqual(o.result.problems, []);
    const [m] = okValue(await o.h.query('threat-model.list'));
    const f = okValue(await o.h.query('threat-model.get', { modelId: m.id })).formation;
    const by = Object.fromEntries(f.units.map((u) => [u.label, u]));
    assert.deepEqual([by['2/2-21'].cell.zone, by['2/2-21'].cell.lane, by['2/2-21'].task], ['z1', 'l2', 'Screen']);
    assert.deepEqual([by['3/2-21'].sidc, by['3/2-21'].cell.zone, by['3/2-21'].task], [APC, 'z2', 'Defend']);
    assert.ok(by['2/2-21'].y > by['1/2-21'].y, 'the disruption zone is in front of the battle zone');
    assert.equal(by['1/2-21'].purpose, 'Deny the northern approach');
  });

  it('higherFormation: naming another unit attaches a unit there; emptied, it is its order of battle\'s again (D85)', async () => {
    const s = await model();
    const formation = async (o) => okValue(await o.h.query('threat-model.get', { modelId: okValue(await o.h.query('threat-model.list'))[0].id })).formation;
    const o = await open(await edit(s.bytes, (sheets) => {
      const units = rowsOf(sheets, 'TM_AREA_DEFENSE_units');
      units[2][col('higherFormation')] = '1/2-21';
      units.push(['3/2-21', '', 'Battle zone', 'South', 'Defend']);
    }));
    assert.deepEqual([o.read.problems ?? [], o.result.problems], [[], []]);
    const by = Object.fromEntries((await formation(o)).units.map((u) => [u.label, u.modifiers?.higherFormation ?? null]));
    assert.deepEqual(by, { '1/2-21': null, '2/2-21': '1/2-21', '3/2-21': null });
    const { sheets } = await readXlsx(await workbookBytes(clientOf(o.h), { savedAt: '2026-12-01T11:00:00Z' }));
    assert.deepEqual(rowsOf(sheets, 'TM_AREA_DEFENSE_units').slice(1).map((r) => [r[0], r[col('higherFormation')]]), [['1/2-21', ''], ['2/2-21', '1/2-21'], ['3/2-21', '']]);
  });

  it('zones resized, split and added in the sheet; a new model from sheets alone; problems name the row', async () => {
    const s = await model();
    const o = await open(await edit(s.bytes, (sheets) => {
      const zones = rowsOf(sheets, 'TM_AREA_DEFENSE_zones');
      zones[2][2] = 8000;
      zones.splice(3, 0, ['zone', 'Forward', 2000, 'Support zone'], ['zone', 'Rear', 3000, 'Support zone']);
      rowsOf(sheets, TABS.threats)[1][3] = 90;
      sheets.splice(4, 0, { name: 'TM_ATTACK_zones', rows: [ZONE_COLUMNS, ['zone', 'Assault', 2000], ['lane', 'Axis 1', 2000]] },
        { name: 'TM_ATTACK_units', rows: [TM_UNIT_COLUMNS, ['1/2-21', '', 'Assault', 'Axis 1', 'Seize', 'OBJ CAT']] });
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.result.problems, []);
    const models = okValue(await o.h.query('threat-model.list'));
    const get = async (name) => okValue(await o.h.query('threat-model.get', { modelId: models.find((m) => m.name === name).id })).formation;
    const a = await get('Area defense');
    assert.deepEqual([a.grid.facing, a.grid.zones.map((z) => [z.name, z.size, z.parts?.length ?? 0])], [90, [['Disruption zone', 4000, 0], ['Battle zone', 8000, 0], ['Support zone', 5000, 2]]]);
    assert.equal(a.units.length, 2, 'its units stay in their cells');
    const b = await get('ATTACK');
    assert.deepEqual(b.units.map((u) => [u.label, u.task, u.modifiers?.higherFormation]), [['1/2-21', 'Seize', '2-21']]);

    const bad = await open(await edit(s.bytes, (sheets) => { const u = rowsOf(sheets, 'TM_AREA_DEFENSE_units'); u[1][col('zone')] = 'Rear area'; u.push(['Nobody', '', 'Battle zone', 'North']); }));
    assert.deepEqual(bad.read.problems.map((p) => [p.tab, p.row, p.column]), [['TM_AREA_DEFENSE_units', 2, 'zone'], ['TM_AREA_DEFENSE_units', 4, 'sidc']]);
  });
});

describe('situation templates in the workbook (D68)', () => {
  const APC = '10061000151211005851';
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  const ANCHOR = { lat: 38.9, lng: -77.0 };
  async function placed() {
    const h = createHarness();
    const m = okValue(await h.dispatch('threat-model.create', { name: 'Area defense' }));
    const grid = { facing: 0, zones: [{ id: 'z1', name: 'Disruption zone', size: 4000 }, { id: 'z2', name: 'Battle zone', size: 6000 }], lanes: [{ id: 'l1', name: 'North', size: 3000 }, { id: 'l2', name: 'South', size: 3000 }] };
    okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: { grid, graphics: [],
      units: [{ id: 'u1', sidc: APC, label: '1/2-21', x: 0, y: 0, cell: { zone: 'z2', lane: 'l1', slot: 0 }, task: 'Block', purpose: 'Deny the northern approach' }, { id: 'u2', sidc: APC, label: '2/2-21', x: 0, y: 0, cell: { zone: 'z2', lane: 'l2', slot: 0 } }] } }));
    const coa = okValue(await h.dispatch('threat-coa.place', { modelId: m.id, play: 'formation', anchor: ANCHOR, bearing: 90, positions: 'start', name: 'SITTEMP 1' }));
    return { h, m, coa, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-01T10:00:00Z' }) };
  }
  const index = (sheets) => { const [head, ...rows] = rowsOf(sheets, TABS.coas); return { col: (c) => head.indexOf(c), rows }; };

  it('a placed unit carries its task beside it and its task and purpose in its notes', async () => {
    const { coa } = await placed();
    const u = coa.symbols.find((s) => s.label === '1/2-21');
    assert.equal(u.modifiers.staffComments, 'Block');
    assert.equal(u.details.notes, 'Task: Block. Purpose: Deny the northern approach.');
    assert.equal(coa.symbols.find((s) => s.label === '2/2-21').details, undefined);
  });

  it('the COAs sheet says what it is laid from, where and which way; untouched, nothing changes', async () => {
    const { bytes } = await placed();
    const { sheets } = await readXlsx(bytes);
    const i = index(sheets);
    assert.deepEqual(['threat model', 'play', 'bearing', 'positions'].map((c) => i.rows[0][i.col(c)]), ['Area defense', 'formation', 90, 'start']);
    assert.match(String(i.rows[0][i.col('anchor')]), /^18S /);
    const o = await open(bytes);
    assert.deepEqual([o.result.applied, o.preview.sittemps], [[], []]);
  });

  it('a new anchor and bearing move it whole; a grid typed for a unit stays through that and through a change to the threat model', async () => {
    const s = await placed();
    const own = '18S UJ 3000 0800';
    const o = await open(await edit(s.bytes, (sheets) => {
      const i = index(sheets);
      i.rows[0][i.col('bearing')] = 180;
      const units = rowsOf(sheets, 'COA_SITTEMP_1_units');
      units.find((r) => r[0] === '2/2-21')[UNIT_COLUMNS.indexOf('mgrs')] = own;
      // The threat model: the first company goes forward, and gets a new task.
      const tm = rowsOf(sheets, 'TM_AREA_DEFENSE_units');
      tm[1][2] = 'Disruption zone'; tm[1][4] = 'Screen';
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.sittemps.map((x) => [x.action, x.name, x.detail]), [['change', 'SITTEMP 1', 'turned to 180°']]);
    assert.deepEqual(o.result.problems, []);
    const coa = okValue(await o.h.query('coa.get', { coaId: s.coa.id }));
    const by = Object.fromEntries(coa.symbols.map((u) => [u.label, u]));
    assert.equal(coa.source.bearing, 180);
    assert.equal(by['2/2-21'].link.moved, true);
    const mine = okValue(await o.h.query('coa.get', { coaId: s.coa.id })).symbols.find((u) => u.label === '2/2-21').position;
    assert.ok(Math.abs(mine.lat - 38.88) < 0.2 && by['2/2-21'].position.lat === mine.lat, 'where it was typed');
    assert.equal(by['1/2-21'].modifiers.staffComments, 'Screen', 'the task follows the threat model');
    assert.ok(by['1/2-21'].position.lat < ANCHOR.lat, 'facing south (180°), the forward zone is south of the anchor');
  });

  it('a new row with a threat model and an anchor places a situation template; a model that is not there is named', async () => {
    const s = await placed();
    const o = await open(await edit(s.bytes, (sheets) => {
      const i = index(sheets); const row = []; row[i.col('name')] = 'SITTEMP 2'; row[i.col('threat model')] = 'area defense'; row[i.col('anchor')] = '18S UJ 2500 0900'; row[i.col('bearing')] = 45;
      rowsOf(sheets, TABS.coas).push(Array.from(row, (v) => v ?? ''));
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.sittemps.map((x) => [x.action, x.name]), [['add', 'SITTEMP 2']]);
    assert.deepEqual(o.result.problems, []);
    const coas = okValue(await o.h.query('coa.list'));
    const made = okValue(await o.h.query('coa.get', { coaId: coas.find((c) => c.name === 'SITTEMP 2').id }));
    assert.deepEqual([made.source.bearing, made.symbols.length, made.symbols.every((u) => u.link)], [45, 2, true]);

    const bad = await open(await edit(s.bytes, (sheets) => {
      const i = index(sheets); const row = []; row[i.col('name')] = 'X'; row[i.col('threat model')] = 'Nope'; row[i.col('anchor')] = '18S UJ 2500 0900';
      rowsOf(sheets, TABS.coas).push(Array.from(row, (v) => v ?? ''));
    }));
    assert.deepEqual(bad.result.problems.map((p) => [p.tab, p.column]), [['COAs', 'threat model']]);
  });
});

describe('the gaps in the workbook (D75)', () => {
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  it('are the Gaps sheet, row for row; rows typed there are added and changed', async () => {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    okValue(await h.dispatch('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', why: 'Event matrix', status: 'RFI' }] }));
    const bytes = await workbookBytes(clientOf(h), { savedAt: '2026-12-02T10:00:00Z' });
    const { sheets } = await readXlsx(bytes);
    assert.deepEqual(rowsOf(sheets, TABS.gaps).map((r) => r.slice(0, 4)), [GAP_COLUMNS.slice(0, 4), ['No times', 'Event matrix', '', 'RFI']]);
    assert.deepEqual((await open(bytes)).result.applied, []);
    const o = await open(await edit(bytes, (x) => { const rows = rowsOf(x, TABS.gaps); rows[1][3] = 'answered: H-hour is 0600'; rows.push(['No grids for EA 1', '', 'Placed by eye']); }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual([o.preview.gaps.added, o.preview.gaps.changed, o.preview.gaps.removed], [1, 1, 0]);
    assert.deepEqual(okValue(await o.h.query('gaps.get')).counts, { total: 2, open: 1 });
    const bad = await open(await edit(bytes, (x) => { rowsOf(x, TABS.gaps).push(['', 'no gap named', 'x']); }));
    assert.deepEqual(bad.read.problems.map((q) => [q.tab, q.row, q.column]), [['Gaps', 3, 'gap']]);
  });
});

describe('the event matrix in the workbook (D69)', () => {
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  async function matrix() {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    okValue(await h.dispatch('event-matrix.set', { expectedRevision: 0, rows: [{ nai: 'NAI 1', indicator: 'Obstacle belts', earliest: 'H-48', latest: 'H+2', coa: 'Area defense', dp: 'DP 1' }] }));
    return { h, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-01T10:00:00Z' }) };
  }
  it('is the Events sheet, row for row; rows typed there are added, changed and removed', async () => {
    const s = await matrix();
    const { sheets } = await readXlsx(s.bytes);
    assert.deepEqual(rowsOf(sheets, TABS.events).map((r) => r.slice(0, 6)), [EVENT_COLUMNS.slice(0, 6), ['NAI 1', 'Obstacle belts', 'H-48', 'H+2', 'Area defense', 'DP 1']]);
    assert.deepEqual((await open(s.bytes)).result.applied, []);
    const o = await open(await edit(s.bytes, (x) => { const rows = rowsOf(x, TABS.events); rows[1][3] = 'h + 4'; rows.push(['NAI 2', 'Reserve moves forward', 'H+6', '', 'Mobile defense']); }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual([o.preview.events.added, o.preview.events.changed, o.preview.events.removed], [1, 1, 0]);
    assert.deepEqual(okValue(await o.h.query('event-matrix.get')).rows.map((r) => [r.nai, r.latest ?? '', r.coa]), [['NAI 1', 'H+4', 'Area defense'], ['NAI 2', '', 'Mobile defense']]);
  });
  it('names the row and column of a time that is not from H-hour', async () => {
    const s = await matrix();
    const bad = await open(await edit(s.bytes, (x) => { rowsOf(x, TABS.events).push(['NAI 3', 'Bridging', '0500']); }));
    assert.deepEqual(bad.read.problems.map((p) => [p.tab, p.row, p.column]), [['Events', 3, 'earliest']]);
  });
});

describe('threat COAs by phase in the workbook (D70)', () => {
  const APC = '10061000151211005851';
  const ANCHOR = { lat: 38.9, lng: -77.0 };
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  async function phased() {
    const h = createHarness();
    // The harness numbers ids from 1 in every app, and opening a workbook starts a new one: use up some
    // numbers here so a COA added on opening does not get this COA's id (the app's own ids are random).
    for (let i = 0; i < 40; i += 1) await h.dispatch('coa.create', { name: '' });
    const m = okValue(await h.dispatch('threat-model.create', { name: 'Olvana' }));
    const grid = { facing: 0, zones: [{ id: 'z1', name: 'Disruption zone', size: 4000 }, { id: 'z2', name: 'Battle zone', size: 6000 }, { id: 'z3', name: 'Support zone', size: 4000 }], lanes: [{ id: 'l1', name: 'North', size: 3000 }, { id: 'l2', name: 'South', size: 3000 }] };
    const unit = (id, label, zone, lane) => ({ id, sidc: APC, label, x: 0, y: 0, cell: { zone, lane, slot: 0 } });
    let r = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: { grid, graphics: [], units: [unit('u1', '1/2-21', 'z2', 'l1'), unit('u2', '2/2-21', 'z2', 'l2'), unit('u3', 'RES', 'z3', 'l1')] } }));
    r = okValue(await h.dispatch('threat-coa.add', { modelId: m.id, expectedRevision: r.revision, name: 'Mobile defense', rank: 'mostLikely' }));
    const coaId = r.coas[0].id;
    r = okValue(await h.dispatch('threat-coa.set-phases', { modelId: m.id, expectedRevision: r.revision, coaId, phases: [{ name: 'Disrupt', time: 'H-6', units: [{ unit: 'u2', cell: { zone: 'z1', lane: 'l2' }, task: 'Screen' }] }] }));
    const coa = okValue(await h.dispatch('threat-coa.place', { modelId: m.id, play: coaId, anchor: ANCHOR, bearing: 0, positions: 'start', name: 'SITTEMP MD' }));
    return { h, m: r, coaId, coa, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-01T10:00:00Z' }) };
  }

  it('writes each COA’s statement and its phases as rows by name; untouched, nothing changes', async () => {
    const { bytes } = await phased();
    const { sheets } = await readXlsx(bytes);
    assert.deepEqual(rowsOf(sheets, TABS.threatCoas)[1].slice(0, 3), ['Olvana', 'Mobile defense', 'most likely']);
    assert.deepEqual(rowsOf(sheets, TABS.phases).slice(1).map((r) => r.slice(0, 10)), [['Olvana', 'Mobile defense', 'Disrupt', 'H-6', '2/2-21', 'Disruption zone', 'South', '', '', 'Screen']]);
    const [head, row] = rowsOf(sheets, TABS.coas);
    assert.equal(row[head.indexOf('phase')], 'Disrupt');
    const o = await open(bytes);
    assert.deepEqual([o.result.applied, o.preview.threatCoas, o.preview.sittemps], [[], [], []]);
  });

  it('a phase typed in the sheet, the statement, a new COA; the situation template is moved to the new phase', async () => {
    const s = await phased();
    const o = await open(await edit(s.bytes, (sheets) => {
      rowsOf(sheets, TABS.phases).push(
        ['Olvana', 'Mobile defense', 'Counterattack', 'H+4', 'RES', 'Battle zone', 'South', '', '', 'Counterattack', 'Destroy the penetration'],
        ['Olvana', 'Mobile defense', 'Counterattack', '', '2/2-21', '', '', '', '', '', '', 'X'],
        ['Olvana', 'Delay', 'Withdraw', 'H+8', '1/2-21', 'Support zone', 'North', '', '', 'Delay']);
      const tc = rowsOf(sheets, TABS.threatCoas);
      tc[1][THREAT_COA_COLUMNS.indexOf('what')] = 'Defends forward, counterattacks with its reserve';
      tc.push(['olvana', 'Delay', 'most dangerous', '', 'Trades space for time']);
      const [head, row] = rowsOf(sheets, TABS.coas);
      row[head.indexOf('phase')] = 'counterattack'; row[head.indexOf('positions')] = 'endWithMoves';
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.threatCoas.map((x) => [x.action, x.name]), [['add', 'olvana: Delay'], ['change', 'Mobile defense'], ['change', 'Olvana: Mobile defense'], ['change', 'Olvana: Delay']]);
    assert.deepEqual(o.result.problems, []);
    const model = okValue(await o.h.query('threat-model.get', { modelId: s.m.id }));
    const md = model.coas.find((c) => c.name === 'Mobile defense');
    assert.deepEqual(md.phases.map((p) => [p.name, p.time, p.units.map((e) => [e.unit, e.cell?.zone ?? '', e.out ?? false])]), [['Disrupt', 'H-6', [['u2', 'z1', false]]], ['Counterattack', 'H+4', [['u3', 'z2', false], ['u2', '', true]]]]);
    assert.equal(md.phases[0].id, s.m.coas[0].phases[0].id, 'a phase keeps its id by its name');
    assert.equal(md.statement.what, 'Defends forward, counterattacks with its reserve');
    const delay = model.coas.find((c) => c.name === 'Delay');
    assert.deepEqual([delay.rank, delay.statement.what, delay.phases[0].units[0].cell.zone], ['mostDangerous', 'Trades space for time', 'z3']);
    const sittemp = okValue(await o.h.query('coa.get', { coaId: s.coa.id }));
    assert.equal(sittemp.source.phase, md.phases[1].id);
    assert.deepEqual(sittemp.symbols.map((u) => u.label).sort(), ['1/2-21', 'RES']);
    assert.equal(sittemp.graphics.filter((g) => g.kind === 'axisOfAdvance').length, 1);
  });

  it('names the row of a unit or a zone that is not in the threat model', async () => {
    const s = await phased();
    const bad = await open(await edit(s.bytes, (sheets) => { rowsOf(sheets, TABS.phases).push(['Olvana', 'Mobile defense', 'Counterattack', 'H+4', 'Nobody', 'Battle zone', 'South'], ['Olvana', 'Mobile defense', 'Counterattack', '', 'RES', 'Rear', 'South']); }));
    assert.deepEqual(bad.result.problems.map((p) => [p.tab, p.row, p.column]), [['Phases', 3, 'unit'], ['Phases', 4, 'zone']]);
  });
});

describe('critical values in the workbook (D139)', () => {
  async function withCriteria() {
    const h = createHarness();
    okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
    okValue(await h.dispatch('weather-criterion.create', { name: 'Small UAS', group: 'ISR', rules: [{ factor: 'windSpeedKt', amber: 15, red: 25 }, { factor: 'precipitation', amber: ['rain', 'snow'], red: ['hail'] }] }));
    okValue(await h.dispatch('weather-criterion.create', { name: 'Night vision', group: 'Sensors', rules: [{ factor: 'illuminationPct', amber: 25, red: 10 }] }));
    return { h, bytes: await workbookBytes(clientOf(h), { savedAt: '2026-12-13T10:00:00Z' }) };
  }
  const edit = async (bytes, change) => { const { sheets } = await readXlsx(bytes); change(sheets); return writeXlsx(sheets); };
  const rowsOf = (sheets, name) => sheets.find((x) => x.name === name).rows;
  const listed = async (h) => okValue(await h.query('weather-criterion.list')).map((c) => [c.name, c.group, JSON.stringify(c.rules)]).sort();

  it('writes one row per rule; opened unchanged it changes nothing', async () => {
    const s = await withCriteria();
    const { sheets } = await readXlsx(s.bytes);
    assert.deepEqual(rowsOf(sheets, TABS.criteria).slice().sort(), [CRITERIA_COLUMNS,
      ['Small UAS', 'ISR', 'windSpeedKt', 15, 25], ['Small UAS', 'ISR', 'precipitation', 'rain, snow', 'hail'], ['Night vision', 'Sensors', 'illuminationPct', 25, 10]].sort());
    const o = await open(s.bytes);
    assert.equal(o.read.plan.criteria, undefined);
    assert.deepEqual(o.preview.criteria, []);
  });

  it('a new name adds a set, an edited row changes its set, a set with no rows left is removed', async () => {
    const s = await withCriteria();
    const o = await open(await edit(s.bytes, (sheets) => {
      const rows = rowsOf(sheets, TABS.criteria);
      rows.find((r) => r[2] === 'windSpeedKt')[3] = 12;
      rows.splice(rows.findIndex((r) => r[0] === 'Night vision'), 1);
      rows.push(['Air assault', 'Aviation', 'ceilingft', 1500, 1000], ['Air assault', '', 'precipitation', '', 'Hail; thunderstorm']);
    }));
    assert.deepEqual(o.read.problems ?? [], []);
    assert.deepEqual(o.preview.criteria.map((x) => [x.action, x.name]), [['add', 'Air assault'], ['change', 'Small UAS'], ['remove', 'Night vision']]);
    assert.deepEqual(o.result.problems, []);
    assert.deepEqual(await listed(o.h), [
      ['Air assault', 'Aviation', JSON.stringify([{ factor: 'ceilingFt', amber: 1500, red: 1000 }, { factor: 'precipitation', red: ['hail', 'thunderstorm'] }])],
      ['Small UAS', 'ISR', JSON.stringify([{ factor: 'windSpeedKt', amber: 12, red: 25 }, { factor: 'precipitation', amber: ['rain', 'snow'], red: ['hail'] }])]]);
  });

  it('names what is wrong by row and column', async () => {
    const s = await withCriteria();
    const o = await open(await edit(s.bytes, (sheets) => {
      const rows = rowsOf(sheets, TABS.criteria);
      rows.push(['Bad', '', 'windSpeedKt', 'fast', 30], ['Worse', '', 'tides', 1, 2], ['Order', '', 'ceilingFt', 500, 1000], ['', '', 'windGustKt', 1, 2]);
    }));
    const n = rowsOf((await readXlsx(s.bytes)).sheets, TABS.criteria).length;
    assert.deepEqual(o.read.problems.filter((q) => q.tab === TABS.criteria).map((q) => [q.row, q.column]).sort(), [[n + 1, 'amber'], [n + 2, 'factor'], [n + 3, 'red'], [n + 4, 'name']]);
  });
});
