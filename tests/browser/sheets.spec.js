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
import { mountSheetsView } from '../../src/adapters/ui/views/sheets-view.js';
import { FakeStorage } from '../support/fake-storage.js';

const BN = '10061000161211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const dialog = () => document.querySelector('dialog[aria-label="Apply sheet edits"][open]');

async function start() {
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
  t.view = mountSheetsView({ client: t.client, session: t.session, root: host.querySelector('.board') });
  await t.view.ready;
  cleanups.push(() => { t.view.destroy(); t.session.destroy(); host.remove(); });
  t.grid = host.querySelector('[data-sheet-grid]');
  t.pick = (name) => { const s = host.querySelector('select[name="sheet"]'); s.value = name; s.dispatchEvent(new Event('change', { bubbles: true })); };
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
    // switched off, the grid has the room
    const toggle = t.host.querySelector('input[name="sheet-form"]');
    toggle.checked = false; toggle.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(form.hidden, true);
  });

  it('the terminal drives the same things as the clicks, and every click is echoed as its command (D128)', async () => {
    const t = await start();
    const cmd = t.host.querySelector('[data-sheet-cmd]');
    const input = cmd.querySelector('input[name="sheet-command"]');
    const log = () => texts(t.host, '[data-sheet-log] .sheet-log-line');
    const type = async (text) => { input.value = text; cmd.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await waitFor(() => log().includes(`> ${text}`)); };
    await type('go systems');
    assert.equal(t.host.querySelector('select').value, 'Systems');
    assert.match(log().at(-1), /^Systems: 0 rows\.$/);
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
    assert.equal(log().at(-1), '> clear');
    t.pick('Types');
    assert.ok(log().includes('> go Types'));
    await type('frobnicate');
    assert.ok(t.host.querySelector('[data-sheet-log] .sheet-log-line:last-child').classList.contains('is-problem'), 'an unknown word is said, not guessed');
    // apply from the command line opens the same list of changes
    await type('apply');
    await waitFor(() => dialog());
    dialog().querySelector('[data-sheet-apply-go]').click();
    await waitFor(async () => (await t.client.ask('system.list')).value.length === 1);
  });

  it('four panes: a pane can have the whole space, one tab is shown where there is no room, and keys go between them (D128)', async () => {
    const t = await start();
    t.pick('Systems');
    const panes = t.host.querySelector('[data-sheet-panes]');
    const shown = () => ['form', 'preview', 'sheet', 'term'].filter((n) => panes.querySelector(`[data-pane="${n}"]`).getBoundingClientRect().height > 0);
    assert.deepEqual(shown(), ['form', 'preview', 'sheet', 'term']);
    panes.querySelector('[data-zoom="sheet"]').click();
    assert.ok(panes.classList.contains('is-zoomed'));
    assert.deepEqual(shown(), ['sheet']);
    assert.ok(t.host.querySelector('[data-sheet-cmd]').getBoundingClientRect().height > 0, 'the command line stays');
    panes.querySelector('[data-zoom="sheet"]').click();
    assert.deepEqual(shown(), ['form', 'preview', 'sheet', 'term']);
    // keys: Alt+1 the form, Alt+3 the command line, : from the grid, Alt+Z zoom
    press(t.host.querySelector('.sheet-board-inner'), '1', { altKey: true });
    assert.equal(document.activeElement.dataset.formField, 'name');
    press(document.activeElement, '3', { altKey: true });
    assert.equal(document.activeElement.name, 'sheet-command');
    press(document.activeElement, 'Escape');
    assert.equal(document.activeElement, t.grid);
    press(t.grid, ':');
    assert.equal(document.activeElement.name, 'sheet-command');
    press(document.activeElement, 'z', { altKey: true });
    assert.deepEqual(shown(), ['term']);
    press(document.activeElement, 'z', { altKey: true });
    // a tab is the pane shown when there is room for one
    panes.querySelector('[data-tab="preview"]').click();
    assert.equal(panes.dataset.tab, 'preview');
    assert.equal(panes.querySelector('[data-tab="preview"]').getAttribute('aria-selected'), 'true');
    // switched off: the sheet alone
    const toggle = t.host.querySelector('input[name="sheet-form"]');
    toggle.checked = false; toggle.dispatchEvent(new Event('change', { bubbles: true }));
    assert.deepEqual(shown(), ['sheet']);
    assert.equal(t.host.querySelector('[data-sheet-cmd]').getBoundingClientRect().height, 0);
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
    assert.match(texts(t.host, '[data-sheet-log] .sheet-log-line').at(-1), /"howitzer" is not in ORBAT_21_BDE/);
    // off again
    type('vim off');
    assert.equal(mark.hidden, true);
    t.click(1, label);
    press(t.grid, 'j');
    assert.equal(t.grid.querySelector('input.sheet-editor').value, 'j');
    press(t.grid.querySelector('input.sheet-editor'), 'Escape');
  });
});
