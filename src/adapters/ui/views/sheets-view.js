// The Sheets workspace (D103): the open workbook's sheets as a grid to edit in the app, for where there
// is no spreadsheet program. The grid holds the rows a saved workbook would hold; edits are kept here
// until "Check and apply", which reads them exactly as an edited workbook is read (planWorkbook): every
// mistake named by sheet, row and column, every change listed before anything is applied.
//
// The entry form (D127) is the top half: a box for each column with an example and what it takes; a
// row that reads without a mistake is added to the grid below, which stays the place to edit.
//
// Four panes (D128), each with one job and one place: the form (top left), the preview of the row being
// typed (top right), the sheet (bottom left), the terminal (bottom right) where a row or a move can be
// typed as a command and every click is written as the command it was. Alt+1 form, Alt+2 sheet,
// Alt+3 terminal (":" in the grid goes there too), Alt+Z gives the pane in use the whole space.
// Narrower, the sheet and terminal share the bottom as tabs; narrower still, all four are tabs.
//
// Keys: arrows move; Enter or F2 (or typing) edits; Enter then goes down, Tab right; Escape gives up the
// edit; Delete empties the cell; Alt+Up and Alt+Down move the row; Ctrl+Z takes back the last edit; copy and paste work with a spreadsheet's
// blocks (tabs between cells, lines between rows).
import { el } from './dom.js';
import { cellText } from '../../files/workbook.js';
import { editableSheets, lockedColumn, setCell, insertRow, deleteRow, moveRow, pasteCells, cellsChanged } from '../../files/sheet-edits.js';
import { editCount, changeRows } from './plan-preview.js';
import { columnChoices } from '../../files/sheet-choices.js';
import { formFields, formRow } from '../../files/sheet-form.js';
import { previewOf } from '../../files/sheet-preview.js';
import { parseCommand, commandFor, completeCommand, COMMANDS, PANES } from '../../files/sheet-command.js';
import { vimKey, findCell, VIM_KEYS } from '../../files/sheet-vim.js';
import { mountTutorial } from './tutorial-view.js';
import { mountSheetPreview } from './sheet-preview-view.js';

const same = (a, b) => cellsChanged(a, b) === 0;
const lower = (s) => String(s ?? '').trim().toLowerCase();
const problemText = (p) => `${p.tab ? `${p.tab}${p.row ? `, row ${p.row}` : ''}${p.column ? `, column ${p.column}` : ''}: ` : ''}${p.reason}`;

/**
 * @param {{ client: object, session: object, root: HTMLElement, prefs?: object|null, win?: Window }} options
 * @returns {{ ready: Promise<void>, show(): Promise<void>, pending(): number, destroy(): void }}
 */
export function mountSheetsView({ client, session, root, prefs = null, win = root.ownerDocument.defaultView, tutorial = null, tutorialProblem = null }) {
  let destroyed = false;
  let all = []; // every sheet as written now (README and _data too: the plan reads them)
  let list = []; // the ones to edit
  const drafts = new Map(); // sheet name → { base: rows when the edit began, rows }
  const undo = []; // { name, rows: the draft before (null: there was none), base }
  let current = prefs?.get('sheet', null) ?? null;
  let sel = { r: 1, c: 0 };
  let editor = null;
  let problems = [];
  let pendingPlan = null;
  let reloadTimer = 0;
  let checkTimer = 0;
  const doc = root.ownerDocument;

  const select = el('select', { attrs: { name: 'sheet', 'aria-label': 'Sheet' }, on: { change: () => { echo(`go ${select.value}`); goSheet(select.value); } } });
  const button = (text, on, extra = {}) => el('button', { attrs: { type: 'button' }, text, on: { click: on }, ...extra });
  const addButton = button('Add row', () => edit((rows) => insertRow(rows, sel.r + 1), { r: Math.min(sel.r + 1, rowsNow().length), c: sel.c }), { dataset: { sheetAddRow: '' } });
  const deleteButton = button('Delete row', () => edit((rows) => deleteRow(rows, sel.r)), { dataset: { sheetDeleteRow: '' } });
  const move = (by) => edit((rows) => moveRow(rows, sel.r, by), { r: sel.r + by, c: sel.c });
  const upButton = button('Move up', () => move(-1), { dataset: { sheetMoveUp: '' }, attrs: { type: 'button', title: 'Alt+Up' } });
  const downButton = button('Move down', () => move(1), { dataset: { sheetMoveDown: '' }, attrs: { type: 'button', title: 'Alt+Down' } });
  const undoButton = button('Undo', () => { echo('undo'); undoLast(); }, { dataset: { sheetUndo: '' } });
  const discardButton = button('Discard edits', () => { echo('discard'); discard(); }, { dataset: { sheetDiscard: '' } });
  const applyButton = button('Check and apply…', () => { echo('apply'); check(); }, { class: 'primary', dataset: { sheetApply: '' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { sheetStatus: '' } });
  const alert = el('div', { class: 'alert', attrs: { role: 'alert' }, dataset: { sheetAlert: '' } });
  const problemList = el('ul', { class: 'import-problems', dataset: { sheetProblems: '' } });
  const note = el('p', { class: 'hint', dataset: { sheetNote: '' } });
  const table = el('table', { class: 'sheet-grid' });
  // D118: what the column being typed in takes, offered as a list; anything else can still be typed.
  const choices = el('datalist', { attrs: { id: 'sheet-choices' }, dataset: { sheetChoices: '' } });
  // D127: the entry form. One row per column: its name and a box, an example, what it is and takes.
  let formOn = prefs?.get('sheetForm', true) ?? true;
  let formFor = null; // the sheet (and its columns) the form was drawn for
  const formToggle = el('label', { class: 'check' }, el('input', { attrs: { type: 'checkbox', name: 'sheet-form' }, on: { change: (e) => { formOn = e.target.checked; prefs?.set('sheetForm', formOn); layout(); renderForm(true); } } }), el('span', { text: 'Form, preview and terminal' }));
  formToggle.querySelector('input').checked = formOn;
  const formBody = el('tbody', {});
  const formSay = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { sheetFormStatus: '' } });
  const formLists = el('div', { attrs: { hidden: true } });
  const form = el('form', { class: 'sheet-form', attrs: { 'aria-label': 'Add a row', novalidate: true }, dataset: { sheetForm: '' }, on: { submit: (e) => { e.preventDefault(); echo(commandFor(formValues())); say(addFromForm()); }, input: (e) => { if (e.target.dataset?.formField) clearProblem(e.target); previewSoon(); } } },
    el('div', { class: 'actions' },
      el('button', { class: 'primary', attrs: { type: 'submit' }, dataset: { sheetFormAdd: '' }, text: 'Add this row' }),
      el('button', { attrs: { type: 'button' }, dataset: { sheetFormClear: '' }, text: 'Clear', on: { click: () => { echo('clear'); renderForm(true); } } }),
      formSay),
    el('table', { class: 'sheet-form-table' },
      el('thead', {}, el('tr', {}, el('th', { attrs: { scope: 'col' }, text: 'Fill in' }), el('th', { attrs: { scope: 'col' }, text: 'Example' }), el('th', { attrs: { scope: 'col' }, text: 'What it is, and what it takes' }))),
      formBody),
    formLists);
  const scroll = el('div', { class: 'sheet-scroll', attrs: { tabindex: '0', role: 'grid', 'aria-label': 'Sheet cells' }, dataset: { sheetGrid: '' } }, table);
  // ---- the panes ----
  let tab = prefs?.get('sheetTab', 'sheet') ?? 'sheet'; // the pane shown where there is room for one (or two)
  let zoomed = false;
  let vimOn = prefs?.get('sheetVim', false) ?? false; // vim keys in the grid: switched on and off in the terminal (D129)
  let vimPending = '';
  let lastFind = '';
  const PANE_TITLES = { form: 'Form', preview: 'Preview', sheet: 'Sheet', term: 'Terminal' };
  const pane = (name, label, ...children) => el('section', { class: `sheet-pane sheet-pane-${name}`, attrs: { 'aria-label': label }, dataset: { pane: name } },
    el('div', { class: 'sheet-pane-head' }, el('span', { text: PANE_TITLES[name] }),
      el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Zoom the ${PANE_TITLES[name].toLowerCase()} pane`, title: 'Give this pane the whole space, or put it back (Alt+Z)' }, dataset: { zoom: name }, text: '⤢', on: { click: () => zoom(name) } })),
    ...children);
  const formNone = el('p', { class: 'hint', dataset: { sheetFormNone: '' } });
  const previewHost = el('div', { class: 'sheet-preview', dataset: { sheetPreview: '' } });
  const preview = mountSheetPreview(previewHost, { client });
  const log = el('div', { class: 'sheet-log', attrs: { role: 'log', 'aria-label': 'Commands and what they did', tabindex: '0' }, dataset: { sheetLog: '' } });
  const cmdInput = el('input', { attrs: { type: 'text', name: 'sheet-command', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Command', placeholder: 'help' } });
  const vimMark = el('span', { class: 'sheet-vim-mark', attrs: { title: 'Vim keys are on in the sheet. vim off switches them off.' }, dataset: { sheetVim: '' }, text: 'VIM' });
  const cmd = el('form', { class: 'sheet-cmd', attrs: { 'aria-label': 'Command line', novalidate: true }, dataset: { sheetCmd: '' }, on: { submit: (e) => { e.preventDefault(); const text = cmdInput.value; cmdInput.value = ''; run(text); } } },
    el('span', { class: 'sheet-cmd-prompt', attrs: { 'aria-hidden': 'true' }, text: '>' }), cmdInput, vimMark);
  const tabs = el('div', { class: 'sheet-tabs', attrs: { role: 'tablist', 'aria-label': 'Pane' } },
    ...PANES.map((name) => el('button', { attrs: { type: 'button', role: 'tab' }, dataset: { tab: name }, text: PANE_TITLES[name], on: { click: () => show(name) } })));
  const panes = el('div', { class: 'sheet-panes', dataset: { sheetPanes: '' } },
    tabs,
    pane('form', 'Entry form', form, formNone),
    pane('preview', 'Preview of the row', previewHost),
    pane('sheet', 'Sheet',
      el('p', { class: 'hint', text: 'Click a cell and type. Enter goes down, Tab goes right; rows copied from a spreadsheet can be pasted. Nothing changes until Check and apply, which lists every change first.' }),
      alert, problemList, status, note, scroll),
    pane('term', 'Terminal', log),
    cmd);
  const tutorialHost = el('div', { class: 'tutorial-host' });
  root.replaceChildren(el('div', { class: 'sheet-board-inner' },
    el('div', { class: 'sheet-bar' }, el('label', { class: 'sheet-pick' }, el('span', { text: 'Sheet' }), select), addButton, deleteButton, upButton, downButton, undoButton, discardButton, applyButton, formToggle),
    tutorialHost, panes, choices));
  const ran = []; // every command run, typed or clicked: the tutorial looks here
  const tutorialView = mountTutorial(tutorialHost, { tutorial, problem: tutorialProblem, prefs,
    state: () => ({ shown: current, sheets: edited(), applied: all, ran }),
    putCommand: (text) => { focusPane('term'); cmdInput.value = text; } });

  /** Which panes show: all four, the sheet alone (switched off), or one (zoomed, or no room for more). */
  function layout() {
    panes.classList.toggle('is-plain', !formOn);
    panes.classList.toggle('is-zoomed', zoomed && formOn);
    panes.dataset.tab = tab;
    panes.classList.toggle('is-vim', vimOn);
    vimMark.hidden = !vimOn;
    vimMark.textContent = vimPending ? `VIM ${vimPending}` : 'VIM';
    for (const b of tabs.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }
  function show(name) { tab = name; prefs?.set('sheetTab', tab); layout(); }
  /** Go to a pane: it is shown (where only one is), and typing goes to it. */
  function focusPane(name) {
    show(name);
    if (name === 'form') (formBody.querySelector('input') ?? panes.querySelector('[data-pane="form"]')).focus?.();
    else if (name === 'sheet') scroll.focus({ preventScroll: true });
    else if (name === 'term') cmdInput.focus();
  }
  const paneInUse = () => (cmd.contains(doc.activeElement) ? 'term' : doc.activeElement?.closest?.('[data-pane]')?.dataset.pane ?? tab);
  function zoom(name = null) {
    const target = name ?? paneInUse();
    zoomed = !(zoomed && tab === target);
    show(target);
    return zoomed ? `${PANE_TITLES[target]} has the whole space. zoom puts it back.` : 'All four panes.';
  }

  // ---- the terminal ----
  const history = [];
  let historyAt = 0;
  function line(text, cls = '') {
    log.append(el('div', { class: `sheet-log-line${cls ? ` ${cls}` : ''}`, text }));
    while (log.childElementCount > 300) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  /** A command, as typed or as the click that did the same. */
  const echo = (text) => { ran.push(text); if (ran.length > 500) ran.shift(); line(`> ${text}`, 'is-command'); tutorialView.refresh(); };
  /** What it did: { ok, text } or plain text. */
  const say = (result) => { if (!result) return; const r = typeof result === 'string' ? { ok: true, text: result } : result; if (r.text) line(r.text, r.ok ? '' : 'is-problem'); };
  const fieldColumns = () => (writable() && rowsNow().length ? formFields(current, rowsNow()[0]).map((x) => x.column) : []);
  const context = () => ({ sheets: list.map((s) => s.name), columns: fieldColumns() });

  function goSheet(name) {
    commit(null, { focus: false });
    current = name;
    prefs?.set('sheet', current);
    sel = { r: 1, c: 0 };
    render();
  }
  async function run(text) {
    const c = parseCommand(text, context());
    if (c.verb === 'none') return;
    echo(text.trim());
    history.push(text.trim());
    historyAt = history.length;
    if (c.error) { say({ ok: false, text: c.error }); return; }
    if (c.verb === 'help') { for (const [word, what] of COMMANDS) line(`${word.padEnd(30)} ${what}`); line('Tab finishes a word. Up and Down bring back earlier commands. Escape goes to the sheet.'); return; }
    if (c.verb === 'sheets') { say(list.map((s) => s.name).join('  ')); return; }
    if (c.verb === 'go') { goSheet(c.sheet); say(`${c.sheet}: ${Math.max(0, rowsNow().length - 1)} row${rowsNow().length === 2 ? '' : 's'}.`); return; }
    if (c.verb === 'focus') { focusPane(c.pane); return; }
    if (c.verb === 'zoom') { say(zoom(c.pane ?? (paneInUse() === 'term' ? 'sheet' : paneInUse()))); return; }
    if (c.verb === 'tutorial') { if (c.on && !formOn) { say({ ok: false, text: 'Tick "Form, preview and terminal" first.' }); return; } say(c.on ? tutorialView.open() : tutorialView.close()); return; }
    if (c.verb === 'next') { say(tutorialView.next()); return; }
    if (c.verb === 'back') { say(tutorialView.back()); return; }
    if (c.verb === 'lesson') { say(tutorialView.lesson(c.number)); return; }
    if (c.verb === 'vim') {
      if (c.on !== null) { vimOn = c.on; vimPending = ''; prefs?.set('sheetVim', vimOn); layout(); }
      say(vimOn ? 'Vim keys are on in the sheet. vim off switches them off.' : 'Vim keys are off. vim on switches them on.');
      if (c.on !== false) for (const [k, what] of VIM_KEYS) line(`${k.padEnd(12)} ${what}`);
      if (c.on) focusPane('sheet');
      return;
    }
    if (c.verb === 'find') { lastFind = c.text; say(find(false)); if (vimOn) focusPane('sheet'); return; }
    if (c.verb === 'undo') { if (!undo.length) { say({ ok: false, text: 'There is nothing to take back.' }); return; } undoLast(); say('Taken back.'); return; }
    if (c.verb === 'discard') { if (!drafts.has(current)) { say({ ok: false, text: `${current} has no edits.` }); return; } discard(); say(`${current}: edits dropped.`); return; }
    if (c.verb === 'apply') {
      if (!pendingCount()) { say({ ok: false, text: 'There are no edits to apply.' }); return; }
      await check();
      say(dialog.open ? 'The changes are listed: Apply or Cancel.' : { ok: !problems.length, text: alert.textContent || status.dataset.done || '' });
      return;
    }
    if (form.hidden) { say({ ok: false, text: `${current ?? 'This sheet'} has no form: its rows are changed in the grid.` }); return; }
    if (c.verb === 'clear') { renderForm(true); say('The form is empty.'); return; }
    if (c.verb === 'set') { fillForm(c.values); say(`Set ${Object.keys(c.values).join(', ')}.`); return; }
    if (c.verb === 'add') { if (Object.keys(c.values).length) { renderForm(true); fillForm(c.values); } say(addFromForm({ focus: false })); }
  }
  /** Go to the next cell holding what was last searched for. */
  function find(back) {
    if (!lastFind) return { ok: false, text: 'Nothing has been searched for: /TEXT or find TEXT.' };
    const at = findCell(rowsNow().map((r) => r.map(cellText)), sel, lastFind, back);
    if (!at) return { ok: false, text: `"${lastFind}" is not in ${current}.` };
    moveTo(at.r, at.c);
    return `"${lastFind}": row ${at.r + 1}, ${cellText(rowsNow()[0][at.c])}.`;
  }
  /** One vim key in the grid. True when it was taken. */
  function vim(e) {
    const got = vimKey(vimPending, e.key);
    const was = vimPending;
    vimPending = got.pending;
    if (was !== vimPending) layout();
    const a = got.action;
    if (!a) return got.ours;
    const rows = rowsNow();
    if (a.do === 'move') moveTo(sel.r + a.by[0], sel.c + a.by[1]);
    else if (a.do === 'rowStart') moveTo(sel.r, 0);
    else if (a.do === 'rowEnd') moveTo(sel.r, (rows[0]?.length ?? 1) - 1);
    else if (a.do === 'row') moveTo(a.row === 'last' ? Math.max(1, rows.length - 1) : a.row, sel.c);
    else if (a.do === 'edit') startEdit(a.empty ? '' : null, { select: false });
    else if (a.do === 'clear') edit((r) => setCell(r, sel.r, sel.c, ''));
    else if (a.do === 'deleteRow') { if (!deleteButton.disabled) deleteButton.click(); }
    else if (a.do === 'addRow') { if (writable()) { const at = Math.min(sel.r + a.by, rows.length); edit((r) => insertRow(r, at), { r: at, c: sel.c }); } }
    else if (a.do === 'undo') { echo('undo'); undoLast(); }
    else if (a.do === 'search') { focusPane('term'); cmdInput.value = '/'; }
    else if (a.do === 'next') say(find(a.back));
    else if (a.do === 'command') focusPane('term');
    return true;
  }
  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && cmdInput.value.trim()) {
      e.preventDefault();
      const sheetsNow = edited();
      const done = completeCommand(cmdInput.value, { ...context(), choicesFor: (column) => columnChoices(current, column, sheetsNow, null) });
      cmdInput.value = done.text;
      if (done.options.length) line(done.options.join('  '), 'is-options');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!history.length) return;
      e.preventDefault();
      historyAt = Math.max(0, Math.min(history.length, historyAt + (e.key === 'ArrowUp' ? -1 : 1)));
      cmdInput.value = history[historyAt] ?? '';
    } else if (e.key === 'Escape') { e.preventDefault(); focusPane('sheet'); }
  });
  root.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || !formOn) return;
    const to = { 1: 'form', 2: 'sheet', 3: 'term' }[e.key];
    if (to) { e.preventDefault(); e.stopPropagation(); focusPane(to); } else if (e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); zoom(); }
  });

  // ---- the dialog: what the edits change ----
  const dialogNote = el('p', { class: 'hint', dataset: { sheetDialogNote: '' } });
  const dialogTable = el('table', { class: 'change-table', dataset: { sheetChanges: '' } });
  const dialog = el('dialog', { class: 'update-dialog', attrs: { 'aria-label': 'Apply sheet edits' } },
    el('div', { class: 'stack' }, el('h3', { class: 'subheading', text: 'Apply these edits' }), dialogNote, dialogTable,
      el('div', { class: 'actions' },
        button('Apply', () => apply(), { class: 'primary', dataset: { sheetApplyGo: '' } }),
        button('Cancel', () => { pendingPlan = null; dialog.close(); }))));
  doc.body.append(dialog);

  const sheetNamed = (name) => list.find((s) => s.name === name) ?? null;
  const sheet = () => sheetNamed(current);
  const rowsNow = () => drafts.get(current)?.rows ?? sheet()?.rows ?? [];
  const writable = () => Boolean(sheet()) && !sheet().readOnly;
  const pendingCount = () => [...drafts.entries()].reduce((n, [name, d]) => n + cellsChanged(sheetNamed(name)?.rows ?? d.base, d.rows), 0);

  /** The written row a shown row came from: by its id where the sheet has one (rows move when one is added), else by place. */
  function writtenRows() {
    const written = sheet()?.rows ?? [];
    const idAt = (written[0] ?? []).findIndex((h) => cellText(h).toLowerCase() === 'id');
    if (idAt < 0) return (r) => written[r] ?? [];
    const byId = new Map(written.slice(1).filter((row) => cellText(row[idAt])).map((row) => [cellText(row[idAt]), row]));
    return (r, row) => byId.get(cellText(row?.[idAt])) ?? [];
  }

  // ---- drawing ----
  function renderBar() {
    const edited = (name) => drafts.has(name) && !same(sheetNamed(name)?.rows ?? [], drafts.get(name).rows);
    select.replaceChildren(...list.map((s) => el('option', { attrs: { value: s.name }, text: `${edited(s.name) ? '● ' : ''}${s.name}` })));
    if (current) select.value = current;
    const n = pendingCount();
    const sheets = list.filter((s) => edited(s.name)).length;
    status.textContent = n ? `${n} cell${n === 1 ? '' : 's'} changed in ${sheets} sheet${sheets === 1 ? '' : 's'}: not applied yet.` : status.dataset.done ?? '';
    if (n) delete status.dataset.done;
    applyButton.disabled = !n;
    discardButton.disabled = !drafts.has(current);
    undoButton.disabled = !undo.length;
    addButton.disabled = !writable();
    deleteButton.disabled = !writable() || sel.r < 1 || sel.r >= rowsNow().length;
    moveButtons();
    note.textContent = sheet()?.readOnly ? `${current} is to read: its rows are edited in the app.` : '';
    problemList.replaceChildren(...problems.slice(0, 30).map((p) => el('li', {}, el('button', { class: 'link', attrs: { type: 'button' }, text: problemText(p), on: { click: () => goTo(p) } }))),
      ...(problems.length > 30 ? [el('li', { text: `… and ${problems.length - 30} more` })] : []));
  }

  /** Draw the form for the shown sheet (again only when the sheet or its columns changed, so typing is kept). */
  function renderForm(clear = false) {
    const rows = rowsNow();
    form.hidden = !formOn || !writable() || !rows.length || lower(current) === 'config'; // settings are changed in their rows, not added
    formNone.textContent = form.hidden && current ? `${current} has no form: ${sheet()?.readOnly ? 'it is to read' : 'its rows are changed in the grid'}.` : '';
    if (form.hidden) { formFor = null; previewSoon(); return; }
    const key = `${current}\n${rows[0].map((h) => cellText(h)).join('\t')}`;
    if (key === formFor && !clear) return;
    formFor = key;
    formSay.textContent = '';
    const sheetsNow = edited();
    const lists = [];
    formBody.replaceChildren(...formFields(current, rows[0]).map((x, i) => {
      const id = `sheet-form-${i}`;
      const input = el('input', { attrs: { type: 'text', id, name: x.column, autocomplete: 'off', spellcheck: 'false', ...(x.needed ? { 'aria-required': 'true' } : {}), 'aria-describedby': `${id}-what ${id}-problem` }, dataset: { formField: x.column } });
      const offered = lower(current) === 'config' ? null : columnChoices(current, x.column, sheetsNow, null);
      if (offered?.length) { lists.push(el('datalist', { attrs: { id: `${id}-list` } }, ...offered.map((value) => el('option', { attrs: { value } })))); input.setAttribute('list', `${id}-list`); }
      return el('tr', { dataset: { formRow: x.column } },
        el('td', { class: 'sheet-form-field' }, el('div', {}, el('label', { attrs: { for: id }, text: `${x.title}${x.needed ? ' *' : ''}` }), input, el('p', { class: 'alert', attrs: { id: `${id}-problem` }, dataset: { formProblem: x.column } }))),
        el('td', { class: 'sheet-form-example' }, x.example ? el('button', { class: 'link', attrs: { type: 'button', title: 'Put this example in the box' }, text: x.example, on: { click: () => { input.value = x.example; input.focus(); previewSoon(); } } }) : null),
        el('td', { class: 'sheet-form-what', attrs: { id: `${id}-what` } }, el('span', { text: x.what }), el('span', { class: 'sheet-form-takes', text: x.takes })));
    }));
    formLists.replaceChildren(...lists);
    previewSoon();
  }
  /** A box typed in again: its mistake is no longer what it says. */
  const clearProblem = (input) => { const p = formBody.querySelector(`[data-form-problem="${CSS.escape(input.dataset.formField)}"]`); if (p) p.textContent = ''; };
  const formInputs = () => [...formBody.querySelectorAll('input[data-form-field]')];
  const formValues = () => Object.fromEntries(formInputs().map((i) => [i.dataset.formField, i.value]));
  /** Put text in the form's boxes (a command's COLUMN=TEXT). */
  function fillForm(values) {
    for (const i of formInputs()) { const k = Object.keys(values).find((c) => lower(c) === lower(i.dataset.formField)); if (k) { i.value = values[k]; clearProblem(i); } }
    previewSoon();
  }
  /** D128: draw the row being typed; with the form empty, the row the grid is on. */
  let previewTimer = 0;
  function previewSoon() {
    win.clearTimeout(previewTimer);
    previewTimer = win.setTimeout(() => {
      if (destroyed || !formOn) return;
      const rows = rowsNow();
      const head = rows[0] ?? [];
      const typed = form.hidden ? {} : formValues();
      const fromForm = Object.values(typed).some((v) => v.trim());
      const row = !fromForm && sel.r < rows.length ? rows[sel.r] : null;
      const values = fromForm ? typed : row ? Object.fromEntries(head.map((h, i) => [cellText(h), cellText(row[i])]).filter(([c]) => !lockedColumn(c))) : {};
      preview.show(previewOf(current ?? '', head, values, edited()), fromForm ? 'The row in the form' : `Row ${sel.r + 1} of ${current}`);
    }, 120);
  }
  /** Read the form as one more row of the sheet; add it if the sheet's own rules find nothing wrong with it. */
  function addFromForm({ focus = true } = {}) {
    commit(null, { focus: false });
    const rows = rowsNow();
    const inputs = formInputs();
    const values = formValues();
    for (const p of formBody.querySelectorAll('[data-form-problem]')) p.textContent = '';
    if (!inputs.some((i) => i.value.trim())) { formSay.textContent = 'Nothing is filled in yet.'; return { ok: false, text: formSay.textContent }; }
    const row = formRow(rows[0], values);
    const at = rows.length; // the new row's place; the sheet counts its heading as row 1
    const found = (session.planSheets(edited().map((s) => (s.name === current ? { ...s, rows: [...rows, row] } : s))).problems ?? [])
      .filter((p) => p.tab?.toLowerCase() === current.toLowerCase() && p.row === at + 1);
    if (found.length) {
      const general = [];
      for (const p of found) {
        const slot = [...formBody.querySelectorAll('[data-form-problem]')].find((x) => x.dataset.formProblem.toLowerCase() === (p.column ?? '').toLowerCase());
        if (slot) slot.textContent = p.reason; else general.push(p.reason);
      }
      formSay.textContent = `Not added: ${found.length} thing${found.length === 1 ? '' : 's'} to correct.${general.length ? ` ${general.join('; ')}` : ''}`;
      const first = found.map((p) => inputs.find((i) => i.dataset.formField.toLowerCase() === (p.column ?? '').toLowerCase())).find(Boolean);
      if (focus) first?.focus();
      return { ok: false, text: `Not added. ${found.map((p) => `${p.column ? `${p.column}: ` : ''}${p.reason}`).join('; ')}` };
    }
    edit((now) => [...now, row], { r: at, c: 0 });
    renderForm(true);
    formSay.textContent = `Added as row ${at + 1} below. Check and apply puts it in the workbook.`;
    cellAt(at, 0)?.scrollIntoView?.({ block: 'nearest' });
    if (focus) formBody.querySelector('input')?.focus();
    return { ok: true, text: `Added as row ${at + 1} of ${current}.` };
  }

  function cellState(rows, written, r, c) {
    const head = cellText(rows[0][c]);
    const p = problems.find((x) => x.tab?.toLowerCase() === current?.toLowerCase() && x.row === r + 1 && (!x.column || x.column.toLowerCase() === head.toLowerCase()));
    const changed = r < rows.length && cellText(rows[r][c]) !== cellText(written(r, rows[r])[c]);
    return { p, changed };
  }
  function paintCell(td, rows, written, r, c) {
    const { p, changed } = cellState(rows, written, r, c);
    td.textContent = r < rows.length ? cellText(rows[r][c]) : '';
    td.className = [lockedColumn(rows[0][c]) || !writable() ? 'is-locked' : '', changed ? 'is-changed' : '', p ? 'is-problem' : '', sel.r === r && sel.c === c ? 'is-selected' : ''].filter(Boolean).join(' ');
    if (p) td.title = p.reason; else td.removeAttribute('title');
    td.setAttribute('aria-selected', String(sel.r === r && sel.c === c));
  }
  function moveButtons() {
    const n = rowsNow().length;
    upButton.disabled = !writable() || sel.r <= 1 || sel.r >= n;
    downButton.disabled = !writable() || sel.r >= n - 1;
  }
  const cellAt = (r, c) => table.querySelector(`td[data-r="${r}"][data-c="${c}"]`);

  function render() {
    editor = null;
    if (!sheetNamed(current)) current = list[0]?.name ?? null;
    layout();
    renderBar();
    renderForm();
    tutorialView.refresh();
    const rows = rowsNow();
    if (!rows.length) { table.replaceChildren(); return; }
    const written = writtenRows();
    const width = rows[0].length;
    sel = { r: Math.max(1, Math.min(sel.r, rows.length)), c: Math.max(0, Math.min(sel.c, width - 1)) };
    const body = [];
    for (let r = 1; r <= rows.length; r += 1) { // one row past the last: type there to add a row
      if (r === rows.length && !writable()) break;
      const tr = el('tr', { attrs: { role: 'row' } }, el('th', { attrs: { scope: 'row' }, class: 'sheet-row-number', text: r < rows.length ? String(r + 1) : '+' }));
      for (let c = 0; c < width; c += 1) {
        const td = el('td', { attrs: { role: 'gridcell', id: `sheet-cell-${r}-${c}` }, dataset: { r: String(r), c: String(c) } });
        paintCell(td, rows, written, r, c);
        tr.append(td);
      }
      body.push(tr);
    }
    table.replaceChildren(
      el('thead', {}, el('tr', { attrs: { role: 'row' } }, el('th', { class: 'sheet-row-number', text: '1' }), ...rows[0].map((h) => el('th', { attrs: { scope: 'col', role: 'columnheader' }, class: lockedColumn(h) ? 'is-locked' : '', text: cellText(h) })))),
      el('tbody', {}, ...body));
    scroll.setAttribute('aria-activedescendant', `sheet-cell-${sel.r}-${sel.c}`);
  }

  function moveTo(r, c, { reveal = true } = {}) {
    const rows = rowsNow();
    if (!rows.length) return;
    const last = writable() ? rows.length : rows.length - 1;
    const next = { r: Math.max(1, Math.min(r, last)), c: Math.max(0, Math.min(c, rows[0].length - 1)) };
    const written = writtenRows();
    const was = cellAt(sel.r, sel.c);
    sel = next;
    if (was) paintCell(was, rows, written, Number(was.dataset.r), Number(was.dataset.c));
    const td = cellAt(sel.r, sel.c);
    if (td) { paintCell(td, rows, written, sel.r, sel.c); if (reveal) td.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
    scroll.setAttribute('aria-activedescendant', `sheet-cell-${sel.r}-${sel.c}`);
    deleteButton.disabled = !writable() || sel.r >= rows.length;
    moveButtons();
    previewSoon();
  }

  // ---- editing ----
  /** Change the shown sheet's rows (kept as a draft until applied); `then`: the cell to go to. */
  function edit(change, then = null) {
    if (!writable()) return;
    const before = drafts.get(current) ?? null;
    const rows = rowsNow();
    const next = change(rows);
    if (next === rows) { if (then) moveTo(then.r, then.c); return; }
    undo.push({ name: current, draft: before });
    if (undo.length > 200) undo.shift();
    drafts.set(current, { base: before?.base ?? sheet().rows, rows: next });
    if (same(sheet().rows, next)) drafts.delete(current); // typed back to what it was
    problems = problems.filter((p) => p.tab?.toLowerCase() !== current.toLowerCase()); // they are checked again in a moment, and on apply
    alert.textContent = '';
    if (then) sel = then;
    render();
    checkSoon();
  }
  /** The sheets as the grid shows them: drafts in place of what is written. */
  const edited = () => all.map((s) => (drafts.has(s.name) ? { ...s, rows: drafts.get(s.name).rows } : s));
  /** D118: the edits are read as you go (the rules Check and apply uses), so a mistake is marked in its cell at once. */
  function checkSoon() {
    win.clearTimeout(checkTimer);
    checkTimer = win.setTimeout(() => {
      if (destroyed || dialog.open) return;
      const found = pendingCount() ? session.planSheets(edited()).problems ?? [] : [];
      if (!found.length && !problems.length) return;
      problems = found;
      alert.textContent = found.length ? `${found.length} thing${found.length === 1 ? '' : 's'} to correct before these edits can be applied:` : '';
      if (!editor) render(); else renderBar();
    }, 350);
  }
  function undoLast() {
    const last = undo.pop();
    if (!last) return;
    if (last.draft) drafts.set(last.name, last.draft); else drafts.delete(last.name);
    current = last.name;
    render();
  }
  function discard() {
    if (!drafts.has(current)) return;
    undo.push({ name: current, draft: drafts.get(current) });
    drafts.delete(current);
    problems = problems.filter((p) => p.tab?.toLowerCase() !== current.toLowerCase());
    render();
  }

  function startEdit(text = null, { select = true } = {}) {
    const rows = rowsNow();
    const td = cellAt(sel.r, sel.c);
    if (!td || !writable() || lockedColumn(rows[0][sel.c]) || editor) return;
    const input = el('input', { class: 'sheet-editor', attrs: { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': `${cellText(rows[0][sel.c])}, row ${sel.r + 1}` } });
    input.value = text ?? td.textContent;
    const offered = columnChoices(current, cellText(rows[0][sel.c]), edited(), rows[sel.r] ?? null);
    choices.replaceChildren(...(offered ?? []).map((value) => el('option', { attrs: { value } })));
    if (offered) input.setAttribute('list', choices.id);
    editor = { input, r: sel.r, c: sel.c };
    td.replaceChildren(input);
    input.focus();
    if (text === null && select) input.select();
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commit({ r: sel.r + 1, c: sel.c }); } else if (e.key === 'Tab') { e.preventDefault(); commit({ r: sel.r, c: sel.c + (e.shiftKey ? -1 : 1) }); } else if (e.key === 'Escape') { e.preventDefault(); if (vimOn) commit(); else { editor = null; render(); scroll.focus({ preventScroll: true }); } }
    });
    input.addEventListener('paste', (e) => e.stopPropagation());
    input.addEventListener('copy', (e) => e.stopPropagation());
    input.addEventListener('blur', () => { if (editor?.input === input) commit(null, { focus: false }); });
  }
  /** Put the open editor's text in its cell. */
  function commit(then = null, { focus = true } = {}) {
    if (!editor) return;
    const { input, r, c } = editor;
    editor = null;
    const before = rowsNow();
    edit((rows) => setCell(rows, r, c, input.value), then);
    if (rowsNow() === before) render(); // nothing changed: put the cell's text back, and go on
    if (focus) scroll.focus({ preventScroll: true });
  }

  scroll.addEventListener('mousedown', (e) => {
    const td = e.target.closest?.('td[data-r]');
    if (!td || e.target.closest('input')) return;
    commit(null, { focus: false });
    moveTo(Number(td.dataset.r), Number(td.dataset.c), { reveal: false });
  });
  scroll.addEventListener('dblclick', (e) => { if (e.target.closest?.('td[data-r]')) startEdit(); });
  scroll.addEventListener('keydown', (e) => {
    if (editor) return;
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] ?? (e.key === 'Tab' ? [0, e.shiftKey ? -1 : 1] : null);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undoLast(); return; }
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowUp' ? -1 : 1); return; }
    if (mod || e.altKey) return; // copy, paste, save: theirs
    if (vimOn && formOn && vim(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (step) {
      const rows = rowsNow();
      if (e.key === 'Tab' && ((step[1] < 0 && sel.c === 0) || (step[1] > 0 && sel.c === (rows[0]?.length ?? 1) - 1))) return; // Tab leaves the grid at its edges
      e.preventDefault(); e.stopPropagation(); moveTo(sel.r + step[0], sel.c + step[1]);
    } else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); e.stopPropagation(); startEdit(); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); edit((rows) => setCell(rows, sel.r, sel.c, '')); } else if (e.key === 'Escape') e.stopPropagation();
    else if (e.key === ':' && formOn) { e.preventDefault(); e.stopPropagation(); focusPane('term'); }
    else if (e.key.length === 1) { e.preventDefault(); e.stopPropagation(); startEdit(e.key); }
  });
  scroll.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text || !writable()) return;
    e.preventDefault();
    edit((rows) => pasteCells(rows, sel.r, sel.c, text));
  });
  scroll.addEventListener('copy', (e) => {
    const rows = rowsNow();
    if (sel.r >= rows.length) return;
    e.clipboardData?.setData('text/plain', cellText(rows[sel.r][sel.c]));
    e.preventDefault();
  });

  function goTo(p) {
    const target = list.find((s) => s.name.toLowerCase() === (p.tab ?? '').toLowerCase());
    if (!target) return;
    commit(null, { focus: false });
    current = target.name;
    const rows = rowsNow();
    const c = (rows[0] ?? []).findIndex((h) => cellText(h).toLowerCase() === (p.column ?? '').toLowerCase());
    sel = { r: Math.max(1, (p.row || 2) - 1), c: Math.max(0, c) };
    render();
    cellAt(sel.r, sel.c)?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    scroll.focus({ preventScroll: true });
  }

  // ---- checking and applying ----
  async function check() {
    commit(null, { focus: false });
    const got = await session.sheets();
    if (destroyed) return;
    if (!got.ok) { alert.textContent = `Could not read the workbook: ${got.reason}`; return; }
    take(got.sheets);
    const changedSince = [...drafts.entries()].filter(([name, d]) => sheetNamed(name) && !same(sheetNamed(name).rows, d.base)).map(([name]) => name);
    win.clearTimeout(checkTimer);
    const r = session.planSheets(edited());
    if (r.problems) {
      problems = r.problems;
      alert.textContent = `Nothing has changed. ${problems.length} thing${problems.length === 1 ? '' : 's'} to correct first:`;
      render();
      return;
    }
    problems = [];
    if (!editCount(r.preview)) { drafts.clear(); undo.length = 0; status.dataset.done = 'These edits change nothing: the sheets are as they were.'; render(); return; }
    pendingPlan = r.plan;
    dialogNote.textContent = `${changedSince.length ? `${changedSince.join(', ')} changed in the app since you began editing here: applying keeps ${changedSince.length === 1 ? 'that sheet' : 'those sheets'} as shown in the grid. ` : ''}Edited: ${r.preview.edited.join(', ')}. Check these changes before they are applied:`;
    dialogTable.replaceChildren(...changeRows(r.preview));
    render();
    dialog.showModal();
  }

  async function apply() {
    const plan = pendingPlan;
    pendingPlan = null;
    dialog.close();
    if (!plan) return;
    const result = await session.applySheets(plan);
    if (destroyed) return;
    drafts.clear();
    undo.length = 0;
    problems = [];
    alert.textContent = result.problems.length ? `Some edits were not applied: ${result.problems.slice(0, 5).map(problemText).join('; ')}${result.problems.length > 5 ? '; …' : ''}` : '';
    status.dataset.done = result.applied.length ? `Applied: ${result.applied.slice(0, 6).join(', ')}${result.applied.length > 6 ? ', …' : ''}. Save the workbook to keep it (Ctrl+S).` : '';
    await load();
  }

  function take(sheets) {
    all = sheets;
    list = editableSheets(sheets);
    for (const name of [...drafts.keys()]) if (!sheetNamed(name)) drafts.delete(name); // its sheet is gone (a COA deleted in the app)
  }
  async function load() {
    const got = await session.sheets();
    if (destroyed) return;
    if (!got.ok) { alert.textContent = `Could not read the workbook: ${got.reason}`; return; }
    take(got.sheets);
    if (!editor) render();
  }

  const visible = () => root.offsetParent !== null;
  const offEvents = client.subscribe('*', () => { // the app's own changes show here once they settle
    win.clearTimeout(reloadTimer);
    reloadTimer = win.setTimeout(() => { if (!destroyed && visible() && !editor && !dialog.open) load(); }, 300);
  });
  const onUnload = (e) => { if (pendingCount()) { e.preventDefault(); e.returnValue = ''; } };
  win.addEventListener('beforeunload', onUnload);

  return {
    ready: load(),
    show: load,
    pending: pendingCount,
    tutorial: tutorialView,
    destroy() {
      tutorialView.destroy();
      destroyed = true;
      offEvents();
      win.clearTimeout(reloadTimer);
      win.clearTimeout(checkTimer);
      win.clearTimeout(previewTimer);
      win.removeEventListener('beforeunload', onUnload);
      dialog.remove();
    },
  };
}
