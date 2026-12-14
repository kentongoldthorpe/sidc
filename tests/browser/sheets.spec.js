// D103: the Sheets workspace. The workbook's tables as a grid to edit in the app (no spreadsheet
// program needed): type, paste, add and delete rows; nothing changes until the edits are checked,
// shown and applied, as a workbook edited in Excel is.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { sandbox, texts, press } from './app-fixture.js';
import { createApplication } from '../../src/application/create-application.js';
import { InMemoryDocumentRepository } from '../../src/adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from '../../src/adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from '../../src/adapters/system/system-clock.js';
import { CryptoIdGenerator } from '../../src/adapters/system/crypto-id-generator.js';
import { createAppClient } from '../../src/adapters/ui/app-client.js';
import { createWorkbookSession, BLANK_PROJECT } from '../../src/adapters/ui/workbook-session.js';
import { createRecoveryStore } from '../../src/adapters/ui/recovery-store.js';
import { mountSheetSlideView, slidesOfSheet, hasSlide } from '../../src/adapters/ui/views/sheet-slide-view.js';
import { mountSheetsView } from '../../src/adapters/ui/views/sheets-view.js';
import { FakeStorage } from '../support/fake-storage.js';
import { readTutorial } from '../../src/adapters/files/tutorial.js';

const BN = '10061000161211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
/** The last thing the command line said: the newest entry is first, its last line is what was done. */
const latest = (host) => host.querySelector('[data-sheet-log] .sheet-log-entry:first-child .sheet-log-line:last-child')?.textContent.trim() ?? '';
const dialog = () => document.querySelector('dialog[aria-label="Apply sheet edits"][open]');

async function start({ tutorial = null, tutorialProblem = null, visuals = [], onVisual = () => {}, tools = null, pictureOf = null, onDraft = () => {}, prefs = null } = {}) {
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator(window.crypto);
  const symbolRenderer = new MilsymbolRenderer(window.ms);
  const appOver = (repo, projectId) => createApplication({ clock, ids, symbolRenderer, documentRepository: repo, ...(projectId ? { projectId } : {}) });
  const startEngine = async (project) => {
    const repo = new InMemoryDocumentRepository();
    const r = await createAppClient(appOver(repo), { clock, ids }).send('project.import', { document: project });
    if (!r.ok) return r;
    const app = appOver(repo, r.value.id);
    return { ok: true, app, client: createAppClient(app, { clock, ids }) };
  };
  const host = sandbox('<div class="board" style="height:400px"></div>');
  const t = { host };
  t.session = createWorkbookSession({ startEngine, recovery: createRecoveryStore(() => new FakeStorage()), restart: async () => {}, newId: (p) => ids.next(p), now: () => clock.now(),
    files: { inPlace: false, save: async () => null } });
  t.client = (await t.session.begin({ project: BLANK_PROJECT, fileName: null })).client;
  await t.client.send('orbat.create', { name: '21 BDE', units: [{ label: '1 BN', sidc: BN }, { label: '2 BN', sidc: BN }] });
  await t.client.send('gaps.set', { expectedRevision: 0, rows: [{ gap: 'No times', why: 'Event matrix', status: 'RFI' }] });
  t.view = mountSheetsView({ client: t.client, session: t.session, root: host.querySelector('.board'), tutorial, tutorialProblem, visuals, onVisual, tools, pictureOf, onDraft, prefs });
  await t.view.ready;
  cleanups.push(() => { t.view.destroy(); t.session.destroy(); host.remove(); });
  t.grid = host.querySelector('[data-sheet-grid]');
  t.pick = (name) => { // the group in the drop-down, then the sheet's tab (D141)
    const sel = host.querySelector('select[name="sheet"]');
    const option = [...sel.options].find((o) => o.dataset.sheets.split('\n').includes(name));
    sel.value = option.value; sel.dispatchEvent(new Event('change', { bubbles: true }));
    host.querySelector(`[data-sheet-tab="${name}"]:not([aria-selected="true"])`)?.click();
  };
  t.cell = (r, c) => t.grid.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
  t.click = (r, c) => t.cell(r, c).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  t.typeIn = (r, c, text, key = 'Enter') => {
    t.click(r, c);
    press(t.grid, 'Enter');
    const input = t.grid.querySelector('input.sheet-editor');
    input.value = text;
    press(input, key);
  };
  t.column = (name) => texts(t.grid, 'thead th').indexOf(name) - 1;
  t.status = () => host.querySelector('[data-sheet-status]').textContent;
  t.orbat = async () => (await t.client.ask('orbat.get', { orbatId: (await t.client.ask('orbat.list')).value[0].id })).value;
  return t;
}

describe('the Sheets workspace (editing the workbook\'s tables in the app)', () => {
  it('lists the sheets (not README or _data) and shows one as a grid with its row numbers', async () => {
    const t = await start();
    const names = texts(t.host, 'select[name="sheet"] option');
    assert.ok(names.includes('ORBAT_21_BDE') && names.includes('Gaps') && !names.includes('README') && !names.includes('_data'), names.join());
    t.pick('ORBAT_21_BDE');
    assert.deepEqual(texts(t.grid, 'thead th').slice(0, 3), ['1', 'label', 'sidc']);
    assert.deepEqual(texts(t.grid, 'tbody th'), ['2', '3', '+']);
    assert.equal(t.cell(1, t.column('label')).textContent, '1 BN');
    assert.ok(t.cell(1, t.column('id')).classList.contains('is-locked'));
    assert.equal(t.host.querySelector('[data-sheet-apply]').disabled, true);
  });

  it('typing changes only the grid until it is checked and applied; the changes are listed first', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const label = t.column('label');
    t.typeIn(1, label, '1 CA BN');
    assert.equal(t.cell(1, label).textContent, '1 CA BN');
    assert.ok(t.cell(1, label).classList.contains('is-changed'));
    assert.ok(t.cell(2, label).classList.contains('is-selected'), 'Enter goes down');
    t.typeIn(3, label, '3 BN', 'Tab'); // the row past the last adds one
    t.typeIn(3, t.column('sidc'), BN);
    assert.match(t.status(), /^3 cells changed in 1 sheet: not applied yet/);
    assert.match(texts(t.host, 'select[name="sheet"] option').join('|'), /● ORBAT_21_BDE/);
    assert.deepEqual((await t.orbat()).units.map((u) => u.label), ['1 BN', '2 BN'], 'nothing applied yet');

    t.host.querySelector('[data-sheet-apply]').click();
    await waitFor(() => dialog());
    assert.match(dialog().querySelector('[data-change="orbat"]').textContent, /Order of battle 21 BDE.*1 added \(3 BN\); 1 changed/);
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.orbat()).units.length === 3);
    assert.deepEqual((await t.orbat()).units.map((u) => u.label), ['1 CA BN', '2 BN', '3 BN']);
    await waitFor(() => /^Applied: 21 BDE/.test(t.status()) && t.cell(3, t.column('id'))?.textContent);
    assert.equal(t.grid.querySelectorAll('td.is-changed').length, 0);
    assert.equal(t.session.get().dirty, true, 'applied edits are changes to save');
  });

  it('a mistake is named and marked, and nothing is applied; correcting it clears the mark', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const sidc = t.column('sidc');
    t.typeIn(2, sidc, 'not a code');
    t.host.querySelector('[data-sheet-apply]').click();
    await waitFor(() => t.host.querySelectorAll('[data-sheet-problems] li').length === 1);
    assert.match(t.host.querySelector('[data-sheet-problems]').textContent, /ORBAT_21_BDE, row 3, column sidc/);
    assert.match(t.host.querySelector('[data-sheet-alert]').textContent, /Nothing has changed/);
    assert.ok(t.cell(2, sidc).classList.contains('is-problem'));
    assert.equal(dialog(), null);
    assert.equal((await t.orbat()).units[1].sidc, BN);
    t.typeIn(2, sidc, BN);
    assert.equal(t.grid.querySelectorAll('td.is-problem').length, 0);
    assert.equal(t.host.querySelector('[data-sheet-apply]').disabled, true, 'typed back to what it was: no edit');
  });

  it('pastes rows copied from a spreadsheet; deletes a row; Undo and Discard take edits back', async () => {
    const t = await start();
    t.pick('Gaps');
    t.click(2, 0);
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() });
    paste.clipboardData.setData('text/plain', 'No boundaries\tAO\tUse PLs\topen\r\nNo H-hour\tTiming\t\topen\r\n');
    t.grid.dispatchEvent(paste);
    assert.deepEqual(texts(t.grid, 'tbody td:nth-child(2)'), ['No times', 'No boundaries', 'No H-hour', '']);
    t.host.querySelector('[data-sheet-undo]').click();
    assert.deepEqual(texts(t.grid, 'tbody td:nth-child(2)'), ['No times', '']);
    t.grid.dispatchEvent(paste);
    t.click(1, 0);
    t.host.querySelector('[data-sheet-delete-row]').click();
    assert.deepEqual(texts(t.grid, 'tbody td:nth-child(2)'), ['No boundaries', 'No H-hour', '']);
    t.host.querySelector('[data-sheet-apply]').click();
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.client.ask('gaps.get')).value.rows.length === 2);
    assert.deepEqual((await t.client.ask('gaps.get')).value.rows.map((r) => r.gap), ['No boundaries', 'No H-hour']);

    await waitFor(() => t.grid.querySelectorAll('td.is-changed').length === 0);
    t.typeIn(1, 0, 'Changed');
    t.host.querySelector('[data-sheet-discard]').click();
    assert.equal(t.cell(1, 0).textContent, 'No boundaries');
  });

  it('Move down and Move up change the order of rows, and the order is applied', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const label = t.column('label');
    t.click(1, label);
    assert.equal(t.host.querySelector('[data-sheet-move-up]').disabled, true);
    t.host.querySelector('[data-sheet-move-down]').click();
    assert.deepEqual([t.cell(1, label).textContent, t.cell(2, label).textContent], ['2 BN', '1 BN']);
    assert.ok(t.cell(2, label).classList.contains('is-selected'), 'the selection follows the row');
    assert.equal(t.host.querySelector('[data-sheet-move-down]').disabled, true);
    t.host.querySelector('[data-sheet-apply]').click();
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.orbat()).units[0].label === '2 BN');
  });

  it('keys: arrows move, typing starts an edit, Escape gives it up, Delete empties; the app\'s own keys are not reached', async () => {
    const t = await start();
    t.pick('Gaps');
    let leaked = 0;
    const onKey = () => { leaked += 1; };
    document.addEventListener('keydown', onKey);
    cleanups.push(() => document.removeEventListener('keydown', onKey));
    t.click(1, 0);
    press(t.grid, 'ArrowRight');
    assert.ok(t.cell(1, 1).classList.contains('is-selected'));
    press(t.grid, 'x');
    const input = t.grid.querySelector('input.sheet-editor');
    assert.equal(input.value, 'x');
    press(input, 'Escape');
    assert.equal(t.cell(1, 1).textContent, 'Event matrix');
    press(t.grid, 'Delete');
    assert.equal(t.cell(1, 1).textContent, '');
    assert.equal(leaked, 0);
  });

  it('a change made elsewhere in the app shows in the grid; a read-only sheet cannot be typed in', async () => {
    const t = await start();
    t.pick('Gaps');
    await t.client.send('gaps.set', { expectedRevision: 1, rows: [{ gap: 'From the app', why: 'x', status: 'open' }] });
    await waitFor(() => t.cell(1, 0)?.textContent === 'From the app', { timeout: 3000 });
    t.pick('Weapons');
    assert.match(t.host.querySelector('[data-sheet-note]').textContent, /Weapons is to read/);
    assert.equal(t.host.querySelector('[data-sheet-add-row]').disabled, true);
  });

  it('offers what a column takes while typing, and marks a mistake in its cell as you go (D118)', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const higher = t.column('higherFormation');
    t.click(2, higher);
    press(t.grid, 'Enter');
    const input = t.grid.querySelector('input.sheet-editor');
    assert.equal(input.getAttribute('list'), 'sheet-choices');
    assert.deepEqual([...t.host.querySelectorAll('[data-sheet-choices] option')].map((o) => o.value), ['1 BN', '2 BN'], 'the units it can be under');
    press(input, 'Escape');
    t.click(1, t.column('label'));
    press(t.grid, 'Enter');
    assert.equal(t.grid.querySelector('input.sheet-editor').getAttribute('list'), null, 'a name is free text');
    press(t.grid.querySelector('input.sheet-editor'), 'Escape');
    // a symbol code that is not one: said without pressing Check and apply
    t.typeIn(1, t.column('sidc'), 'not a code');
    await waitFor(() => t.cell(1, t.column('sidc')).classList.contains('is-problem'));
    assert.match(t.host.querySelector('[data-sheet-alert]').textContent, /1 thing to correct/);
    assert.ok(t.cell(1, t.column('sidc')).title.length > 0, 'the cell says what is wrong');
    assert.equal((await t.orbat()).units[0].sidc, BN, 'nothing is applied');
    t.typeIn(1, t.column('sidc'), BN);
    await waitFor(() => !t.grid.querySelector('td.is-problem') && t.host.querySelector('[data-sheet-alert]').textContent === '');
  });

  it('the entry form: a box per column with an example and what it takes; a good row goes into the grid, a bad one is named in its box (D127)', async () => {
    const t = await start();
    t.pick('Systems');
    const form = t.host.querySelector('[data-sheet-form]');
    const box = (name) => form.querySelector(`input[data-form-field="${name}"]`);
    const set = (name, text) => { box(name).value = text; };
    assert.equal(form.hidden, false);
    assert.deepEqual(texts(form, 'tbody label'), ['Name *', 'Role *', 'Maximum range *', 'Minimum range', 'Arc']);
    assert.match(form.querySelector('[data-form-row="maxRange"]').textContent, /4 km.*How far it reaches.*Metres, or a number and km/);
    assert.ok(box('role').getAttribute('list'), 'what the column takes is offered');
    // a mistake: said in its box, nothing added
    set('name', 'Tank gun'); set('role', 'laser'); set('maxRange', '4 km');
    form.querySelector('[data-sheet-form-add]').click();
    assert.match(form.querySelector('[data-form-problem="role"]').textContent, /direct/);
    assert.match(form.querySelector('[data-sheet-form-status]').textContent, /Not added: 1 thing/);
    assert.equal(t.grid.querySelectorAll('tbody tr').length, 1, 'only the row to type a new one in');
    // corrected: the row is in the grid, marked as an edit, and the form is empty again
    set('role', 'direct');
    form.querySelector('[data-sheet-form-add]').click();
    assert.deepEqual([t.cell(1, t.column('name')).textContent, t.cell(1, t.column('maxRange')).textContent], ['Tank gun', '4 km']);
    assert.ok(t.cell(1, t.column('name')).classList.contains('is-changed'));
    assert.equal(box('name').value, '');
    assert.match(form.querySelector('[data-sheet-form-status]').textContent, /Added as row 2 below/);
    // the example is put in the box by clicking it; the grid is still the place to edit
    form.querySelector('[data-form-row="name"] .sheet-form-example button').click();
    assert.equal(box('name').value, 'Tank gun');
    t.typeIn(1, t.column('maxRange'), '5 km');
    assert.equal(t.cell(1, t.column('maxRange')).textContent, '5 km');
    assert.equal(box('name').value, 'Tank gun', 'what is being typed in the form is kept');
    t.host.querySelector('[data-sheet-apply]').click();
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.client.ask('system.list')).value.length === 1);
    assert.equal((await t.client.ask('system.list')).value[0].maxRange, 5000);
    // the sheet alone, when the grid needs the room
    t.host.querySelector('[data-view="sheet"]').click();
    assert.equal(form.getBoundingClientRect().height, 0);
  });

  it('the terminal drives the same things as the clicks, and every click is echoed as its command (D128)', async () => {
    const t = await start();
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const input = cmd.querySelector('input[name="sheet-command"]');
    const log = () => texts(t.host, '[data-sheet-log] .sheet-log-line');
    const type = async (text) => { input.value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await waitFor(() => log().includes(`> ${text}`)); };
    await type('go systems');
    assert.equal(t.host.querySelector('select').value, 'Systems');
    assert.equal(latest(t.host), 'Systems: 0 rows.');
    // a wrong value is refused with the reason; nothing is added
    await type('add name=Tank gun role=laser maxRange=4 km');
    assert.ok(t.host.querySelector('[data-sheet-log] .sheet-log-line.is-problem'), 'said in the log as a problem');
    assert.equal(t.grid.querySelectorAll('tbody tr').length, 1);
    await type('add name=Tank gun role=direct maxRange=4 km');
    assert.equal(t.cell(1, t.column('name')).textContent, 'Tank gun');
    // set fills the form without adding; the preview shows what the row would be
    await type('set name=ATGM maxRange=5 km');
    assert.equal(t.host.querySelector('input[data-form-field="name"]').value, 'ATGM');
    await waitFor(() => /The row in the form/.test(t.host.querySelector('[data-preview-title]').textContent));
    assert.match(t.host.querySelector('[data-preview-cells]').textContent, /ATGM/);
    // Tab finishes a word; Up brings the last command back; Escape goes to the sheet
    input.value = 'go sys';
    press(input, 'Tab');
    assert.equal(input.value.trim(), 'go Systems');
    input.value = '';
    press(input, 'ArrowUp');
    assert.equal(input.value, 'set name=ATGM maxRange=5 km');
    input.value = '';
    // a click says what it was
    t.host.querySelector('[data-sheet-form-clear]').click();
    assert.equal(latest(t.host), '> clear');
    t.pick('Types');
    assert.ok(log().includes('> go Types'));
    await type('frobnicate');
    assert.ok(t.host.querySelector('[data-sheet-log] .sheet-log-entry:first-child .sheet-log-line:last-child').classList.contains('is-problem'), 'an unknown word is said, not guessed');
    // apply from the command line opens the same list of changes
    await type('apply');
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.client.ask('system.list')).value.length === 1);
  });

  it('the Forecast and Light sheets are drawn a strip per day: the day, the night after it with the moon; the row’s day is marked (D135)', async () => {
    const t = await start();
    const f = (await t.client.send('weather.create', { name: 'NTC' })).value;
    await t.client.send('weather.import', { forecastId: f.id, expectedRevision: f.revision,
      periods: [{ date: '2026-12-20', half: '1200-2400', temperatureMaxC: 15, temperatureMinC: 5, windSpeedKt: 10, windDirectionDeg: 270 }],
      light: [{ date: '2026-12-20', bmnt: '0551', sunrise: '0651', sunset: '1638', eent: '1738', moonrise: '1331', moonset: '0306', illuminationPct: 89.3 },
        { date: '2026-12-21', bmnt: '0552', sunrise: '0652', sunset: '1638', eent: '1739', moonrise: '1416', moonset: '0420', illuminationPct: 95.5 }] });
    await t.view.show(); // read the workbook again, with the forecast in it
    t.pick('Light');
    const picture = t.host.querySelector('[data-preview-picture]');
    await waitFor(() => picture.querySelectorAll('[data-weather-day]').length === 2);
    assert.match(t.host.querySelector('[data-preview-title]').textContent, /NTC: 2 days/);
    const first = picture.querySelector('[data-weather-day="2026-12-20"]');
    assert.equal(first.getAttribute('aria-current'), 'true', 'the day of the row the grid is on');
    assert.match(first.querySelector('svg').getAttribute('aria-label'), /SUN 20 DEC\. BMNT 0551, sunrise 0651, sunset 1638, EENT 1738/);
    assert.equal(first.querySelector('[data-weather-night]').textContent, 'Illumination 89.3 % · moon up 1638 to 0420 · dark 1738 to 0552');
    assert.equal(first.querySelectorAll('.wx-moon').length, 1);
    assert.match(first.querySelector('[data-weather-half="1200-2400"]').textContent, /41 to 59 °F · W 10 kt/);
    assert.ok(first.getBoundingClientRect().width > picture.getBoundingClientRect().width * 0.8, 'a strip is as wide as the quadrant');
    // the Forecast sheet shows the same picture; another sheet goes back to its own
    t.pick('Forecast');
    await waitFor(() => t.host.querySelector('[data-preview-title]').textContent.startsWith('NTC') && picture.dataset.kind === 'weather');
    t.pick('Systems');
    await waitFor(() => picture.dataset.kind !== 'weather');
    assert.equal(picture.querySelector('[data-weather-day]'), null);
  });

  it('the tools are folder tabs on the form quadrant: Row is the form, a tool shows in its place; the tabs follow the visual (D137)', async () => {
    const element = document.createElement('div');
    element.innerHTML = '<p data-fake-tool>the tool</p>';
    let list = [{ name: 'process', label: 'Process' }, { name: 'systems', label: 'Systems' }];
    const opened = [];
    const t = await start({ tools: { element, list: (sheet) => (typeof list === 'function' ? list(sheet) : list), open: (name) => opened.push(name) } });
    t.pick('Systems');
    const tabs = () => texts(t.host, '[data-tool-tabs] [role="tab"]');
    const selected = () => t.host.querySelector('[data-tool-tabs] [aria-selected="true"]').dataset.tool;
    const shown = (q) => t.host.querySelector(q).getBoundingClientRect().height > 0;
    assert.deepEqual(tabs(), ['Row', 'Process', 'Systems']);
    assert.ok(t.host.querySelector('[data-pane="form"] .sheet-pane-head').contains(t.host.querySelector('[data-tool-tabs]')), 'on the quadrant’s own label row');
    assert.deepEqual([selected(), shown('[data-sheet-form]'), shown('[data-fake-tool]')], ['row', true, false]);
    t.host.querySelector('[data-tool-tabs] [data-tool="process"]').click();
    assert.deepEqual([selected(), shown('[data-sheet-form]'), shown('[data-fake-tool]'), opened.join()], ['process', false, true, 'process']);
    assert.match(t.host.querySelector('[data-sheet-log]').textContent, /> tool process/);
    // the tabs are the tools of the visual shown: a tool that is not among them gives way to the form
    list = [{ name: 'coas', label: 'COAs' }];
    t.view.tool('row');
    assert.deepEqual([tabs().join(), selected(), shown('[data-sheet-form]')], ['Row,COAs', 'row', true]);
    t.view.tool('coas'); // from outside (the guide's Go): shown, not opened again
    assert.deepEqual([selected(), opened.join()], ['coas', 'process']);
    assert.equal(t.view.go('Gaps'), true, 'a step that is a sheet brings the form back');
    assert.equal(selected(), 'row');
    assert.ok(t.view.bar.querySelector('select[name="sheet"]'), 'the bar is given to the app for its top bar');    // a tool can belong to a sheet: its tab is there only while that sheet is up (D138)
    const names = t.host.querySelector('select[name="sheet"]');
    const other = [...names.options].map((o) => o.value).find((n) => n !== 'Systems');
    list = (sheet) => (sheet === 'Systems' ? [{ name: 'systems', label: 'Systems' }] : []);
    t.pick('Systems');
    await waitFor(() => tabs().join() === 'Row,Systems');
    t.host.querySelector('[data-tool-tabs] [data-tool="systems"]').click();
    assert.equal(selected(), 'systems');
    t.pick(other);
    await waitFor(() => tabs().join() === 'Row');
    assert.deepEqual([selected(), shown('[data-sheet-form]')], ['row', true]);
  });

  it('the picture is the sheet’s own: no tabs to pick another; the host is told the sheet, and the draft row (D141)', async () => {
    const board = document.createElement('div');
    board.className = 'map';
    const told = []; const drafts = [];
    const t = await start({ visuals: [{ name: 'map', label: 'Map', element: board }], pictureOf: (sheet) => (sheet === 'Systems' ? 'map' : 'row'),
      onVisual: (name, sheet) => told.push(`${name}:${sheet}`), onDraft: (d) => drafts.push(d ? `${d.sheet}:${d.values.name}` : null) });
    assert.equal(t.host.querySelector('[data-visual-tabs]'), null);
    const visual = () => t.host.querySelector('[data-pane="preview"]').dataset.visual;
    t.pick('Systems');
    assert.deepEqual([visual(), told.at(-1)], ['map', 'map:Systems']);
    t.pick('Gaps');
    assert.deepEqual([visual(), told.at(-1)], ['row', 'row:Gaps']);
    t.pick('Systems');
    const name = t.host.querySelector('[data-sheet-form] [data-form-field="name"]');
    name.value = 'Tank gun';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => drafts.at(-1) === 'Systems:Tank gun');
  });

  it('the Export tab’s slide: the canvas shown is the one saved; a table fills from the sheet as it stands; PNG and PowerPoint (D142)', async () => {
    const t = await start();
    const root = document.createElement('div'); const board = document.createElement('div');
    t.host.append(root, board);
    const saved = [];
    const view = mountSheetSlideView({ client: t.client, root, board, saveFile: async (blob, name) => { saved.push([name, blob.type, blob.size > 500]); }, now: () => '2026-12-13T12:00:00Z' });
    assert.deepEqual([hasSlide('Gaps'), hasSlide('ORBAT_21_BDE'), hasSlide('Forecast'), hasSlide('COA_1_units'), hasSlide('Config')], [true, true, true, true, false]);
    const gaps = [['gap', 'why', 'assumption', 'status', 'id'], ['No H-hour', 'Event matrix', '', 'open', '']];
    view.show('Gaps', [{ name: 'Gaps', rows: gaps }]);
    await waitFor(() => board.querySelector('canvas'));
    assert.deepEqual([board.querySelector('canvas').width, board.querySelector('canvas').height], [1920, 1080]);
    root.querySelector('[name="slide-aspect"]').value = '2:1';
    root.querySelector('[name="slide-aspect"]').dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => board.querySelector('canvas')?.height === 960);
    const made = await slidesOfSheet({ client: t.client, sheet: 'Gaps', sheets: [{ name: 'Gaps', rows: [...gaps, ['No fuel state', '', '', 'open', '']] }], aspect: '2:1' });
    assert.ok(made.slides[0].slide.items.some((i) => i.text === 'No fuel state'), 'rows not applied yet are on the slide');
    root.querySelector('[data-slide-png]').click();
    await waitFor(() => saved.length === 1);
    root.querySelector('[data-slide-pptx]').click();
    await waitFor(() => saved.length === 2);
    assert.deepEqual(saved.map(([name, type, big]) => [/^gaps_.*\.(png|pptx)$/.exec(name)?.[1], type.split('/')[0], big]), [['png', 'image', true], ['pptx', 'application', true]]);
    view.show('ORBAT_21_BDE', []);
    await waitFor(() => board.querySelector('canvas')?.dataset.slide?.includes('order of battle'));
    view.destroy();
  });

  it('starts with the sheet remembered from last time, and gives it its picture once the sheets are read (D142 fix)', async () => {
    const kept = { sheet: 'Systems', sheetView: 'all' };
    const told = [];
    const t = await start({ prefs: { get: (k, fallback) => kept[k] ?? fallback, set: (k, v) => { kept[k] = v; } }, pictureOf: () => 'row', onVisual: (name, sheet) => told.push(`${name}:${sheet}`),
      tools: { element: document.createElement('div'), list: () => [], open() {} } });
    assert.equal(t.host.querySelector('select[name="sheet"]').value, 'Systems');
    assert.equal(told.at(-1), 'row:Systems');
  });

  it('sheets of one thing are one entry in the drop-down, with a tab each on the sheet quadrant (D141)', async () => {
    const t = await start();
    const options = texts(t.host, 'select[name="sheet"] option');
    assert.ok(options.includes('Weather') && !options.includes('Light'), options.join());
    t.pick('Light');
    assert.deepEqual(texts(t.host, '[data-sheet-tabs] [role="tab"]'), ['Forecast', 'Light', 'Critical values']);
    assert.equal(t.host.querySelector('[data-sheet-tabs] [aria-selected="true"]').dataset.sheetTab, 'Light');
    assert.ok(t.host.querySelector('[data-pane="sheet"] .sheet-pane-head').contains(t.host.querySelector('[data-sheet-tabs]')));
    t.pick('Gaps');
    assert.deepEqual(texts(t.host, '[data-sheet-tabs] [role="tab"]'), []);
    t.pick('Forecast'); // back to the group: the sheet of it last shown
    assert.equal(t.host.querySelector('[data-sheet-tabs] [aria-selected="true"]').dataset.sheetTab, 'Forecast');
  });

  it('the row being written in the form or the command line shows in the sheet, highlighted, before it is added (D140)', async () => {
    const t = await start();
    t.pick('Systems');
    const draft = () => t.host.querySelector('tr[data-draft-row]');
    const cells = () => [...draft().querySelectorAll('td')].map((x) => x.textContent);
    assert.equal(draft(), null);
    const name = t.host.querySelector('[data-sheet-form] [data-form-field="name"]');
    name.value = 'Tank gun';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    assert.deepEqual(cells().slice(0, 2), ['Tank gun', '']);
    assert.ok(draft().querySelector('td').classList.contains('is-draft-cell'));
    assert.equal(draft().querySelector('th').textContent, '+');
    const cmd = t.host.querySelector('[data-sheet-term] input');
    cmd.focus();
    cmd.value = 'add name="ATGM" role=direct';
    cmd.dispatchEvent(new Event('input', { bubbles: true }));
    assert.deepEqual(cells().slice(0, 2), ['ATGM', 'direct']);
    name.value = '';
    for (const i of t.host.querySelectorAll('[data-sheet-form] [data-form-field]')) i.value = '';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    assert.equal(draft(), null, 'an empty form leaves the row as it was');
  });

  it('the command line reads, changes and deletes rows, with no "=" needed: show, set ROW, no ROW (D146)', async () => {
    const t = await start();
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const input = cmd.querySelector('input[name="sheet-command"]');
    const log = () => texts(t.host, '[data-sheet-log] .sheet-log-line');
    const type = async (text) => { input.value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await waitFor(() => log().includes(`> ${text}`)); };
    await type('go systems');
    // create: the name first, then a column and its text
    await type('add Tank gun role direct maxRange 4 km');
    await type('add Mortar role indirect maxRange 7 km');
    assert.deepEqual([t.cell(1, t.column('name')).textContent, t.cell(2, t.column('name')).textContent, t.cell(2, t.column('role')).textContent], ['Tank gun', 'Mortar', 'indirect']);
    // read: the sheet, one row, the edits waiting
    await type('show');
    assert.ok(log().some((x) => /^row\s+name\s+role/.test(x)) && log().some((x) => /^3\s+Mortar\s+indirect/.test(x)), log().join(' | '));
    await type('show mortar');
    assert.ok(log().includes('Systems, row 3') && log().some((x) => /^\s*role\s+indirect$/.test(x)));
    await type('show changes');
    assert.ok(log().some((x) => /^\s*\+ row 2 Tank gun: /.test(x)) && /2 rows added/.test(latest(t.host)), log().slice(0, 6).join(' | '));
    // update: a row by its name or its number
    await type('set Mortar maxRange 8 km');
    assert.match(t.cell(2, t.column('maxRange')).textContent, /8/);
    assert.match(latest(t.host), /Changed row 3 \(Mortar\): maxRange\./);
    await type('set 2 role laser');
    assert.match(latest(t.host), /Changed row 2 \(Tank gun\), to correct before it can be applied: role/);
    await type('show problems');
    assert.ok(log().some((x) => /Systems, row 2, column role/.test(x)));
    await type('set 2 role direct');
    assert.equal(t.host.querySelector('input[data-form-field="name"]').value, '', 'the form is left alone');
    // delete, and take it back
    await type('no Tank gun');
    assert.equal(t.grid.querySelectorAll('tbody tr').length, 2, 'one row and the empty one');
    assert.match(latest(t.host), /Deleted row 2 \(Tank gun\) of Systems/);
    await type('undo');
    assert.equal(t.cell(1, t.column('name')).textContent, 'Tank gun');
    await type('no Howitzer');
    assert.match(latest(t.host), /no row is named "Howitzer"/);
    t.destroy?.();
  });

  it('the terminal fills its quadrant: one box, the line on top and what was done under it; a click in it types (D135)', async () => {
    const t = await start();
    const pane = t.host.querySelector('[data-pane="term"]').getBoundingClientRect();
    const term = t.host.querySelector('[data-sheet-term]');
    const box = term.getBoundingClientRect();
    assert.ok(box.height > pane.height * 0.5, `the box takes the pane: ${Math.round(box.height)} of ${Math.round(pane.height)}`);
    assert.ok(term.contains(t.host.querySelector('[data-sheet-cmd]')) && term.contains(t.host.querySelector('[data-sheet-log]')));
    assert.ok(t.host.querySelector('[data-sheet-log]').getBoundingClientRect().height > box.height * 0.4, 'what was done has the rest of the box');
    t.host.querySelector('[data-sheet-log]').click();
    assert.equal(document.activeElement, t.host.querySelector('[data-sheet-cmd] input'));
  });

  it('a step of the guide opens its sheet: by name, or by the start of it; the command is echoed; none says so (D133)', async () => {
    const t = await start();
    const shown = () => t.host.querySelector('select[name="sheet"]').value;
    assert.equal(t.view.go('Systems'), true);
    assert.equal(shown(), 'Systems');
    assert.match(t.host.querySelector('[data-sheet-log]').textContent, /go Systems/);
    assert.equal(t.view.go('orbat_'), true, 'the first order of battle');
    assert.match(shown(), /^ORBAT_/);
    t.view.view('form');
    assert.equal(t.view.go('Gaps'), true);
    assert.ok(t.host.querySelector('[data-pane="sheet"]').getBoundingClientRect().height > 0, 'the sheet is on screen');
    assert.equal(t.view.go('No such sheet'), false);
    assert.equal(shown(), 'Gaps');
  });

  it('four quadrants, and the screens in turn: all four, the input side, the data side, each pane, the map (D131)', async () => {
    const picked = [];
    const mapEl = document.createElement('div');
    mapEl.className = 'map'; // as the app's boards are
    const t = await start({ visuals: [{ name: 'map', label: 'Map', element: mapEl }, { name: 'export', label: 'Export', element: mapEl }], onVisual: (name) => picked.push(name) });
    t.pick('Systems');
    const panes = t.host.querySelector('[data-sheet-panes]');
    const box = (n) => panes.querySelector(`[data-pane="${n}"]`).getBoundingClientRect();
    const shown = () => ['form', 'preview', 'term', 'sheet'].filter((n) => box(n).height > 0);
    const name = () => t.host.querySelector('[data-sheet-view-name]').textContent;
    const alt = (key) => press(document.body, key, { altKey: true });
    // the default: the form over the command line on the left, the picture over the sheet on the right
    assert.deepEqual(shown(), ['form', 'preview', 'term', 'sheet']);
    assert.ok(box('form').left < box('preview').left && box('form').top < box('term').top, 'form top left');
    assert.ok(Math.abs(box('term').left - box('form').left) < 2 && box('term').top >= box('form').bottom - 12, 'the command line is under the form');
    assert.ok(Math.abs(box('sheet').left - box('preview').left) < 2 && box('sheet').top > box('preview').top, 'the sheet is under the picture');
    assert.ok(Math.abs(box('form').width - box('preview').width) < 4, 'the halves are equal');
    assert.ok(panes.querySelector('[data-pane="term"] [data-sheet-cmd]'), 'the command line is the top of its pane');
    // next and back, as desktops
    alt(']');
    assert.equal(name(), '2 input');
    assert.deepEqual(shown(), ['form', 'term']);
    alt(']');
    assert.deepEqual(shown(), ['preview', 'sheet']);
    alt(']'); assert.deepEqual(shown(), ['term']);
    alt(']'); assert.deepEqual(shown(), ['form']);
    alt(']'); assert.deepEqual(shown(), ['sheet']);
    alt(']');
    // the seventh is the picture alone (D136): the first time, with the map in it
    assert.deepEqual(shown(), ['preview']);
    assert.equal(name(), '7 picture');
    assert.deepEqual(picked, ['map']);
    assert.ok(mapEl.getBoundingClientRect().height > 0 && panes.querySelector('[data-pane="preview"]').contains(mapEl), 'the map is in the picture quadrant');
    assert.equal(t.host.querySelector('[data-sheet-preview]').hidden, true, 'in place of the row drawn');
    alt('1');
    assert.deepEqual(shown(), ['form', 'preview', 'term', 'sheet']);
    assert.ok(mapEl.getBoundingClientRect().height > 0, 'and stays there in the four');
    alt('[');
    assert.deepEqual(shown(), ['preview'], 'back from the first is the picture alone');
    assert.ok(latest(t.host).startsWith('Screen 7'), 'a key is echoed as its command');
    // folder tabs on the quadrant say what it shows; Expand gives it the screen and back
    const tabs = () => texts(t.host, '[data-visual-tabs] [role="tab"]');
    const selected = () => t.host.querySelector('[data-visual-tabs] [aria-selected="true"]').dataset.visual;
    assert.deepEqual(tabs(), ['Row', 'Map', 'Export']);
    assert.equal(selected(), 'map');
    t.host.querySelector('[data-expand-picture]').click();
    assert.deepEqual(shown(), ['form', 'preview', 'term', 'sheet']);
    t.host.querySelector('[data-visual="row"]').click();
    assert.deepEqual([selected(), picked.at(-1), t.host.querySelector('[data-sheet-preview]').hidden], ['row', 'row', false]);
    assert.match(t.host.querySelector('[data-sheet-log]').textContent, /> visual row/);
    const run = async (text) => { const cmd = t.host.querySelector('[data-sheet-cmd]'); cmd.querySelector('input').value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await waitFor(() => t.host.querySelector('[data-sheet-log]').textContent.includes(`> ${text}`)); };
    await run('visual export');
    assert.deepEqual([selected(), picked.at(-1)], ['export', 'export']);
    await run('visual moon');
    assert.match(latest(t.host), /visual takes: row, map, export/);
    t.view.visual('row'); // set from outside (the guide): shown, not announced again
    assert.deepEqual([selected(), picked.at(-1)], ['row', 'export']);
    // by the menu and by command; zoom is the same thing by pane
    t.host.querySelector('[data-menu="view"]').click();
    assert.equal(t.host.querySelector('[data-menu="view"]').getAttribute('aria-expanded'), 'true');
    t.host.querySelector('[data-view="data"]').click();
    assert.deepEqual(shown(), ['preview', 'sheet']);
    assert.equal(t.host.querySelector('[data-menu="view"]').getAttribute('aria-expanded'), 'false', 'choosing closes the menu');
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const type = (text) => { cmd.querySelector('input').value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    type('view 2'); assert.deepEqual(shown(), ['form', 'term']);
    type('zoom sheet'); assert.deepEqual(shown(), ['sheet']);
    type('view back'); assert.deepEqual(shown(), ['form']);
    type('zoom'); assert.deepEqual(shown(), ['form', 'preview', 'term', 'sheet']);
    // F6 goes round the panes that take typing; ":" in the sheet goes to the command line, and shows it if it is not there
    t.grid.focus();
    press(t.grid, 'F6');
    assert.equal(document.activeElement.dataset.formField, 'name');
    press(document.activeElement, 'F6');
    assert.equal(document.activeElement.name, 'sheet-command');
    press(document.activeElement, 'Escape');
    assert.equal(document.activeElement, t.grid);
    type('view sheet');
    press(t.grid, ':');
    assert.equal(document.activeElement.name, 'sheet-command');
    assert.deepEqual(shown(), ['form', 'preview', 'term', 'sheet']);
  });

  it('the row actions are menus in the bar, each saying the key or command that does the same (D131)', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const opener = t.host.querySelector('[data-menu="row"]');
    const list = opener.nextElementSibling;
    assert.equal(list.hidden, true);
    opener.click();
    assert.equal(list.hidden, false);
    assert.deepEqual(texts(list, '.menu-item').map((x) => x.replace(/\s+/g, ' ')), ['Add rowo in vim', 'Delete rowdd in vim', 'Move upAlt+Up', 'Move downAlt+Down']);
    assert.equal(document.activeElement, t.host.querySelector('[data-sheet-add-row]'), 'the first that can be done has the keys');
    press(document.activeElement, 'Escape');
    assert.equal(list.hidden, true);
    assert.equal(document.activeElement, opener);
    t.click(1, t.column('label'));
    opener.click();
    t.host.querySelector('[data-sheet-delete-row]').click();
    assert.equal(list.hidden, true);
    assert.equal(t.cell(1, t.column('label')).textContent, '2 BN', 'the row was deleted');
    t.host.querySelector('[data-menu="edit"]').click();
    document.body.click();
    assert.equal(t.host.querySelector('[data-menu="edit"]').getAttribute('aria-expanded'), 'false', 'a click elsewhere closes it');
    assert.ok(t.host.querySelector('.sheet-bar > [data-sheet-apply]'), 'Check and apply stays a button in the bar');
  });

  it('the form and the command line are one thing: filling the form writes the line, typing the line fills the form (D131)', async () => {
    const t = await start();
    t.pick('Systems');
    const input = t.host.querySelector('input[name="sheet-command"]');
    const box = (name) => t.host.querySelector(`input[data-form-field="${name}"]`);
    const fill = (name, text) => { box(name).value = text; box(name).dispatchEvent(new Event('input', { bubbles: true })); };
    fill('name', 'Tank gun');
    assert.equal(input.value, 'add name=Tank gun');
    fill('role', 'direct'); fill('maxRange', '2.5 km');
    assert.equal(input.value, 'add name=Tank gun role=direct maxRange=2.5 km');
    t.host.querySelector('[data-sheet-form-add]').click();
    assert.equal(input.value, '', 'added: the line is empty with the form');
    assert.equal(t.cell(1, t.column('name')).textContent, 'Tank gun');
    // the other way: a line typed, words cut short, shows in the boxes as it is typed
    input.focus();
    input.value = 'ad na=ATGM ro=dir';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    assert.deepEqual([box('name').value, box('role').value, box('maxRange').value], ['ATGM', 'dir', '']);
    press(input, 'Tab');
    assert.equal(input.value, 'ad na=ATGM ro=direct ');
    assert.equal(box('role').value, 'direct', 'Tab finishes the word in the box too');
    // ? lists what can come next and is not typed; inside a value it is a ?
    const q = new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true });
    input.dispatchEvent(q);
    assert.equal(q.defaultPrevented, true);
    assert.equal(latest(t.host), 'A column: maxRange=  minRange=  arc=');
    input.value = 'ad na=What';
    const q2 = new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true });
    input.dispatchEvent(q2);
    assert.equal(q2.defaultPrevented, false);
    // a line that is refused comes back to be corrected, and the form shows where
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    input.value = 'add name=Mortar role=laser maxRange=7 km';
    cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(input.value, 'add name=Mortar role=laser maxRange=7 km');
    assert.match(t.host.querySelector('[data-form-problem="role"]').textContent, /direct/);
    // what is being typed in the line is not written over by the form
    input.value = 'go ty';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    box('name').focus();
    fill('name', 'Mortar 2');
    assert.equal(input.value, 'go ty');
  });

  it('the preview draws the row being looked at: a symbol for a unit, said plainly when it cannot (D128)', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    t.click(1, t.column('label'));
    await waitFor(() => t.host.querySelector('[data-preview-picture] svg, [data-preview-picture] img'));
    assert.match(t.host.querySelector('[data-preview-title]').textContent, /Row 2 of ORBAT_21_BDE/);
  });

  it('vim keys in the sheet are off until "vim on" is typed in the terminal, and "vim off" puts typing back (D129)', async () => {
    const t = await start();
    t.pick('ORBAT_21_BDE');
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const input = cmd.querySelector('input[name="sheet-command"]');
    const mark = t.host.querySelector('[data-sheet-vim]');
    const type = (text) => { input.value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    const at = () => { const td = t.grid.querySelector('td.is-selected, td[aria-selected="true"]'); return [Number(td.dataset.r), Number(td.dataset.c)]; };
    const label = t.column('label');
    // off: a letter starts typing, as before
    assert.equal(mark.hidden, true);
    t.click(1, label);
    press(t.grid, 'j');
    assert.equal(t.grid.querySelector('input.sheet-editor').value, 'j');
    press(t.grid.querySelector('input.sheet-editor'), 'Escape');
    assert.equal(t.cell(1, label).textContent, '1 BN');
    // on: said, marked beside the command line, and the sheet has the keys
    type('vim on');
    assert.equal(mark.hidden, false);
    assert.equal(document.activeElement, t.grid);
    t.click(1, label);
    press(t.grid, 'j');
    assert.equal(t.grid.querySelector('input.sheet-editor'), null, 'j moves, it does not type');
    assert.deepEqual(at(), [2, label]);
    press(t.grid, 'k'); press(t.grid, 'l');
    assert.deepEqual(at(), [1, label + 1]);
    press(t.grid, '0');
    assert.deepEqual(at(), [1, 0]);
    press(t.grid, 'G');
    assert.equal(at()[0], 2, 'the last row');
    press(t.grid, 'g');
    assert.match(mark.textContent, /VIM g/, 'a key that waits for another is shown');
    press(t.grid, 'g');
    assert.equal(at()[0], 1);
    // i types keeping the text, Escape keeps what was typed; c starts empty; u takes back
    t.click(1, label);
    press(t.grid, 'i');
    let editor = t.grid.querySelector('input.sheet-editor');
    assert.equal(editor.value, '1 BN');
    editor.value = '1 BN (+)';
    press(editor, 'Escape');
    assert.equal(t.cell(1, label).textContent, '1 BN (+)');
    press(t.grid, 'u');
    assert.equal(t.cell(1, label).textContent, '1 BN');
    press(t.grid, 'c');
    editor = t.grid.querySelector('input.sheet-editor');
    assert.equal(editor.value, '');
    editor.value = 'A BN';
    press(editor, 'Enter');
    assert.equal(t.cell(1, label).textContent, 'A BN');
    // x empties, o adds a row below, dd deletes it
    t.click(2, label);
    press(t.grid, 'x');
    assert.equal(t.cell(2, label).textContent, '');
    press(t.grid, 'u');
    const rows = () => t.grid.querySelectorAll('tbody tr').length;
    const before = rows();
    press(t.grid, 'o');
    assert.equal(rows(), before + 1);
    assert.equal(at()[0], 3);
    press(t.grid, 'd'); press(t.grid, 'd');
    assert.equal(rows(), before);
    // / goes to the command line to search; n goes on to the next
    t.click(1, label);
    press(t.grid, '/');
    assert.equal(document.activeElement, input);
    assert.equal(input.value, '/');
    type('/2 BN');
    assert.deepEqual(at(), [2, label]);
    assert.equal(document.activeElement, t.grid);
    press(t.grid, 'n');
    assert.deepEqual(at(), [2, label], 'the only match: round to itself');
    type('find howitzer');
    assert.match(latest(t.host), /"howitzer" is not in ORBAT_21_BDE/);
    // off again
    type('vim off');
    assert.equal(mark.hidden, true);
    t.click(1, label);
    press(t.grid, 'j');
    assert.equal(t.grid.querySelector('input.sheet-editor').value, 'j');
    press(t.grid.querySelector('input.sheet-editor'), 'Escape');
  });

  it('the tutorial: a bar that says one step, ticks it when the sheets show it done, and is driven from the terminal (D130)', async () => {
    const tutorial = readTutorial({ format: 'coa-builder/tutorial', title: 'Practice', intro: 'Two lessons.', order: 'tutorial/practice-order.html', lessons: [
      { title: 'The screen', steps: [{ say: 'Read this.' }, { say: 'Go to Systems.', type: 'go Systems', done: { shown: 'Systems' } }] },
      { title: 'Weapons', steps: [
        { say: 'Add the gun.', type: 'add name=Tank gun role=direct maxRange=2.5 km', done: { sheet: 'Systems', row: { name: 'Tank gun' } } },
        { say: 'Apply.', type: 'apply', done: { sheet: 'Systems', rows: 1, applied: true } }] },
    ] }).tutorial;
    const t = await start({ tutorial });
    const bar = t.host.querySelector('[data-tutorial]');
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const input = cmd.querySelector('input[name="sheet-command"]');
    const type = (text) => { input.value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    const part = (name) => bar.querySelector(`[data-tutorial-${name}]`);
    assert.equal(bar.hidden, true, 'closed until asked for');
    type('tutorial');
    assert.equal(bar.hidden, false);
    assert.match(part('where').textContent, /1 of 2: The screen · step 1 of 2/);
    assert.equal(part('say').textContent, 'Read this.');
    assert.equal(part('type').closest('p').hidden, true, 'nothing to type in a step to read');
    assert.equal(part('order').getAttribute('href'), 'tutorial/practice-order.html');
    assert.equal(part('busy').hidden, true, 'no weapons, kinds of unit or COAs yet: nothing to warn of');
    part('next').click();
    assert.equal(part('type').textContent, 'go Systems');
    assert.equal(part('tick').textContent, 'Not done yet.');
    assert.equal(part('next').textContent, 'Skip');
    part('put').click();
    assert.equal(input.value, 'go Systems');
    assert.equal(document.activeElement, input, 'Enter is theirs to press');
    type(input.value);
    assert.equal(part('tick').textContent, 'Done.');
    assert.equal(part('next').textContent, 'Next');
    type('next');
    assert.match(part('where').textContent, /2 of 2: Weapons · step 1 of 2/);
    type('add name=Tank gun role=direct maxRange=2.5 km');
    assert.equal(part('tick').textContent, 'Done.', 'an edit counts');
    type('next');
    assert.equal(part('tick').textContent, 'Not done yet.', 'applied means in the workbook');
    type('apply');
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(() => part('tick').textContent === 'Done.');
    assert.equal(part('next').textContent, 'Finish');
    type('back');
    assert.match(part('where').textContent, /step 1 of 2/);
    type('lesson 1');
    assert.match(part('where').textContent, /1 of 2: The screen · step 1 of 2/);
    assert.equal(part('busy').hidden, false, 'starting again in a workbook that now has work in it is said');
    type('lesson 7');
    assert.match(latest(t.host), /There are 2 lessons/);
    type('tutorial off');
    assert.equal(bar.hidden, true);
    type('tutorial');
    assert.match(part('where').textContent, /1 of 2: The screen/, 'opened where it was left');
  });

  it('with no tutorial folder the command says so; a folder with a mistake says where (D130)', async () => {
    const t = await start();
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const type = (text) => { cmd.querySelector('input').value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    type('tutorial');
    assert.match(latest(t.host), /There is no tutorial folder beside the app/);
    assert.equal(t.host.querySelector('[data-tutorial]').hidden, true);
    const u = await start({ tutorialProblem: 'lesson 2, step 1 does not say what to do' });
    const cmd2 = u.host.querySelector('[data-sheet-cmd]');
    cmd2.querySelector('input').value = 'tutorial'; cmd2.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    assert.match(latest(u.host), /cannot be used: lesson 2, step 1 does not say what to do/);
  });
});
