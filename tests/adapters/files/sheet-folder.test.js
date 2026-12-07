// A workbook as a folder of CSV and Excel files (D76): one file per sheet, read as the workbook's sheets are.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../../support/app-harness.js';
import { InMemoryDocumentRepository } from '../../../src/adapters/persistence/in-memory-document-repository.js';
import { workbookSheets } from '../../../src/adapters/files/workbook.js';
import { workbookBytes, applyPlan, previewPlan } from '../../../src/adapters/files/workbook-apply.js';
import { readSheetFiles, folderFiles, folderZip } from '../../../src/adapters/files/sheet-folder.js';
import { unzip } from '../../../src/adapters/files/shapefile.js';

const clientOf = (h) => ({ send: async (t, p) => (await h.dispatch(t, p)).payload, ask: async (t, p = {}) => (await h.query(t, p)).payload });
const enc = (text) => new TextEncoder().encode(text);
const asFiles = (list) => list.map((f) => ({ name: f.name, bytes: enc(f.text) }));
let n = 0;
const newId = (p) => `${p}-f-${++n}`;

async function project() {
  const h = createHarness();
  const coa = okValue(await h.dispatch('coa.create', { name: 'COA 1' }));
  okValue(await h.dispatch('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: '10061000161301020000', label: '1 BN', position: { lat: 35.300000000000004, lng: -116.4 } }));
  okValue(await h.dispatch('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', why: 'Event matrix', status: 'RFI' }] }));
  const client = clientOf(h);
  return { h, client, doc: okValue(await h.query('project.export')) };
}
async function reopen(doc, read) {
  const repo = new InMemoryDocumentRepository();
  const p = okValue(await createHarness({ documentRepository: repo }).dispatch('project.import', { document: doc }));
  const h2 = createHarness({ documentRepository: repo, projectId: p.id });
  const result = await applyPlan(clientOf(h2), read.plan, { fileName: 'folder' });
  return { h: h2, result };
}

describe('a workbook as a folder', () => {
  it('writes one CSV per sheet and reads them back with nothing changed', async () => {
    const { doc } = await project();
    const files = folderFiles(workbookSheets(doc, { savedAt: '2026-12-02T10:00:00Z' }));
    assert.ok(['README.csv', 'COAs.csv', 'COA_1_units.csv', 'Gaps.csv', '_do not edit (app data).csv'].every((f) => files.some((x) => x.name === f)), files.map((f) => f.name).join());
    assert.match(files.find((f) => f.name === 'COA_1_units.csv').text, /,-116\.4,/, 'a negative number is written plain');
    const read = await readSheetFiles(asFiles(files), { newId, fileName: 'DESERT' });
    assert.deepEqual(read.problems ?? [], []);
    assert.deepEqual(read.plan.edited, []);
    assert.match(files.find((f) => f.name === 'COA_1_units.csv').text, /10061000161301020000/, 'a symbol code is not turned into a number');
    assert.equal(read.plan.project.name, doc.name);
  });

  it('reads a desk saved before the data file was renamed, and the new file when both are there (D122)', async () => {
    const { doc } = await project();
    const files = folderFiles(workbookSheets(doc, { savedAt: '2026-12-02T10:00:00Z' }));
    const old = files.map((f) => (f.name === '_do not edit (app data).csv' ? { ...f, name: '_data.csv' } : f));
    const read = await readSheetFiles(asFiles(old), { newId, fileName: 'DESERT' });
    assert.deepEqual([read.problems ?? [], read.plan.edited, read.plan.project.name], [[], [], doc.name]);
    const both = await readSheetFiles(asFiles([...files, { name: '_data.csv', text: 'left,behind\n' }]), { newId, fileName: 'DESERT' });
    assert.deepEqual([both.problems ?? [], both.plan.project.name], [[], doc.name]);
  });

  it('a CSV edited in a text editor changes what it holds: a status, a new row with no id', async () => {
    const { doc } = await project();
    const files = folderFiles(workbookSheets(doc, { savedAt: '2026-12-02T10:00:00Z' }));
    const gaps = files.find((f) => f.name === 'Gaps.csv');
    gaps.text = `${gaps.text.replace(',RFI,', ',answered: H-hour 0600,').replace(/^﻿/, '')}No grids for EA 1,SITTEMP,Placed by eye,open,\n`; // saved without the BOM, LF
    const read = await readSheetFiles(asFiles(files), { newId });
    assert.deepEqual(read.problems ?? [], []);
    assert.deepEqual(read.plan.edited, ['Gaps']);
    assert.deepEqual([previewPlan(read.plan).gaps.added, previewPlan(read.plan).gaps.changed], [1, 1]);
    const o = await reopen(read.plan.project, read);
    assert.deepEqual(okValue(await o.h.query('gaps.get')).counts, { total: 2, open: 1 });
  });

  it('a CSV beside the workbook is read in place of its sheet; a new CSV adds what it names', async () => {
    const { client } = await project();
    const book = await workbookBytes(client, { savedAt: '2026-12-02T10:00:00Z' });
    const read = await readSheetFiles([
      { name: 'DESERT.xlsx', bytes: book },
      { name: 'Gaps.csv', bytes: enc('gap,why,assumption,status,id\r\nWrong terrain text,Annex B,Rewrite from the MCOO,open,\r\n') },
      { name: 'EVENT_TEMP_point.csv', bytes: enc('kind,label,mgrs\nDP,1,11S NV 4000 1000\n') },
      { name: 'notes.txt', bytes: enc('x') },
    ], { newId });
    assert.deepEqual(read.problems ?? [], []);
    assert.ok(read.plan.edited.includes('Gaps'));
    assert.match(read.plan.notes.join(' '), /Gaps\.csv/);
    assert.match(read.plan.notes.join(' '), /Not read .*notes\.txt/);
    assert.deepEqual(read.plan.coas.filter((c) => !c.before).map((c) => c.name), ['EVENT TEMP']);
    assert.deepEqual(read.plan.gaps.rows.map((g) => g.gap), ['Wrong terrain text']);
  });

  it('CSV files alone start a project: everything in them is new', async () => {
    const read = await readSheetFiles([{ name: 'folder/Gaps.csv', bytes: enc('gap,status\nNo times,RFI\n') }], { newId, fileName: 'DESERT VICTORY' });
    assert.deepEqual(read.problems ?? [], []);
    assert.equal(read.plan.project.name, 'DESERT VICTORY');
    assert.deepEqual(read.plan.gaps.rows.map((g) => [g.gap, g.status]), [['No times', 'RFI']]);
  });

  it('names the file and line of a CSV that cannot be read, two workbooks, and an empty folder', async () => {
    const { client } = await project();
    const book = await workbookBytes(client, { savedAt: '2026-12-02T10:00:00Z' });
    const bad = await readSheetFiles([{ name: 'Gaps.csv', bytes: enc('gap,status\n"No times,RFI\n') }], { newId });
    assert.match(bad.problems[0].reason, /Gaps\.csv/);
    const two = await readSheetFiles([{ name: 'a.xlsx', bytes: book }, { name: 'b.xlsx', bytes: book }], { newId });
    assert.match(two.problems.map((p) => p.reason).join(' '), /both a\.xlsx and b\.xlsx are COA Builder workbooks/);
    assert.match((await readSheetFiles([{ name: 'x.txt', bytes: enc('') }], { newId })).problems[0].reason, /no \.csv or \.xlsx/);
  });

  it('goes in one zip where a folder cannot be written', async () => {
    const zip = await folderZip([{ name: 'Gaps.csv', text: 'gap\r\nNo times\r\n' }]);
    assert.deepEqual([...unzip(zip).keys()], ['Gaps.csv']);
  });
});
