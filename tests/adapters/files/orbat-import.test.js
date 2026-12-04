// Importing orders of battle into the open project (D56): from a workbook's ORBAT sheets (an app one
// brings each unit's details from _data) or from a CSV in the ORBAT sheet's columns.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { writeXlsx } from '../../../src/adapters/files/xlsx.js';
import { workbookSheets, ORBAT_COLUMNS } from '../../../src/adapters/files/workbook.js';
import { writeCsv } from '../../../src/adapters/files/csv.js';
import { readOrbatFile, importPlan, importOrbats, importTypes } from '../../../src/adapters/files/orbat-import.js';

const APC = '10061000001211020000';
let n = 0;
const newId = (p) => `${p}-imp-${++n}`;
const client = (h) => ({ send: async (t, p) => (await h.dispatch(t, p)).payload, ask: async (t, p = {}) => (await h.query(t, p)).payload });
const UNITS = [
  { sidc: APC, label: '2-21', details: { strength: 'HQ', reference: 'BB p.64', equipment: [{ name: 'ACV, ZBL-08C', count: 2 }] } },
  { sidc: APC, label: 'SSC/2-21', modifiers: { higherFormation: '2-21' } },
  { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' }, details: { equipment: [{ name: 'IFV, ZBL-08', count: 14 }] } },
];

async function appWorkbook() {
  const h = createHarness();
  okValue(await h.dispatch('orbat.create', { name: '21 BDE', units: UNITS }));
  okValue(await h.dispatch('coa.create', { name: 'COA 1' })); // not imported: only orders of battle are
  return writeXlsx(workbookSheets(okValue(await h.query('project.export')), { savedAt: '2026-12-01T00:00:00Z' }));
}

describe('reading orders of battle from a file', () => {
  it('an app workbook: every order of battle, with each unit’s details', async () => {
    const r = await readOrbatFile(await appWorkbook(), { fileName: 'master.xlsx', newId });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.orbats.map((o) => [o.name, o.units.length]), [['21 BDE', 3]]);
    assert.deepEqual(r.orbats[0].units[0].details, UNITS[0].details, 'strength and reference come from _data');
  });
  it('a workbook made by hand: its ORBAT_ sheets', async () => {
    const bytes = await writeXlsx([{ name: 'ORBAT_3_MRB', rows: [ORBAT_COLUMNS, ['1/3', APC, '3 MRB', '', '', '', '', '', 'BMP-2 x10', ''], ['3 MRB', APC]] }, { name: 'Notes', rows: [['anything']] }]);
    const r = await readOrbatFile(bytes, { fileName: 'enemy.xlsx', newId });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.orbats.map((o) => [o.name, o.units.map((u) => [u.label, u.details?.equipment?.[0]?.count ?? 0])]), [['3 MRB', [['1/3', 10], ['3 MRB', 0]]]]);
  });
  it('a CSV in the ORBAT columns: one order of battle, named after the file', async () => {
    const csv = writeCsv(['label', 'sidc', 'higherFormation', 'equipment'], [['1/9', APC, '9 BN', 'T-72 x10'], ['9 BN', APC, '', '']]);
    const r = await readOrbatFile(new TextEncoder().encode(csv), { fileName: 'ORBAT_9_TK_BN.csv', newId });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.orbats.map((o) => [o.name, o.units.length]), [['9 TK BN', 2]]);
  });
  it('names the row and column of a problem, and says when a file has no order of battle', async () => {
    const csv = writeCsv(['label', 'sidc'], [['1/9', 'nope']]);
    const bad = await readOrbatFile(new TextEncoder().encode(csv), { fileName: 'x.csv', newId });
    assert.equal(bad.problems.length, 1);
    assert.match(`${bad.problems[0].tab} ${bad.problems[0].row} ${bad.problems[0].column}`, /x\.csv 2 sidc/);
    const none = await readOrbatFile(await writeXlsx([{ name: 'Sheet1', rows: [['a']] }]), { fileName: 'empty.xlsx', newId });
    assert.deepEqual(none.orbats, []);
    assert.match(none.notes[0], /no order of battle/);
    assert.match((await readOrbatFile(new Uint8Array([1, 2, 3]), { fileName: 'junk.xlsx', newId })).problems[0].reason, /not a workbook/);
  });
});

describe('importing them into the open project', () => {
  it('adds a new one, and replaces one of the same name (its units, all of them)', async () => {
    const h = createHarness();
    okValue(await h.dispatch('orbat.create', { name: '21 bde', units: [{ sidc: APC, label: 'old' }] }));
    const read = await readOrbatFile(await appWorkbook(), { fileName: 'master.xlsx', newId });
    const plan = importPlan([...read.orbats, { name: 'NEW ONE', units: [{ sidc: APC, label: 'A' }] }], okValue(await h.query('orbat.list')));
    assert.deepEqual(plan.map((p) => [p.name, p.replaces?.units ?? null]), [['21 BDE', 1], ['NEW ONE', null]]);
    const r = await importOrbats(client(h), plan);
    assert.deepEqual(r, { ok: true, imported: ['21 BDE', 'NEW ONE'], problems: [] });
    const list = okValue(await h.query('orbat.list'));
    assert.deepEqual(list.map((o) => [o.name, o.units.map((u) => u.label)]), [['21 bde', ['2-21', 'SSC/2-21', '1/2-21']], ['NEW ONE', ['A']]]);
    assert.deepEqual(list[0].units[0].details, UNITS[0].details);
  });
});

describe('the orders of battle in docs/orbats (D56)', async () => {
  const { readFileSync } = await import('node:fs');
  const { createRequire } = await import('node:module');
  const { MilsymbolRenderer } = await import('../../../src/adapters/rendering/milsymbol-renderer.js');
  const ms = createRequire(import.meta.url)('../../../vendor/milsymbol/milsymbol.js');
  for (const file of ['21_MECH_APC_BDE_master.xlsx', 'ORBAT_21_MECH_APC_BDE.csv']) {
    it(`${file} imports as 21 MECH APC BDE, 185 units, every symbol one the app draws`, async () => {
      const bytes = readFileSync(new URL(`../../../docs/orbats/${file}`, import.meta.url));
      const read = await readOrbatFile(bytes, { fileName: file, newId });
      assert.deepEqual(read.problems, []);
      const h = createHarness({ symbolRenderer: new MilsymbolRenderer(ms) });
      const r = await importOrbats(client(h), importPlan(read.orbats, []));
      assert.deepEqual(r, { ok: true, imported: ['21 MECH APC BDE'], problems: [] });
      const [o] = okValue(await h.query('orbat.list'));
      assert.equal(o.units.length, 185);
      // The firepower company as the battle book charts it (p.64, p.86): two mortar platoons, weapons, MANPAD, fire support.
      assert.deepEqual(o.units.filter((u) => u.modifiers?.higherFormation === '5/2-21').map((u) => [u.label, u.modifiers.additionalInformation]), [['1/5/2-21', 'MORTAR PLT'], ['2/5/2-21', 'MORTAR PLT'], ['3/5/2-21', 'WEAPONS PLT'], ['4/5/2-21', 'MANPAD PLT'], ['FSP/5/2-21', 'FIRE SPT PLT']]);
      assert.equal(o.units.find((u) => u.label === '1/1/2-21').details.equipment[0].count, 3);
    });
  }
});

describe('a library workbook: orders of battle come with the unit types they name (D66)', () => {
  it('brings the types named, makes a type of the same name here the same, and leaves the others', async () => {
    const lib = createHarness();
    const eq = (count) => ({ equipment: [{ name: 'IFV, ZBL-08', count }] });
    okValue(await lib.dispatch('unit-template.create', { name: 'Mech company', sidc: APC, details: eq(14) }));
    okValue(await lib.dispatch('unit-template.create', { name: 'Not used', sidc: APC }));
    okValue(await lib.dispatch('orbat.create', { name: '21 BDE', units: [{ sidc: APC, label: '1/2-21', template: 'Mech company' }] }));
    const bytes = await writeXlsx(workbookSheets(okValue(await lib.query('project.export')), { savedAt: '2026-12-01T00:00:00Z' }));
    const read = await readOrbatFile(bytes, { fileName: 'library.xlsx', newId });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.types.map((t) => t.name), ['Mech company']);

    const here = createHarness();
    okValue(await here.dispatch('unit-template.create', { name: 'mech company', sidc: APC, details: eq(9) })); // an older copy
    const types = await importTypes(client(here), read.types);
    assert.deepEqual([types.added, types.updated, types.problems], [[], ['Mech company'], []]);
    assert.equal((await importOrbats(client(here), importPlan(read.orbats, []))).ok, true);
    const [o] = okValue(await here.query('orbat.list', { resolved: true }));
    assert.equal(o.units[0].details.equipment[0].count, 14);
    assert.deepEqual((await importTypes(client(here), read.types)).updated, [], 'again: nothing to do');
  });
});
