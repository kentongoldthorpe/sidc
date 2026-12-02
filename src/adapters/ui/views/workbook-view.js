// The Workbook section and the header's file status (D51; docs/WORKBOOK.md): the workbook file holds
// the work, the app is the engine. Open, Save, Save as, New; edits made in the workbook's tabs are
// shown before they are applied; Ctrl+S saves; the browser warns before a tab with unsaved changes
// closes. A recovery copy of the last workbook is kept in this browser.
import { el, describeError } from './dom.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';

const KIND = Object.freeze({ unit: 'Unit', line: 'Line', coa: 'COA' });
const ACTION = Object.freeze({ add: 'Add', change: 'Change', remove: 'Remove' });

/**
 * @param {{ client: object, session: object, root: HTMLElement, bar: HTMLElement, summary?: HTMLElement|null, headerName?: HTMLElement|null,
 *           saveFile: (blob: Blob, name: string) => Promise<void>|void, win?: Window, now?: () => string }} options
 */
export function mountWorkbookView({ client, session, root, bar, summary = null, headerName = null, saveFile, win = root.ownerDocument.defaultView, now = () => new Date().toISOString() }) {
  let destroyed = false;
  let project = null;
  const doc = root.ownerDocument;
  const dtg = (iso) => (iso ? formatDtg(iso) : '');

  // ---- the header bar ----
  const barName = el('span', { class: 'workbook-name', dataset: { workbookName: '' } });
  const barState = el('span', { class: 'workbook-state', dataset: { workbookState: '' } });
  const barSave = el('button', { class: 'link', attrs: { type: 'button', title: 'Save the workbook (Ctrl+S)' }, dataset: { saveWorkbook: '' }, text: 'Save', on: { click: () => save() } });
  bar.replaceChildren(barName, barState, barSave);

  // ---- the section ----
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { workbookStatus: '' } });
  const alert = el('div', { class: 'alert', attrs: { role: 'alert' } });
  const fileLine = el('p', { dataset: { workbookFile: '' } });
  const recoveryLine = el('p', { class: 'hint', dataset: { workbookRecovery: '' } });
  const title = el('input', { attrs: { name: 'project-title', autocomplete: 'off', maxlength: 120, 'aria-label': 'Name of the workbook\'s project' } });
  const fileInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'aria-label': 'Open a workbook', tabindex: '-1' }, on: { change: () => { const f = fileInput.files?.[0]; fileInput.value = ''; if (f) f.arrayBuffer().then((b) => read(new Uint8Array(b), f.name, null)); } } });
  const takeFiles = async (input) => {
    const picked = [...(input.files ?? [])].filter((f) => /\.(csv|xlsx)$/i.test(f.name) && (f.webkitRelativePath ?? '').split('/').length <= 2); // the folder's own files, not its subfolders'
    const name = (input.files?.[0]?.webkitRelativePath ?? '').split('/')[0] || 'Folder';
    input.value = '';
    if (picked.length) readMany(await Promise.all(picked.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))), name, null);
    else fail('There is no .csv or .xlsx file there.');
  };
  const folderInput = el('input', { attrs: { type: 'file', hidden: true, webkitdirectory: true, multiple: true, 'aria-label': 'Open a folder of CSV and Excel files', tabindex: '-1' }, on: { change: () => takeFiles(folderInput) } });
  const projectInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.json,application/json', 'aria-label': 'Open a project file', tabindex: '-1' }, on: { change: onProjectFile } });
  const legacyBox = el('fieldset', { class: 'group', attrs: { hidden: true }, dataset: { legacy: '' } });

  root.replaceChildren(el('div', { class: 'stack' },
    alert,
    fileLine,
    el('div', { class: 'actions' },
      el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: () => save() } }),
      el('button', { attrs: { type: 'button' }, text: 'Save as…', on: { click: () => save({ as: true }) } }),
      el('button', { attrs: { type: 'button' }, dataset: { openWorkbook: '' }, text: 'Open workbook…', on: { click: () => guard(pickOpen) } }),
      el('button', { attrs: { type: 'button' }, text: 'New workbook', on: { click: () => guard(() => session.start()) } }),
      fileInput),
    el('fieldset', { class: 'group', dataset: { folder: '' } }, el('legend', { text: 'As a folder of files (CSV)' }),
      el('div', { class: 'actions' },
        el('button', { attrs: { type: 'button' }, dataset: { openFolder: '' }, text: 'Open folder…', on: { click: () => guard(pickFolder) } }),
        el('button', { attrs: { type: 'button' }, dataset: { saveFolder: '' }, text: 'Save as folder…', on: { click: () => saveFolder() } }),
        folderInput),
      el('p', { class: 'hint', text: 'One file per sheet: Gaps.csv is the Gaps sheet, ORBAT_21_BDE.csv an order of battle. A CSV can be made and edited in Notepad; an .xlsx in the folder brings its sheets, and a CSV beside it is read in place of the sheet of the same name. Changes are shown before they are applied, as for a workbook.' })),
    recoveryLine,
    el('div', { class: 'row new-coa-row' }, title, el('button', { attrs: { type: 'button' }, text: 'Rename', on: { click: onRename } })),
    el('p', { class: 'hint', text: 'The workbook (.xlsx) holds the work: COAs, units, lines, threat models, weather and settings. Its tabs can be edited in Excel too; changes made there are shown before they are applied. This browser keeps a recovery copy of the last workbook, in case the tab closes or the file is lost; it is not the record.' }),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Project file (JSON)' }),
      el('div', { class: 'actions' },
        el('button', { attrs: { type: 'button' }, text: 'Export project file', on: { click: onExportProject } }),
        el('button', { attrs: { type: 'button' }, text: 'Open project file…', on: { click: () => guard(() => projectInput.click()) } }),
        projectInput),
      el('p', { class: 'hint', text: 'The same project as plain JSON, for other systems or the command line.' })),
    legacyBox,
    status));

  // ---- dialogs ----
  const unsavedText = el('p', {});
  let afterUnsaved = null;
  const unsaved = el('dialog', { class: 'confirm', attrs: { 'aria-label': 'Unsaved changes' } }, unsavedText,
    el('div', { class: 'actions' },
      el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save first', on: { click: async () => { unsaved.close(); const r = await save(); if (r?.ok) afterUnsaved?.(); } } }),
      el('button', { class: 'danger', attrs: { type: 'button' }, text: 'Discard them', on: { click: () => { unsaved.close(); afterUnsaved?.(); } } }),
      el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => unsaved.close() } })));
  const openTitle = el('h3', { class: 'subheading' });
  const openNote = el('p', { dataset: { openNote: '' } });
  const openTable = el('table', { class: 'change-table', dataset: { openChanges: '' } });
  const openProblems = el('ul', { class: 'import-problems', dataset: { openProblems: '' } });
  const applyButton = el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Open and apply', on: { click: () => finishOpen(true) } });
  const plainButton = el('button', { attrs: { type: 'button' }, text: 'Open without these edits', on: { click: () => finishOpen(false) } });
  const openDialog = el('dialog', { class: 'update-dialog', attrs: { 'aria-label': 'Open workbook' } },
    el('div', { class: 'stack' }, openTitle, openNote, openTable, openProblems,
      el('div', { class: 'actions' }, applyButton, plainButton, el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => { pending = null; openDialog.close(); } } }))));
  doc.body.append(unsaved, openDialog);
  let pending = null; // { plan, fileName, handle }

  const say = (text) => { status.textContent = text; alert.textContent = ''; };
  const fail = (text) => { alert.textContent = text; status.textContent = ''; };

  function render() {
    const s = session.get();
    const file = s.fileName ?? 'Not saved yet';
    barName.textContent = file;
    barState.textContent = s.dirty ? '● Changes not saved' : s.savedAt ? `Saved ${dtg(s.savedAt)}` : '';
    barState.className = `workbook-state${s.dirty ? ' is-dirty' : ''}`;
    fileLine.textContent = s.fileName
      ? `${s.fileName}: ${s.dirty ? `changes since ${s.savedAt ? `it was saved at ${dtg(s.savedAt)}` : 'it was opened'} are not saved yet.` : s.savedAt ? `saved at ${dtg(s.savedAt)}.` : 'as opened.'}${s.inPlace ? '' : ' (This browser saves a new copy each time: open the newest.)'}`
      : `Not saved to a workbook yet.${s.dirty ? ' Save it to keep the work.' : ''}`;
    if (s.openProblems?.length && !alert.textContent) alert.textContent = `Some edits from the workbook were not applied: ${s.openProblems.slice(0, 5).map((p) => `${p.tab}${p.row ? ` row ${p.row}` : ''}${p.column ? ` (${p.column})` : ''}: ${p.reason}`).join('; ')}${s.openProblems.length > 5 ? '; …' : ''}. Correct them in the app or the workbook.`;
    recoveryLine.textContent = s.recoveryNote ? `⚠ ${s.recoveryNote}.`
      : s.resumed ? `Resumed from this browser's recovery copy${s.changedAt ? ` (last change ${dtg(s.changedAt)})` : ''}.${s.dirty ? ' Save it to the workbook.' : ''}` : '';
    if (project && summary) summary.textContent = project.name;
    if (project && headerName) headerName.textContent = project.name;
  }

  async function load() {
    const got = await client.ask('project.get');
    if (destroyed) return;
    if (got.ok) { project = got.value; if (doc.activeElement !== title) title.value = project.name; }
    render();
    if (session.legacy) renderLegacy();
  }

  /** Run `then` now, or after asking about unsaved changes. */
  function guard(then) {
    const s = session.get();
    if (!s.dirty) { then(); return; }
    afterUnsaved = then;
    unsavedText.textContent = `${s.fileName ?? 'This workbook'} has changes that are not saved. Save them first?`;
    unsaved.showModal();
  }

  async function save(options) {
    try {
      const r = await session.save(options);
      if (destroyed) return r;
      if (r.ok && r.asFolder) say(r.how === 'written' ? `Saved ${r.count} files in the folder ${r.folder}.` : `Downloaded ${r.fileName}: unzip it to get the folder (this browser cannot write a folder).`);
      else if (r.ok) say(r.how === 'written' ? `Saved ${r.fileName}.` : `Downloaded ${r.fileName}: keep it with your work (this browser saves a new copy each time).`);
      return r;
    } catch (e) { if (!destroyed) fail(`Could not save: ${e.message}`); return { ok: false }; }
  }

  async function pickOpen() {
    try {
      const picked = await session.files?.pickOpen?.();
      if (picked) { read(picked.bytes, picked.name, picked.handle); return; }
      if (picked === null && session.get().inPlace) return; // cancelled
    } catch (e) { fail(`Could not open: ${e.message}`); return; }
    fileInput.click();
  }

  async function pickFolder() {
    try {
      const picked = await session.files?.pickFolder?.();
      if (picked) { readMany(picked.files, picked.name, picked.handle); return; }
      if (picked === null && session.get().folders) return; // cancelled
    } catch (e) { fail(`Could not open: ${e.message}`); return; }
    folderInput.click();
  }
  async function saveFolder() {
    try {
      const r = await session.saveFolder({ as: !session.get().folderName });
      if (destroyed || !r.ok) return;
      say(r.how === 'written' ? `Saved ${r.count} files in the folder ${r.folder}.` : `Downloaded ${r.fileName}: unzip it to get the folder (this browser cannot write a folder).`);
    } catch (e) { if (!destroyed) fail(`Could not save: ${e.message}`); }
  }
  const readMany = (files, name, handle) => read(null, name, null, { files, folder: { name, handle } });

  async function read(bytes, fileName, handle, { files = null, folder = null } = {}) {
    const r = files ? await session.readFiles(files, fileName) : await session.read(bytes, fileName);
    if (destroyed) return;
    if (folder) fileName = `${folder.name} (folder)`;
    pending = r.problems ? null : { plan: r.plan, fileName, handle, folder };
    openProblems.replaceChildren();
    openTable.replaceChildren();
    if (r.problems) {
      openTitle.textContent = `${fileName} cannot be opened`;
      openNote.className = 'alert';
      openNote.textContent = `Nothing has changed. Correct these in the ${folder ? 'files' : 'workbook'}, then open it again:`;
      openProblems.replaceChildren(...r.problems.slice(0, 30).map((p) => el('li', { text: `${p.tab ? `${p.tab}${p.row ? `, row ${p.row}` : ''}${p.column ? `, column ${p.column}` : ''}: ` : ''}${p.reason}` })), ...(r.problems.length > 30 ? [el('li', { text: `… and ${r.problems.length - 30} more` })] : []));
      applyButton.hidden = true; plainButton.hidden = true;
      openDialog.showModal();
      return;
    }
    const p = r.preview;
    const edits = p.coas.length + p.forecasts.length + p.orbats.length + (p.types?.length ?? 0) + (p.threatModels?.length ?? 0) + (p.sittemps?.length ?? 0) + (p.threatCoas?.length ?? 0) + (p.events ? 1 : 0) + (p.gaps ? 1 : 0) + (p.ao ? 1 : 0);
    if (!edits) { session.open({ plan: r.plan, fileName, handle, applyEdits: false, folder }); return; }
    openTitle.textContent = `Open ${fileName}`;
    openNote.className = 'hint';
    openNote.textContent = `${[...p.notes, `Edited in the ${folder ? 'files' : 'workbook'}: ${p.edited.join(', ')}.`].join(' ')} Check these changes before they are applied:`;
    openTable.replaceChildren(
      el('thead', {}, el('tr', {}, ...['', 'Item', 'Change'].map((t) => el('th', { attrs: { scope: 'col' }, text: t })))),
      el('tbody', {},
        ...p.coas.flatMap((c) => [
          el('tr', { class: 'change-group' }, el('td', { attrs: { colspan: 3 }, text: c.isNew ? `New ${c.isLayer ? 'layer' : 'COA'} ${c.name}` : c.name })),
          ...c.changes.map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: x.action } },
            el('td', { class: 'change-action', text: ACTION[x.action] }), el('td', { text: x.kind === 'coa' ? `${x.name} (heading)` : `${x.what ?? KIND[x.kind]} ${x.name || '(no name)'}` }), el('td', { text: x.detail }))),
        ]),
        ...(p.types ?? []).map((t) => el('tr', { class: `change-${t.action}`, dataset: { change: 'type' } },
          el('td', { class: 'change-action', text: ACTION[t.action] }), el('td', { text: `Unit type ${t.name}` }), el('td', { text: t.detail }))),
        ...p.orbats.map((o) => el('tr', { class: 'change-change', dataset: { change: 'orbat' } },
          el('td', { class: 'change-action', text: o.isNew ? 'Add' : 'Change' }), el('td', { text: `Order of battle ${o.name}` }),
          el('td', { text: [o.added.length ? `${o.added.length} added (${o.added.slice(0, 4).join(', ')}${o.added.length > 4 ? ', …' : ''})` : '', o.changed.length ? `${o.changed.length} changed` : '', o.removed.length ? `${o.removed.length} removed (${o.removed.slice(0, 4).join(', ')})` : ''].filter(Boolean).join('; ') || 'no unit changes' }))),
        ...(p.threatModels ?? []).map((m) => el('tr', { class: 'change-change', dataset: { change: 'threat-model' } },
          el('td', { class: 'change-action', text: m.isNew ? 'Add' : 'Change' }), el('td', { text: `Threat model ${m.name}` }),
          el('td', { text: [m.renamed ? 'name or description' : '', m.zones ? 'zones and lanes' : '', ...[['added', m.added], ['moved', m.moved], ['changed', m.changed], ['removed', m.removed]].filter(([, l]) => l.length).map(([w, l]) => `${l.length} ${w} (${l.slice(0, 4).join(', ')}${l.length > 4 ? ', …' : ''})`)].filter(Boolean).join('; ') }))),
        ...(p.threatCoas ?? []).map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: 'threat-coa' } },
          el('td', { class: 'change-action', text: ACTION[x.action] }), el('td', { text: `Threat COA ${x.name}` }), el('td', { text: x.detail }))),
        ...(p.sittemps ?? []).map((x) => el('tr', { class: `change-${x.action}`, dataset: { change: 'sittemp' } },
          el('td', { class: 'change-action', text: x.action === 'add' ? 'Place' : 'Change' }), el('td', { text: `Situation template ${x.name}` }), el('td', { text: x.detail }))),
        ...(p.events ? [el('tr', { class: 'change-change', dataset: { change: 'events' } },
          el('td', { class: 'change-action', text: 'Change' }), el('td', { text: 'Event matrix' }),
          el('td', { text: [['added', p.events.added], ['changed', p.events.changed], ['removed', p.events.removed]].filter(([, n]) => n).map(([w, n]) => `${n} ${w}`).join(', ') || `${p.events.rows} rows` }))] : []),
        ...(p.gaps ? [el('tr', { class: 'change-change', dataset: { change: 'gaps' } },
          el('td', { class: 'change-action', text: 'Change' }), el('td', { text: 'Gaps' }),
          el('td', { text: [['added', p.gaps.added], ['changed', p.gaps.changed], ['removed', p.gaps.removed]].filter(([, n]) => n).map(([w, n]) => `${n} ${w}`).join(', ') || `${p.gaps.rows} rows` }))] : []),
        ...p.forecasts.map((f) => el('tr', { class: 'change-change', dataset: { change: 'weather' } },
          el('td', { class: 'change-action', text: f.isNew ? 'Add' : 'Replace' }), el('td', { text: `Forecast ${f.name}` }),
          el('td', { text: [f.periods !== null ? `${f.periods} periods` : '', f.light !== null ? `${f.light} days of light data` : ''].filter(Boolean).join(', ') }))),
        ...(p.ao ? [el('tr', { class: `change-${p.ao.action === 'clear' ? 'remove' : 'change'}`, dataset: { change: 'ao' } },
          el('td', { class: 'change-action', text: { set: 'Set', change: 'Change', clear: 'Clear' }[p.ao.action] }), el('td', { text: `Area of operations${p.ao.name ? ` ${p.ao.name}` : ''}` }),
          el('td', { text: p.ao.action === 'clear' ? 'no rows: none' : `${p.ao.corners} corners, the first at ${p.ao.first}` }))] : [])));
    applyButton.hidden = false; plainButton.hidden = false;
    openDialog.showModal();
  }

  function finishOpen(applyEdits) {
    const p = pending;
    pending = null;
    openDialog.close();
    if (p) session.open({ ...p, applyEdits });
  }

  async function onProjectFile() {
    const file = projectInput.files?.[0];
    projectInput.value = '';
    if (!file) return;
    let project;
    try { project = JSON.parse(await file.text()); } catch { fail(`${file.name} is not a project file (it is not JSON).`); return; }
    if (project?.format !== 'coa-builder/project') { fail(`${file.name} is not a COA Builder project file.`); return; }
    session.openProjectFile(project);
  }

  async function onExportProject() {
    const r = await session.exportProject();
    if (destroyed) return;
    if (!r.ok) { fail(describeError(r.error)); return; }
    await saveFile(new Blob([JSON.stringify(r.value, null, 2)], { type: 'application/json' }), slideFileName(`${r.value.name} project`, formatDtg(now()), 'json'));
    await client.send('sync.mark-shared', { coaIds: r.value.coas.map((c) => c.id) }); // whoever opens it has these versions (Epic 7)
    say(`Exported ${r.value.name} as a project file.`);
  }

  async function onRename() {
    if (!project) return;
    const r = await client.send('project.rename', { projectId: project.id, expectedRevision: project.revision, name: title.value });
    if (destroyed) return;
    if (!r.ok) { fail(describeError(r.error)); return; }
    say(`Renamed to ${r.value.name}.`);
    load();
  }

  async function renderLegacy() {
    const list = await session.legacy.list().catch(() => []);
    if (destroyed || !list.length) { legacyBox.hidden = true; return; }
    legacyBox.hidden = false;
    legacyBox.replaceChildren(el('legend', { text: 'Saved before workbooks' }),
      el('p', { class: 'hint', text: `${session.legacy.label} still holds this earlier work. Bring a project in to carry on with it as a workbook (save it after); the earlier copy is left as it is.` }),
      el('ul', { class: 'graphic-items' }, ...list.map((p) => el('li', { dataset: { legacyProject: p.id } }, el('div', { class: 'list-row' },
        el('span', { class: 'project-name', text: p.name }), el('span', { class: 'system-meta', text: `${p.coas} COA${p.coas === 1 ? '' : 's'}` }),
        el('span', { class: 'actions' }, el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Bring in ${p.name}` }, text: 'Bring in', on: { click: () => guard(() => session.legacy.bringIn(p.id)) } })))))));
  }

  // Ctrl+S saves; closing the tab with unsaved changes asks first.
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
  const onUnload = (e) => { if (session.get().dirty) { e.preventDefault(); e.returnValue = ''; } };
  win.addEventListener('keydown', onKey);
  win.addEventListener('beforeunload', onUnload);
  const offSession = session.subscribe(render);
  const offProject = client.subscribe('project.*', () => { load(); });

  return {
    ready: load(),
    refresh: load,
    destroy() {
      destroyed = true;
      offSession(); offProject();
      win.removeEventListener('keydown', onKey);
      win.removeEventListener('beforeunload', onUnload);
      unsaved.remove(); openDialog.remove();
    },
  };
}
