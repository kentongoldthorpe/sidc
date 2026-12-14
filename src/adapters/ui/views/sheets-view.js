// The Sheets workspace (D103): the open workbook's sheets as a grid to edit in the app, for where there
// is no spreadsheet program. The grid holds the rows a saved workbook would hold; edits are kept here
// until "Check and apply", which reads them exactly as an edited workbook is read (planWorkbook): every
// mistake named by sheet, row and column, every change listed before anything is applied.
//
// The entry form (D127) is the top half: a box for each column with an example and what it takes; a
// row that reads without a mistake is added to the grid below, which stays the place to edit.
//
// Four quadrants (D131): the form (top left) over the command line and its history (bottom left) -
// the form writes the command as it is filled, and a command typed fills the form - and beside them
// the picture of the row (top right) over the sheet (bottom right). The screens go round like
// desktops: 1 all four, 2 the input side, 3 the data side, 4 command line, 5 form, 6 sheet, 7 the map.
// Alt+] next, Alt+[ back, Alt+1 to Alt+7 by number; F6 goes to the next pane. The actions are menus
// in the bar. The command line reads words cut short, completes on Tab, and lists what can come
// next on "?", as a router's does.
//
// Keys: arrows move; Enter or F2 (or typing) edits; Enter then goes down, Tab right; Escape gives up the
// edit; Delete empties the cell; Alt+Up and Alt+Down move the row; Ctrl+Z takes back the last edit; copy and paste work with a spreadsheet's
// blocks (tabs between cells, lines between rows).
import { el } from './dom.js';
import { cellText } from '../../files/workbook.js';
import { editableSheets, lockedColumn, setCell, insertRow, deleteRow, moveRow, pasteCells, cellsChanged, findRow, sheetChanges, rowsAsText } from '../../files/sheet-edits.js';
import { editCount, changeRows } from './plan-preview.js';
import { columnChoices } from '../../files/sheet-choices.js';
import { formFields, formRow } from '../../files/sheet-form.js';
import { previewOf } from '../../files/sheet-preview.js';
import { weatherDays, forecastFromSheets } from '../../files/weather-picture.js';
import { sheetGroups } from '../../files/sheet-groups.js';
import { readDate } from '../../files/weather-csv.js';
import { parseCommand, commandFor, completeCommand, whatNext, viewAfter, viewOfPane, COMMANDS, PANES, VIEWS, VIEW_NAMES } from '../../files/sheet-command.js';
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
export function mountSheetsView({ client, session, root, prefs = null, win = root.ownerDocument.defaultView, tutorial = null, tutorialProblem = null, visuals = [], onVisual = () => {}, tools = null, pictureOf = null, onView = () => {}, onDraft = () => {}, side = null, onPending = null }) {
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

  const select = el('select', { attrs: { name: 'sheet', 'aria-label': 'Sheet' }, on: { change: () => { const g = groups().find((x) => x.key === select.value); const name = g?.sheets.find((x) => x.name === lastOf.get(g.key))?.name ?? g?.sheets[0]?.name; if (name) { echo(`go ${name}`); goSheet(name); } } } });
  // D141: the drop-down lists the groups (a COA, a layer, a threat model, the weather); the Sheet quadrant has a tab per sheet of the group.
  const lastOf = new Map(); // group → the sheet of it last shown
  const groups = () => sheetGroups(list.map((x) => x.name));
  const sheetTabs = el('div', { class: 'folder-tabs', attrs: { role: 'tablist', 'aria-label': 'The sheets of this group' }, dataset: { sheetTabs: '' } });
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
  let formFor = null; // the sheet (and its columns) the form was drawn for
  const formBody = el('tbody', {});
  const formSay = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { sheetFormStatus: '' } });
  const formLists = el('div', { attrs: { hidden: true } });
  const form = el('form', { class: 'sheet-form', attrs: { 'aria-label': 'Add a row', novalidate: true }, dataset: { sheetForm: '' }, on: { submit: (e) => { e.preventDefault(); echo(commandFor(formValues())); say(addFromForm()); writeLine(); }, input: (e) => { if (e.target.dataset?.formField) clearProblem(e.target); writeLine(); previewSoon(); } } },
    el('div', { class: 'actions' },
      el('button', { class: 'primary', attrs: { type: 'submit' }, dataset: { sheetFormAdd: '' }, text: 'Add this row' }),
      el('button', { attrs: { type: 'button' }, dataset: { sheetFormClear: '' }, text: 'Clear', on: { click: () => { echo('clear'); renderForm(true); writeLine(); } } }),
      formSay),
    el('table', { class: 'sheet-form-table' },
      el('thead', {}, el('tr', {}, el('th', { attrs: { scope: 'col' }, text: 'Fill in' }), el('th', { attrs: { scope: 'col' }, text: 'Example' }), el('th', { attrs: { scope: 'col' }, text: 'What it is, and what it takes' }))),
      formBody),
    formLists);
  const scroll = el('div', { class: 'sheet-scroll', attrs: { tabindex: '0', role: 'grid', 'aria-label': 'Sheet cells' }, dataset: { sheetGrid: '' } }, table);
  // ---- the panes ----
  let view = VIEW_NAMES.includes(prefs?.get('sheetView', 'all')) ? prefs.get('sheetView', 'all') : 'all'; // the screen shown (D131)
  let vimOn = prefs?.get('sheetVim', false) ?? false; // vim keys in the grid: switched on and off in the terminal (D129)
  let vimPending = '';
  let lastFind = '';
  const PANE_TITLES = { form: 'Form', preview: 'Picture', sheet: 'Sheet', term: 'Command line' };
  const pane = (name, label, ...children) => el('section', { class: `sheet-pane sheet-pane-${name}`, attrs: { 'aria-label': label }, dataset: { pane: name } },
    el('div', { class: 'sheet-pane-head' }, el('span', { text: PANE_TITLES[name] })),
    ...children);
  const formNone = el('p', { class: 'hint', dataset: { sheetFormNone: '' } });
  const previewHost = el('div', { class: 'sheet-preview', dataset: { sheetPreview: '' } });
  const preview = mountSheetPreview(previewHost, { client });
  const log = el('div', { class: 'sheet-log', attrs: { role: 'log', 'aria-label': 'Commands and what they did', tabindex: '0' }, dataset: { sheetLog: '' } });
  const cmdInput = el('input', { attrs: { type: 'text', name: 'sheet-command', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Command', placeholder: 'help' } });
  const vimMark = el('span', { class: 'sheet-vim-mark', attrs: { title: 'Vim keys are on in the sheet. vim off switches them off.' }, dataset: { sheetVim: '' }, text: 'VIM' });
  const cmd = el('form', { class: 'sheet-cmd', attrs: { 'aria-label': 'Command line', novalidate: true }, dataset: { sheetCmd: '' }, on: { submit: (e) => { e.preventDefault(); const text = cmdInput.value; cmdInput.value = ''; run(text); } } },
    el('span', { class: 'sheet-cmd-prompt', attrs: { 'aria-hidden': 'true' }, text: '>' }), cmdInput, vimMark);
  const linkNote = el('p', { class: 'hint sheet-link', text: 'The form writes this line as it is filled; a line typed here fills the form. Enter runs it. Tab finishes a word, ? lists what can come next.' });
  // The terminal fills its quadrant (D135): the line on top, what was done under it, one box; a click anywhere in it types.
  const term = el('div', { class: 'sheet-term', dataset: { sheetTerm: '' }, on: { click: (e) => { if (!e.target.closest('input, button, a') && !String(win.getSelection?.() ?? '')) cmdInput.focus(); } } }, cmd, log);
  // The Picture quadrant's visuals (D136): the row's picture, or one of the app's own (the map, the threat
  // template, the weather board), each a folder tab; the whole quadrant expands to the screen and back.
  let visual = 'row';
  const visualHost = el('div', { class: 'sheet-visual', dataset: { sheetVisual: '' }, attrs: { hidden: true } });
  for (const element of new Set(visuals.map((v) => v.element))) visualHost.append(element);
  const tab = (name, label, title) => el('button', { class: 'folder-tab', attrs: { type: 'button', role: 'tab', 'aria-selected': String(name === 'row'), title }, dataset: { visual: name }, text: label, on: { click: () => { echo(`visual ${name}`); say(pickVisual(name)); } } });
  const visualTabs = el('div', { class: 'folder-tabs', attrs: { role: 'tablist', 'aria-label': 'What the picture shows' }, dataset: { visualTabs: '' } },
    tab('row', 'Row', 'The row being typed, drawn'), ...visuals.map((v) => tab(v.name, v.label, v.title ?? v.label)));
  const expandButton = el('button', { class: 'folder-tab pane-expand', attrs: { type: 'button', title: 'Expand the picture to the whole screen, and back (Alt+7, Alt+1)', 'aria-pressed': 'false' }, dataset: { expandPicture: '' }, text: '⤢ Expand',
    on: { click: () => { const to = view === 'picture' ? 'all' : 'picture'; echo(`view ${to}`); say(setView(to)); } } });
  function showVisual(name) {
    visual = name === 'row' || visuals.some((v) => v.name === name) ? name : 'row';
    const pane = visualHost.closest('.sheet-pane');
    if (pane) pane.dataset.visual = visual;
    previewHost.hidden = visual !== 'row';
    visualHost.hidden = visual === 'row';
    for (const b of visualTabs.children) b.setAttribute('aria-selected', String(b.dataset.visual === visual));
  }
  // D141: with pictureOf, the picture is the one the sheet shown draws; there are no tabs to pick another.
  let pictured = null;
  function syncPicture(force = false) {
    if (!pictureOf || !current || !list.length) return; // not before the sheets are read (a sheet remembered from last time is known at once)
    const first = pictured === null;
    if (view === 'picture' && !first) return; // expanded: the picture stays as it is
    if (first) onView(view); // started on a screen remembered from last time
    let v = pictureOf(current, tool);
    if (view === 'picture' && v === 'row' && visuals.some((x) => x.name === 'map')) v = 'map'; // the picture alone is, first of all, the map
    if (!force && pictured === current && v === visual) return;
    pictured = current;
    showVisual(v);
    onVisual(v, current, edited());
  }
  function pickVisual(name) {
    if (name !== 'row' && !visuals.some((v) => v.name === name)) return { ok: false, text: `visual takes: row${visuals.map((v) => `, ${v.name}`).join('')}` };
    showVisual(name);
    onVisual(name);
    return { ok: true, text: name === 'row' ? 'The picture of the row.' : `${visuals.find((v) => v.name === name).label} in the picture. Its tools are tabs on the form quadrant; Expand gives it the whole screen.` };
  }
  // The Form quadrant's tools (D137): the form to add a row, or one of the app's tools for the visual shown
  // (import an order of battle, draft the terrain, get a forecast …), each a folder tab on the quadrant.
  let tool = 'row';
  const toolHost = el('div', { class: 'sheet-tool', dataset: { sheetTool: '' }, attrs: { hidden: true } });
  if (tools) toolHost.append(tools.element);
  const toolTabs = el('div', { class: 'folder-tabs', attrs: { role: 'tablist', 'aria-label': 'What the form quadrant shows' }, dataset: { toolTabs: '' } });
  const toolList = () => tools?.list(current) ?? []; // the tools follow the visual and the sheet shown (D138)
  function showTool(name) {
    tool = name !== 'row' && toolList().some((t) => t.name === name) ? name : 'row';
    toolHost.hidden = tool === 'row';
    const pane = toolHost.closest('.sheet-pane');
    if (pane) pane.dataset.tool = tool;
    syncPicture(); // a tool can bring its own picture (the slide of Export, D142)
    toolTabs.replaceChildren(...[{ name: 'row', label: 'Row', title: 'The form that adds a row to the sheet shown' }, ...toolList()].map((t) => el('button', { class: 'folder-tab', attrs: { type: 'button', role: 'tab', 'aria-selected': String(t.name === tool), title: t.title ?? t.label }, dataset: { tool: t.name }, text: t.label,
      on: { click: () => { echo(`tool ${t.name}`); say(pickTool(t.name)); } } })));
  }
  function pickTool(name) {
    if (name !== 'row' && !toolList().some((t) => t.name === name)) return { ok: false, text: `tool takes: row${toolList().map((t) => `, ${t.name}`).join('')}` };
    if (name !== 'row') tools.open(name);
    showTool(name);
    if (!shows('form')) setView('all');
    return { ok: true, text: name === 'row' ? 'The form to add a row.' : `${toolList().find((t) => t.name === name).label}, in the form quadrant.` };
  }
  const panes = el('div', { class: 'sheet-panes', dataset: { sheetPanes: '' } },
    pane('form', 'Entry form', form, formNone, toolHost),
    pane('preview', 'Picture', previewHost, visualHost),
    pane('term', 'Command line and what was done', term, linkNote),
    pane('sheet', 'Sheet',
      el('p', { class: 'hint', text: 'Click a cell and type. Enter goes down, Tab goes right; rows copied from a spreadsheet can be pasted. Nothing changes until Check and apply, which lists every change first.' }),
      alert, problemList, status, note, scroll));
  panes.querySelector('.sheet-pane-preview .sheet-pane-head').append(...(pictureOf ? [el('span', { class: 'folder-tabs' })] : [visualTabs]), expandButton);
  if (side) visualHost.append(el('div', { class: 'sheet-visual-side', dataset: { visualSide: '' } }, side));
  panes.querySelector('.sheet-pane-form .sheet-pane-head').append(toolTabs);
  panes.querySelector('.sheet-pane-sheet .sheet-pane-head').append(sheetTabs);
  showTool('row');
  // ---- the bar: the sheet, and the actions as menus (each says the command or key that does the same) ----
  const menus = [];
  const closeMenus = (except = null) => { for (const m of menus) if (m !== except) m.shut(); };
  function menu(label, key, items) {
    const list = el('div', { class: 'menu-list', attrs: { role: 'menu', hidden: true } }, ...items);
    const opener = el('button', { class: 'menu-opener', attrs: { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, dataset: { menu: key }, text: `${label} ▾` });
    const m = { shut() { list.hidden = true; opener.setAttribute('aria-expanded', 'false'); } };
    const enabled = () => [...list.querySelectorAll('button:not(:disabled)')];
    opener.addEventListener('click', () => { const open = list.hidden; closeMenus(); if (open) { list.hidden = false; opener.setAttribute('aria-expanded', 'true'); enabled()[0]?.focus(); } });
    list.addEventListener('click', (e) => { if (e.target.closest('button')) m.shut(); });
    const wrap = el('div', { class: 'menu', on: { keydown: (e) => {
      if (list.hidden) return;
      const all = enabled();
      const at = all.indexOf(doc.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); m.shut(); opener.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); }
    } } }, opener, list);
    menus.push(m);
    return wrap;
  }
  const item = (b, hint) => { b.setAttribute('role', 'menuitem'); b.classList.add('menu-item'); b.append(el('span', { class: 'menu-key', text: hint })); return b; };
  const viewItems = VIEWS.map((v, i) => item(button(`${i + 1}  ${{ all: 'All four', input: 'Input: form and command line', data: 'Data: picture and sheet', term: 'Command line', form: 'Form', sheet: 'Sheet', picture: 'Picture: the map or other visual, alone' }[v.name]}`, () => { echo(`view ${i + 1}`); say(setView(v.name)); }, { dataset: { view: v.name } }), `Alt+${i + 1}`));
  const viewName = el('span', { class: 'sheet-view-name', attrs: { title: 'The screen shown. Alt+] next, Alt+[ back.' }, dataset: { sheetViewName: '' } });
  const bar = el('div', { class: 'sheet-bar' }, el('label', { class: 'sheet-pick' }, el('span', { text: 'Sheet' }), select),
    menu('Row', 'row', [item(addButton, 'o in vim'), item(deleteButton, 'dd in vim'), item(upButton, 'Alt+Up'), item(downButton, 'Alt+Down')]),
    menu('Edit', 'edit', [item(undoButton, 'undo · Ctrl+Z'), item(discardButton, 'discard')]),
    menu('View', 'view', viewItems), viewName,
    applyButton);
  const onDocClick = (e) => { if (!e.target.closest?.('.menu')) closeMenus(); };
  doc.addEventListener('click', onDocClick);
  const tutorialHost = el('div', { class: 'tutorial-host' });
  root.replaceChildren(el('div', { class: 'sheet-board-inner' },
    bar, tutorialHost, panes, choices));
  const ran = []; // every command run, typed or clicked: the tutorial looks here
  const tutorialView = mountTutorial(tutorialHost, { tutorial, problem: tutorialProblem, prefs,
    state: () => ({ shown: current, sheets: edited(), applied: all, ran }),
    putCommand: (text) => { focusPane('term'); cmdInput.value = text; } });

  /** Which panes show: the screen's. */
  function layout() {
    panes.dataset.view = view;
    panes.classList.toggle('is-vim', vimOn);
    vimMark.hidden = !vimOn;
    vimMark.textContent = vimPending ? `VIM ${vimPending}` : 'VIM';
    viewName.textContent = `${VIEW_NAMES.indexOf(view) + 1} ${view}`;
    expandButton.setAttribute('aria-pressed', String(view === 'picture'));
    expandButton.textContent = view === 'picture' ? '⤡ Back to four' : '⤢ Expand';
    for (const b of viewItems) b.setAttribute('aria-current', String(b.dataset.view === view));
  }
  const shows = (name) => VIEWS.find((v) => v.name === view).panes.includes(name);
  /** Go to a screen. The map is the app's own Map: this view only asks for it. */
  function setView(name) {
    if (name === 'picture' && visual === 'row' && visuals.some((v) => v.name === 'map')) pickVisual('map'); // the picture alone is, first of all, the map
    const had = paneInUse();
    const wasPicture = view === 'picture';
    view = name;
    prefs?.set('sheetView', view);
    layout();
    onView(view);
    if (wasPicture && view !== 'picture') syncPicture(true);
    if (!shows(had)) focusPane(VIEWS.find((v) => v.name === view).panes[0], { keep: true });
    return { ok: true, text: `Screen ${VIEW_NAMES.indexOf(view) + 1}: ${view}.` };
  }
  /** Go to a pane: typing goes to it. A pane the screen does not show: all four are shown. */
  function focusPane(name, { keep = false } = {}) {
    if (!shows(name) && !keep) { view = 'all'; prefs?.set('sheetView', view); layout(); }
    if (name === 'form') (formBody.querySelector('input') ?? panes.querySelector('[data-pane="form"]')).focus?.();
    else if (name === 'sheet') scroll.focus({ preventScroll: true });
    else if (name === 'term') cmdInput.focus();
  }
  const paneInUse = () => doc.activeElement?.closest?.('[data-pane]')?.dataset.pane ?? VIEWS.find((v) => v.name === view).panes[0];

  // ---- the terminal ----
  const history = [];
  let historyAt = 0;
  // The newest is at the top, under the command line (as the form is above it): each command and
  // what it did are one entry.
  let entry = null;
  function newEntry() {
    entry = el('div', { class: 'sheet-log-entry' });
    log.prepend(entry);
    while (log.childElementCount > 150) log.lastElementChild.remove();
    log.scrollTop = 0;
  }
  function line(text, cls = '') {
    if (!entry) newEntry();
    entry.append(el('div', { class: `sheet-log-line${cls ? ` ${cls}` : ''}`, text }));
  }
  /** A command, as typed or as the click that did the same. */
  const echo = (text) => { ran.push(text); if (ran.length > 500) ran.shift(); newEntry(); line(`> ${text}`, 'is-command'); tutorialView.refresh(); };
  /** What it did: { ok, text } or plain text. */
  const say = (result) => { if (!result) return; const r = typeof result === 'string' ? { ok: true, text: result } : result; if (r.text) line(r.text, r.ok ? '' : 'is-problem'); };
  const fieldColumns = () => (writable() && rowsNow().length ? formFields(current, rowsNow()[0]).map((x) => x.column) : []);
  /** Where a sheet's rows are named: the first column a person fills in (label, name, gap …). */
  const keyAt = (name = current, rows = rowsNow()) => { const k = rows.length ? formFields(name, rows[0])[0]?.column : null; const i = k ? rows[0].findIndex((h) => lower(cellText(h)) === lower(k)) : -1; return i >= 0 ? i : 0; };
  const context = () => ({ sheets: list.map((s) => s.name), columns: fieldColumns(), rowNames: rowsNow().slice(1).map((r) => cellText(r[keyAt()])).filter(Boolean) });

  // ---- the form and the command line are one thing (D131) ----
  let lineFromForm = false; // the command line holds what the form wrote, not what was typed there
  /** The form as its command, written in the command line as the form is filled. */
  function writeLine() {
    if (doc.activeElement === cmdInput || (cmdInput.value && !lineFromForm)) return; // what is being typed there is theirs
    const values = form.hidden ? {} : formValues();
    const any = Object.values(values).some((v) => v.trim());
    cmdInput.value = any ? commandFor(values) : '';
    lineFromForm = any;
  }
  /** A line being typed, shown in the form's boxes: add fills them all (the rest empty), set only those named. */
  function readLine() {
    lineFromForm = false;
    if (form.hidden) return;
    const c = parseCommand(cmdInput.value, context());
    if (c.error || (c.verb !== 'add' && c.verb !== 'set') || c.row || !Object.keys(c.values).length) return; // set ROW … changes a row: the form is left alone
    if (c.verb === 'add') for (const i of formInputs()) i.value = '';
    fillForm(c.values);
  }
  cmdInput.addEventListener('input', readLine);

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
    if (c.verb === 'help') { for (const [word, what] of COMMANDS) line(`${word.padEnd(30)} ${what}`); line('Tab finishes a word; ? lists what can come next. Up and Down bring back earlier commands. Escape goes to the sheet. Alt+] and Alt+[ go through the screens, F6 through the panes.'); return; }
    if (c.verb === 'sheets') { say(list.map((s) => s.name).join('  ')); return; }
    if (c.verb === 'go') { goSheet(c.sheet); say(`${c.sheet}: ${Math.max(0, rowsNow().length - 1)} row${rowsNow().length === 2 ? '' : 's'}.`); return; }
    if (c.verb === 'focus') { focusPane(c.pane); return; }
    if (c.verb === 'visual') { say(pickVisual(c.name)); return; }
    if (c.verb === 'tool') { say(pickTool(c.name)); return; }
    if (c.verb === 'view') { say(setView(c.view ?? viewAfter(view, c.step))); return; }
    if (c.verb === 'tutorial') { say(c.on ? tutorialView.open() : tutorialView.close()); return; }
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
    if (c.verb === 'show' && c.what === 'sheet') {
      const lines = rowsAsText(rowsNow());
      if (lines.length < 2) { say(`${current}: no rows.`); return; }
      for (const text of lines) line(text);
      return;
    }
    if (c.verb === 'show' && c.what === 'row') {
      const rows = rowsNow();
      const found = findRow(rows, c.row, keyAt());
      if (found.error) { say({ ok: false, text: found.error }); return; }
      moveTo(found.r, sel.c);
      line(`${current}, row ${found.r + 1}`);
      rows[0].forEach((h, i) => { const value = cellText(rows[found.r][i]); if (value !== '' && !lockedColumn(h)) line(`  ${cellText(h).padEnd(22)} ${value}`); });
      return;
    }
    if (c.verb === 'show' && c.what === 'changes') {
      let count = 0;
      for (const [name, d] of drafts) {
        const changes = sheetChanges(sheetNamed(name)?.rows ?? d.base, d.rows, keyAt(name, d.rows));
        if (!changes.length) continue;
        line(name);
        for (const x of changes) {
          count += 1;
          const cells = x.cells.map((cell) => (x.action === 'change' ? `${cell.column} ${cell.from || '(empty)'} → ${cell.to || '(empty)'}` : `${cell.column} ${cell.to}`)).join('; ');
          line(x.action === 'remove' ? `  - ${x.name || '(no name)'}` : `  ${x.action === 'add' ? '+' : '~'} row ${x.row} ${x.name}${cells ? `: ${cells}` : ''}`);
        }
      }
      say(count ? `${count} row${count === 1 ? '' : 's'} added (+), changed (~) or deleted (-), not applied yet. apply puts them in the workbook; discard drops this sheet's.` : 'There are no edits waiting to be applied.');
      return;
    }
    if (c.verb === 'show' && c.what === 'problems') {
      const found = pendingCount() ? session.planSheets(edited()).problems ?? [] : [];
      if (!found.length) { say(pendingCount() ? 'Nothing to correct: the edits can be applied.' : 'There are no edits, so nothing to correct.'); return; }
      for (const p of found.slice(0, 40)) line(problemText(p), 'is-problem');
      if (found.length > 40) line(`… and ${found.length - 40} more`);
      return;
    }
    if (c.verb === 'no' || (c.verb === 'set' && c.row)) {
      if (!writable()) { say({ ok: false, text: `${current ?? 'This sheet'} is not changed here.` }); return; }
      commit(null, { focus: false });
      const rows = rowsNow();
      const found = findRow(rows, c.row, keyAt());
      if (found.error) { say({ ok: false, text: found.error }); return; }
      const name = cellText(rows[found.r][keyAt()]);
      const called = `row ${found.r + 1}${name ? ` (${name})` : ''}`;
      if (c.verb === 'no') {
        edit((now) => deleteRow(now, found.r), { r: Math.min(found.r, rows.length - 1), c: sel.c });
        say(`Deleted ${called} of ${current}. undo brings it back; apply takes it out of the workbook.`);
        return;
      }
      const at = Object.entries(c.values).map(([column, value]) => [rows[0].findIndex((h) => lower(cellText(h)) === lower(column)), value]);
      const before = rowsNow();
      edit((now) => at.reduce((next, [i, value]) => setCell(next, found.r, i, value), now), { r: found.r, c: at[0][0] });
      if (rowsNow() === before) { say(`${called} already reads so: nothing changed.`); return; }
      const wrong = (session.planSheets(edited()).problems ?? []).filter((p) => p.tab?.toLowerCase() === current.toLowerCase() && p.row === found.r + 1 && !p.whole);
      say(wrong.length ? { ok: false, text: `Changed ${called}, to correct before it can be applied: ${wrong.map((p) => `${p.column ? `${p.column}: ` : ''}${p.reason}`).join('; ')}` } : `Changed ${called}: ${Object.keys(c.values).join(', ')}.`);
      return;
    }
    if (form.hidden) { say({ ok: false, text: `${current ?? 'This sheet'} has no form: its rows are changed in the grid.` }); return; }
    if (c.verb === 'clear') { renderForm(true); say('The form is empty.'); return; }
    if (c.verb === 'set') { fillForm(c.values); say(`Set ${Object.keys(c.values).join(', ')}.`); return; }
    if (c.verb === 'add') {
      if (Object.keys(c.values).length) { renderForm(true); fillForm(c.values); }
      const done = addFromForm({ focus: false });
      say(done);
      if (!done.ok && !cmdInput.value) { cmdInput.value = commandFor(formValues()); lineFromForm = true; } // not added: the line is back, to correct here or in the form
    }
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
      if (done.options.length) { newEntry(); line(done.options.join('  '), 'is-options'); }
      readLine();
    } else if (e.key === '?') {
      const sheetsNow = edited();
      const next = whatNext(cmdInput.value, { ...context(), choicesFor: (column) => columnChoices(current, column, sheetsNow, null) });
      if (!next) return; // in a value: a ? is typed
      e.preventDefault();
      newEntry();
      line(`${cmdInput.value}?`, 'is-command');
      line(next.options.length ? `${next.what}: ${next.options.join('  ')}` : `${next.what}.`, 'is-options');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!history.length) return;
      e.preventDefault();
      historyAt = Math.max(0, Math.min(history.length, historyAt + (e.key === 'ArrowUp' ? -1 : 1)));
      cmdInput.value = history[historyAt] ?? '';
    } else if (e.key === 'Escape') { e.preventDefault(); focusPane('sheet'); }
  });
  // Screens and panes by key, wherever in the app the keys are pressed while Sheets is shown.
  const onKeys = (e) => {
    if (destroyed || root.offsetParent === null || dialog.open) return;
    if (e.key === 'F6') {
      const shown = ['form', 'term', 'sheet'].filter(shows); // down the input side, then the sheet
      if (!shown.length) return;
      e.preventDefault();
      focusPane(shown[(shown.indexOf(paneInUse()) + (e.shiftKey ? -1 : 1) + shown.length) % shown.length]);
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const to = e.key === ']' ? viewAfter(view, 1) : e.key === '[' ? viewAfter(view, -1) : /^[1-7]$/.test(e.key) ? VIEW_NAMES[Number(e.key) - 1] : null;
    if (!to) return;
    e.preventDefault();
    echo(`view ${VIEW_NAMES.indexOf(to) + 1}`);
    say(setView(to));
  };
  doc.addEventListener('keydown', onKeys);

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
    const all = groups();
    const mine = all.find((g) => g.sheets.some((x) => x.name === current));
    select.replaceChildren(...all.map((g) => el('option', { attrs: { value: g.key }, dataset: { sheets: g.sheets.map((x) => x.name).join('\n') }, text: `${g.sheets.some((x) => edited(x.name)) ? '● ' : ''}${g.label}` })));
    if (mine) { select.value = mine.key; lastOf.set(mine.key, current); }
    sheetTabs.replaceChildren(...(mine && mine.sheets.length > 1 ? mine.sheets : []).map((x) => el('button', { class: 'folder-tab', attrs: { type: 'button', role: 'tab', 'aria-selected': String(x.name === current), title: x.name }, dataset: { sheetTab: x.name }, text: `${edited(x.name) ? '● ' : ''}${x.label}`,
      on: { click: () => { echo(`go ${x.name}`); goSheet(x.name); } } })));
    const n = pendingCount();
    const sheets = list.filter((s) => edited(s.name)).length;
    status.textContent = n ? `${n} cell${n === 1 ? '' : 's'} changed in ${sheets} sheet${sheets === 1 ? '' : 's'}: not applied yet.` : status.dataset.done ?? '';
    if (n) delete status.dataset.done;
    applyButton.disabled = !n;
    onPending?.(n, problems.length);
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
    form.hidden = !writable() || !rows.length || lower(current) === 'config'; // settings are changed in their rows, not added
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
        el('td', { class: 'sheet-form-example' }, x.example ? el('button', { class: 'link', attrs: { type: 'button', title: 'Put this example in the box' }, text: x.example, on: { click: () => { input.value = x.example; input.focus(); writeLine(); previewSoon(); } } }) : null),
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
  /** The row being written in the form or the command line, shown in the sheet's "+" row before it is added (D140). */
  function paintDraft() {
    const rows = rowsNow();
    if (!rows.length || !writable()) return;
    const r = rows.length;
    const tr = cellAt(r, 0)?.parentElement;
    if (!tr || editor?.r === r) return;
    const values = form.hidden ? {} : formValues();
    const any = Object.values(values).some((v) => v.trim());
    const had = tr.classList.contains('is-draft');
    if (!any && !had) return;
    tr.classList.toggle('is-draft', any);
    if (any) tr.dataset.draftRow = ''; else delete tr.dataset.draftRow;
    const written = any ? null : writtenRows();
    rows[0].forEach((h, c) => {
      const td = cellAt(r, c);
      if (!td) return;
      if (!any) { paintCell(td, rows, written, r, c); return; }
      const key = Object.keys(values).find((k) => lower(k) === lower(cellText(h)));
      const text = key ? values[key].trim() : '';
      td.textContent = text;
      td.classList.toggle('is-draft-cell', Boolean(text));
    });
    if (any && !had) tr.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  function previewSoon() {
    paintDraft();
    win.clearTimeout(previewTimer);
    previewTimer = win.setTimeout(() => {
      if (destroyed) return;
      const rows = rowsNow();
      const head = rows[0] ?? [];
      const typed = form.hidden ? {} : formValues();
      const fromForm = Object.values(typed).some((v) => v.trim());
      const row = !fromForm && sel.r < rows.length ? rows[sel.r] : null;
      const values = fromForm ? typed : row ? Object.fromEntries(head.map((h, i) => [cellText(h), cellText(row[i])]).filter(([c]) => !lockedColumn(c))) : {};
      if (['forecast', 'light'].includes(lower(current))) { // D135: the forecast the row belongs to, a strip per day
        const forecast = forecastFromSheets(edited(), values.forecast ?? '');
        const days = forecast ? weatherDays(forecast, { temperatureUnit: prefs?.get('temperatureUnit', 'F') === 'C' ? 'C' : 'F' }) : [];
        if (days.length) { preview.weather(days, `${forecast.name}: ${days.length} day${days.length === 1 ? '' : 's'}`, values.date ? readDate(values.date) : null); return; }
      }
      const drawn = previewOf(current ?? '', head, values, edited());
      onDraft(fromForm ? { sheet: current, values, preview: drawn } : null, { sheet: current, values });
      preview.show(drawn, fromForm ? 'The row in the form' : `Row ${sel.r + 1} of ${current}`);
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
      .filter((p) => p.tab?.toLowerCase() === current.toLowerCase() && p.row === at + 1 && !p.whole);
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
    if (lineFromForm) { cmdInput.value = ''; lineFromForm = false; }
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
    showTool(tool);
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
    if (vimOn && vim(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (step) {
      const rows = rowsNow();
      if (e.key === 'Tab' && ((step[1] < 0 && sel.c === 0) || (step[1] > 0 && sel.c === (rows[0]?.length ?? 1) - 1))) return; // Tab leaves the grid at its edges
      e.preventDefault(); e.stopPropagation(); moveTo(sel.r + step[0], sel.c + step[1]);
    } else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); e.stopPropagation(); startEdit(); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); edit((rows) => setCell(rows, sel.r, sel.c, '')); } else if (e.key === 'Escape') e.stopPropagation();
    else if (e.key === ':') { e.preventDefault(); e.stopPropagation(); focusPane('term'); }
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
    await load(true);
  }

  function take(sheets) {
    all = sheets;
    list = editableSheets(sheets);
    for (const name of [...drafts.keys()]) if (!sheetNamed(name)) drafts.delete(name); // its sheet is gone (a COA deleted in the app)
  }
  let loaded = null; // the sheets as last read, as text
  async function load(force = false) {
    const got = await session.sheets();
    if (destroyed) return;
    if (!got.ok) { alert.textContent = `Could not read the workbook: ${got.reason}`; return; }
    const print = JSON.stringify(got.sheets.filter((x) => x.name !== 'README')); // the README carries the time
    if (!force && print === loaded) return; // nothing changed: the grid, form and picture stay as they are
    loaded = print;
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
    /** Show a sheet by its name, or by the start of it when it ends in "_" (D133: a step of the guide). False when there is none. */
    go(name) {
      const want = lower(name);
      const found = list.find((x) => lower(x.name) === want) ?? (want.endsWith('_') ? list.find((x) => lower(x.name).startsWith(want)) : null);
      if (!found) return false;
      echo(`go ${found.name}`);
      goSheet(found.name);
      showTool('row');
      if (!shows('sheet')) setView('all');
      return true;
    },
    /** The visual the Picture quadrant shows, set from outside (the guide, the tools): 'row' or a visual's name. */
    visual: (name) => showVisual(name),
    /** The tool the Form quadrant shows, set from outside (the guide): 'row' or a tool's name. */
    tool: (name) => showTool(name),
    /** Every sheet as it stands, edits not yet applied included. */
    sheets: () => edited(),
    /** The names of the sheets, in order. */
    names: () => list.map((x) => x.name),
    /** The bar (sheet, menus, apply): the app puts it in its top bar (D137). */
    bar,
    /** Show a screen by name. */
    view: (name) => setView(name),
    destroy() {
      doc.removeEventListener('keydown', onKeys);
      doc.removeEventListener('click', onDocClick);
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
