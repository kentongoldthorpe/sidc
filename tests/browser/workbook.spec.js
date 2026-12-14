// D51: the app is the engine, the workbook file is the state. The Workbook section and the header:
// new, save, open (with the workbook's own edits shown first), unsaved changes guarded, and the
// recovery copy kept in the browser.
import { createMemoryPrefs } from '../../src/adapters/ui/prefs.js';
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { sandbox, texts } from './app-fixture.js';
import { createApplication } from '../../src/application/create-application.js';
import { InMemoryDocumentRepository } from '../../src/adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from '../../src/adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from '../../src/adapters/system/system-clock.js';
import { CryptoIdGenerator } from '../../src/adapters/system/crypto-id-generator.js';
import { createAppClient } from '../../src/adapters/ui/app-client.js';
import { createWorkbookSession, BLANK_PROJECT } from '../../src/adapters/ui/workbook-session.js';
import { createRecoveryStore } from '../../src/adapters/ui/recovery-store.js';
import { mountWorkbookView } from '../../src/adapters/ui/views/workbook-view.js';
import { readXlsx, writeXlsx } from '../../src/adapters/files/xlsx.js';
import { UNIT_COLUMNS } from '../../src/adapters/files/workbook.js';
import { FakeStorage } from '../support/fake-storage.js';

const INF = '10031000001211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const dialog = (label) => document.querySelector(`dialog[aria-label="${label}"][open]`);

/** The app as main.js builds it, with a browser storage and downloads the test can see. */
async function start({ storage = new FakeStorage(), folder = {}, prefs = null, welcome = false } = {}) {
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator(window.crypto);
  const symbolRenderer = new MilsymbolRenderer(window.ms);
  const appOver = (repo, projectId) => createApplication({ clock, ids, symbolRenderer, documentRepository: repo, ...(projectId ? { projectId } : {}) });
  const startEngine = async (project) => {
    const repo = new InMemoryDocumentRepository();
    const loader = createAppClient(appOver(repo), { clock, ids });
    const r = await loader.send('project.import', { document: project });
    if (!r.ok) return r;
    const app = appOver(repo, r.value.id);
    return { ok: true, app, client: createAppClient(app, { clock, ids }) };
  };
  const host = sandbox('<div class="bar"></div><div class="section"></div><span class="name"></span>');
  const downloads = [];
  const t = { host, downloads, client: null, view: null, storage };
  const recovery = createRecoveryStore(() => storage);
  let first = welcome;
  const show = async (spec) => {
    const r = await t.session.begin(spec);
    if (!r.ok) return;
    t.view?.destroy();
    t.client = r.client;
    const greet = first; first = false;
    t.view = mountWorkbookView({ client: r.client, session: t.session, root: host.querySelector('.section'), bar: host.querySelector('.bar'), headerName: host.querySelector('.name'), saveFile: async () => {}, welcome: greet });
    await t.view.ready;
  };
  t.session = createWorkbookSession({
    startEngine, recovery, restart: show, newId: (p) => ids.next(p), now: () => clock.now(), prefs,
    files: { inPlace: false, pickOpen: async () => null, save: async (bytes, { fileName }) => { downloads.push({ bytes, name: fileName }); return { fileName, handle: null, how: 'downloaded' }; }, ...folder },
  });
  t.recovery = recovery;
  t.show = show;
  cleanups.push(() => { t.view?.destroy(); t.session.destroy(); host.remove(); });
  await show({ project: BLANK_PROJECT, fileName: null });
  return t;
}
const bar = (t) => t.host.querySelector('.bar').textContent;

describe('the workbook (the app as engine, the file as state)', () => {
  it('starts with three ways to begin; a new field desk is written at once to the folder picked (D123)', async () => {
    const written = [];
    const folder = { folders: true, pickFolder: async () => null, saveFolder: async (files, { handle }) => { written.push({ files, handle }); return { folder: 'DESK', handle: { name: 'DESK' }, how: 'written', count: files.length, changed: files.length, fileName: 'DESK' }; } };
    const t = await start({ folder, welcome: true });
    assert.deepEqual([...dialog('Start').querySelectorAll('[data-start]')].map((b) => b.dataset.start), ['new-desk', 'open-desk', 'open-workbook', 'later']);
    dialog('Start').querySelector('[data-start="new-desk"]').click();
    await waitFor(() => /DESK \(folder\)/.test(bar(t)));
    assert.equal(dialog('Start'), null);
    assert.equal(written[0].handle, null, 'a folder is asked for');
    assert.ok(['Systems.csv', 'Config.csv', 'COAs.csv'].every((n) => written[0].files.some((f) => f.name === n)));
    await t.session.start();
    assert.equal(dialog('Start'), null, 'only when the app is first opened');
    assert.equal((await start()).host.ownerDocument.querySelector('dialog[aria-label="Start"][open]'), null, 'and not when there is work to carry on with');
  });

  it('a new workbook: not saved; a change marks it, the recovery copy follows; Save writes the workbook', async () => {
    const t = await start();
    assert.match(bar(t), /^Not saved yet/);
    const coa = (await t.client.send('coa.create', { name: 'COA 1' })).value;
    await t.client.send('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: INF, position: { mgrs: '18S UJ 2348 0648' }, label: '1 MRC' });
    await waitFor(() => /● Changes not saved/.test(bar(t)));
    await waitFor(() => t.recovery.read()?.project.coas.length === 1, { timeout: 3000 });
    assert.equal(t.recovery.read().dirty, true);

    button(t.host.querySelector('.bar'), 'Save').click();
    await waitFor(() => t.downloads.length === 1 && /Saved \d{6}Z/.test(bar(t)));
    assert.equal(t.downloads[0].name, 'Untitled workbook.xlsx');
    const { sheets } = await readXlsx(t.downloads[0].bytes);
    assert.deepEqual(sheets.find((s) => s.name === 'COA_1_units').rows[1].slice(0, 2), ['1 MRC', INF]);
    await waitFor(() => t.recovery.read()?.dirty === false, { timeout: 3000 });
    assert.equal(t.recovery.read().project.coas.length, 1, 'the recovery copy is kept after saving too (in case the file is lost)');
  });

  it('opening a workbook edited in Excel: its edits are shown first, then applied with a record', async () => {
    const t = await start();
    const coa = (await t.client.send('coa.create', { name: 'COA 1' })).value;
    await t.client.send('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: INF, position: { mgrs: '18S UJ 2348 0648' }, label: '1 MRC' });
    button(t.host, 'Save').click();
    await waitFor(() => t.downloads.length === 1);
    // In Excel: move 1 MRC, add a unit.
    const { sheets } = await readXlsx(t.downloads[0].bytes);
    const units = sheets.find((s) => s.name === 'COA_1_units').rows;
    units[1][UNIT_COLUMNS.indexOf('mgrs')] = '18S UJ 2420 0710';
    units.push(['Recon', INF, '', '', '', '', '', '', '', '', '', '18S UJ 2500 0700']);
    const edited = await writeXlsx(sheets);

    const input = t.host.querySelector('input[type="file"][accept^=".xlsx"]');
    const files = new DataTransfer();
    files.items.add(new File([edited], 'IRON.xlsx'));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => dialog('Open workbook')?.querySelectorAll('[data-change]').length === 2);
    assert.deepEqual(texts(dialog('Open workbook'), '[data-change] td:nth-child(3)'), ['grid 18S UJ 2348 0648 → 18S UJ 2420 0710', 'at 18S UJ 2500 0700']);
    button(dialog('Open workbook'), 'Open and apply').click();
    await waitFor(async () => (await t.client.ask('coa.list')).value?.[0]?.symbolCount === 2 || (await t.client.ask('coa.get', { coaId: coa.id })).value?.symbols.length === 2);
    const got = (await t.client.ask('coa.get', { coaId: coa.id })).value;
    assert.deepEqual(got.transfers.map((x) => [x.kind, x.file]), [['edit', 'IRON.xlsx']]);
    assert.match(bar(t), /^IRON\.xlsx● Changes not saved/, 'applied edits are changes to save');
  });

  it('asks before leaving unsaved changes; a workbook with problems opens nothing', async () => {
    const t = await start();
    await t.client.send('coa.create', { name: 'COA 1' });
    await waitFor(() => t.session.get().dirty);
    button(t.host, 'New workbook').click();
    await waitFor(() => dialog('Unsaved changes'));
    button(dialog('Unsaved changes'), 'Cancel').click();
    assert.equal((await t.client.ask('coa.list')).value.length, 1, 'still there');
    button(t.host, 'New workbook').click();
    await waitFor(() => dialog('Unsaved changes'));
    button(dialog('Unsaved changes'), 'Discard them').click();
    await waitFor(async () => (await t.client.ask('coa.list')).value.length === 0);

    const input = t.host.querySelector('input[type="file"][accept^=".xlsx"]');
    const files = new DataTransfer();
    files.items.add(new File(['not a workbook'], 'notes.xlsx'));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => /notes\.xlsx cannot be opened/.test(dialog('Open workbook')?.textContent ?? ''));
    assert.match(dialog('Open workbook').querySelector('[data-open-problems]').textContent, /not a workbook/);
    button(dialog('Open workbook'), 'Cancel').click();
  });

  it('a folder of files (D76): a CSV made in a text editor is shown, applied, and Save writes one CSV per sheet back', async () => {
    const written = [];
    const csv = (text) => new TextEncoder().encode(text);
    const folder = {
      folders: true,
      pickFolder: async () => ({ name: 'DESERT', handle: { name: 'DESERT' }, files: [
        { name: 'Gaps.csv', bytes: csv('gap,why,assumption,status\nNo times in the order,Event matrix,Leave blank,RFI\n') },
        { name: 'ORBAT_21_BDE.csv', bytes: csv(`label,sidc\n1 BN,${INF}\n`) }] }),
      saveFolder: async (files, { name, handle }) => { written.push({ files, name, handle }); return { folder: name, handle, how: 'written', count: files.length, fileName: name }; },
    };
    const t = await start({ folder });
    t.host.querySelector('[data-open-folder]').click();
    await waitFor(() => dialog('Open workbook'));
    assert.match(dialog('Open workbook').textContent, /Open DESERT \(folder\)/);
    assert.match(dialog('Open workbook').textContent, /Gaps/);
    button(dialog('Open workbook'), 'Open and apply').click();
    await waitFor(() => /DESERT \(folder\)/.test(bar(t)));
    await waitFor(async () => (await t.client.ask('gaps.get')).value.rows.length === 1);
    assert.deepEqual((await t.client.ask('orbat.list')).value.map((o) => o.name), ['21 BDE']);
    button(t.host, 'Save').click();
    await waitFor(() => written.length === 1);
    assert.equal(written[0].handle.name, 'DESERT', 'into the folder it was opened from');
    assert.ok(['Gaps.csv', 'ORBAT_21_BDE.csv', '_do not edit (app data).csv'].every((n) => written[0].files.some((f) => f.name === n)));
    assert.match(written[0].files.find((f) => f.name === 'Gaps.csv').text, /No times in the order,Event matrix,Leave blank,RFI,/);
    await waitFor(() => /Saved \d+ changed files? of \d+ in the folder DESERT/.test(t.host.querySelector('[data-workbook-status]').textContent));
    assert.equal(t.session.get().dirty, false);
  });

  it('a field desk carries its settings: Config.csv is written with this browser\'s look and taken up on open (D121)', async () => {
    const written = [];
    const csv = (text) => new TextEncoder().encode(text);
    const prefs = createMemoryPrefs();
    prefs.set('symbolScale', 150);
    const folder = {
      folders: true,
      pickFolder: async () => ({ name: 'DESK', handle: { name: 'DESK' }, files: [
        { name: 'Config.csv', bytes: csv('setting,value\nclassification,SECRET\nclassification colour,#c8102e\nslide grid,mgrs\ntask names,no\n') },
        { name: 'Systems.csv', bytes: csv('name,role,maxRange\n"IFV, ZBL-08",direct,4 km\n') }] }),
      saveFolder: async (files, { name, handle }) => { written.push({ files, name, handle }); return { folder: name, handle, how: 'written', count: files.length, changed: files.length, fileName: name }; },
    };
    const t = await start({ folder, prefs });
    t.host.querySelector('[data-open-folder]').click();
    await waitFor(() => dialog('Open workbook'));
    assert.match(dialog('Open workbook').textContent, /Classification marking/);
    assert.match(dialog('Open workbook').textContent, /System IFV, ZBL-08/);
    button(dialog('Open workbook'), 'Open and apply').click();
    await waitFor(async () => (await t.client.ask('settings.get')).value.marking.text === 'SECRET');
    assert.deepEqual((await t.client.ask('system.list')).value.map((s) => [s.name, s.maxRange]), [['IFV, ZBL-08', 4000]]);
    assert.equal(prefs.get('slidesGrid'), 'mgrs');
    assert.equal(prefs.get('taskNames'), false);
    assert.equal(prefs.get('symbolScale'), 150, 'a setting the file does not name stays as it was');
    button(t.host, 'Save').click();
    await waitFor(() => written.length === 1);
    const config = written[0].files.find((f) => f.name === 'Config.csv').text;
    assert.match(config, /classification,SECRET/);
    assert.match(config, /symbol size,150/);
    assert.match(config, /slide grid,mgrs/);
    assert.ok(written[0].files.some((f) => f.name === 'Systems.csv'));
  });

  it('resumes from the recovery copy, saying so', async () => {
    const storage = new FakeStorage();
    const first = await start({ storage });
    await first.client.send('coa.create', { name: 'Kept' });
    await waitFor(() => first.recovery.read()?.project.coas.length === 1, { timeout: 3000 });
    const entry = first.recovery.read();
    const t = await start({ storage });
    await t.show({ project: entry.project, fileName: entry.fileName, dirty: entry.dirty, savedAt: entry.savedAt, changedAt: entry.changedAt, resumed: true });
    assert.deepEqual((await t.client.ask('coa.list')).value.map((c) => c.name), ['Kept']);
    assert.match(t.host.querySelector('[data-workbook-recovery]').textContent, /Resumed from this browser's recovery copy/);
    assert.match(bar(t), /● Changes not saved/);
  });

  it('one state line: typed, then applied, then saved, with the one next step (D147)', async () => {
    const t = await start();
    t.view.destroy();
    let work = { typed: 0, problems: 0 };
    const barEl = t.host.querySelector('.bar');
    t.view = mountWorkbookView({ client: t.client, session: t.session, root: t.host.querySelector('.section'), bar: barEl, headerName: t.host.querySelector('.name'), saveFile: async () => {}, work: () => work });
    await t.view.ready;
    const state = () => barEl.querySelector('[data-workbook-state]').textContent;
    const save = barEl.querySelector('[data-save-workbook]');
    assert.equal(state(), '✓ Nothing to save');
    assert.ok(save.hidden && barEl.querySelector('[data-workbook-name]').hidden, 'no Save, no second place for the file name');
    work = { typed: 3, problems: 1 };
    t.view.paint();
    assert.equal(state(), '● 3 cells typed · 1 to correct first · next: apply');
    assert.ok(save.hidden, 'Save would not keep what is only typed');
    work = { typed: 0, problems: 0 };
    await t.client.send('coa.create', { name: 'COA 1' });
    await waitFor(() => state() === '● Applied · next: save');
    assert.equal(save.hidden, false);
    work = { typed: 1, problems: 0 };
    t.view.paint();
    assert.equal(state(), '● 1 cell typed · next: apply, then save');
    work = { typed: 0, problems: 0 };
    t.view.paint();
    save.click();
    await waitFor(() => /^✓ Saved \d{6}Z/.test(state()));
    assert.ok(save.hidden);
  });
});
